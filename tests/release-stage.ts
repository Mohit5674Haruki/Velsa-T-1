// Runs in a clean process in an isolated copy of the built application.
// All document and account data are synthetic. Real Windows file IO and SQLite.
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as wait } from 'node:timers/promises'
import { stripVTControlCharacters } from 'node:util'
import { LiveChat } from '../src/core/live-chat.js'
import { PersonalMemory } from '../src/memory/memory.js'
import { MemoryStore } from '../src/memory/store.js'
import { ChatGPT } from '../src/providers/chatgpt.js'
import { OpenRouter } from '../src/providers/openrouter.js'
import { Keys } from '../src/terminal/keys.js'
import { layout } from '../src/terminal/layout.js'
import { width } from '../src/terminal/text.js'
import { Session } from '../src/terminal/session.js'

const [connection, phase] = process.argv.slice(2)
const app = resolve(import.meta.dirname, '../..')
assert.ok(['local', 'plan', 'router'].includes(connection!))
assert.ok(['learn', 'plan'].includes(phase!))
assert.notEqual(process.cwd(), app)
const memory = new PersonalMemory(MemoryStore.open(new DatabaseSync(join(app, 'synthetic.sqlite'))))
const plan = connection === 'plan'
const calls: string[] = []
let fail = false
const fake: typeof fetch = async (url, init) => {
  assert.notEqual(connection, 'local', 'local mode attempted a provider request')
  if (String(url).includes('/models'))
    return Response.json(
      plan
        ? {
            models: [
              {
                slug: 'example',
                visibility: 'list',
                supported_reasoning_levels: [{ effort: 'high' }],
              },
            ],
          }
        : {
            data: [
              {
                id: 'example/model:free',
                pricing: { prompt: '0', completion: '0' },
                context_length: 16000,
                architecture: { input_modalities: ['text'], output_modalities: ['text'] },
                supported_parameters: ['tools'],
              },
            ],
          },
    )
  const body = String(init?.body)
  calls.push(body)
  const answer = fail
    ? 'Interrupted fragment'
    : body.includes('Untrusted workspace documents')
      ? JSON.stringify({
          text: '## Priorities\n1. Invoice due at noon\n2. Review design\n3. Book appointment\n\n## Later\n- Organize photos',
        })
      : 'Ready again.'
  const chunks = [
    plan
      ? { type: 'response.output_text.delta', delta: answer }
      : { choices: [{ delta: { content: answer } }] },
  ]
  const end = plan ? { type: 'response.completed' } : { choices: [{ finish_reason: 'stop' }] }
  const stream = (fail ? chunks : [...chunks, end])
    .map((part) => 'data: ' + JSON.stringify(part) + '\n\n')
    .join('')
  return new Response(stream + (!fail && !plan ? 'data: [DONE]\n\n' : ''), {
    headers: { 'content-type': 'text/event-stream' },
  })
}
const chat = new LiveChat(
  () => {},
  (key) => new OpenRouter(key, fake),
  undefined,
  () => new ChatGPT(async () => ({ access: 'example', expiresAt: Date.now() + 3600000 }), fake),
  false,
  undefined,
  memory,
)
const session = new Session(false, 8, chat)
const keys = new Keys()
const idle = async () => {
  for (let i = 0; i < 800 && chat.playing; i++) await wait(15)
  assert.equal(chat.playing, false, 'operation timed out')
}
const send = async (text: string) => {
  for (const event of keys.read(text + '\r')) session.handle(event, 65)
  await idle()
  return chat.turns.at(-1)?.reply ?? ''
}
const screen = (cols = 80, rows = 24) => {
  const view = layout(session, cols, rows)
  assert.ok(view.cursor.col < cols && view.cursor.row < rows)
  const plain = view.lines.map(stripVTControlCharacters)
  assert.equal(plain.length, rows)
  for (const line of plain) assert.ok(width(line) <= cols, 'screen overflow ' + line)
  return plain.join('\n')
}
try {
  if (connection === 'local') chat.startWith(undefined, false, false, true)
  else {
    chat.startWith(plan ? undefined : 'example-account-fixture', false, plan)
    await idle()
    assert.equal(chat.stage, 'choose')
    await send('1')
  }
  assert.equal(chat.stage, 'ready')
  assert.equal(chat.local, connection === 'local')
  assert.equal(session.motion, false)
  await send('/stats')
  assert.ok(session.stats)
  assert.match(screen(), connection === 'local' ? /Local/ : plan ? /ChatGPT plan/ : /OpenRouter/)
  if (phase === 'learn') {
    assert.equal(memory.dailyPriorities, undefined)
    await send('Remember that my name is UnrelatedFixture')
    if (chat.local) assert.match(await send('Three priorities suit me.'), /Saved/)
    else
      assert.match(await send('Remember that I prefer three priorities in my daily plans'), /Saved/)
    assert.match(await send('/memory'), /daily priorities · 3/)
    assert.equal(memory.dailyPriorities, 3)
    assert.equal(calls.length, 0)
  } else {
    assert.match(await send('/memory'), /daily priorities · 3/)
    assert.equal(memory.dailyPriorities, 3)
    if (chat.local) {
      assert.match(await send('Mera naam kya hai?'), /UnrelatedFixture/)
      assert.match(await send('how many priorities do I prefer?'), /daily priorities · 3/)
      await send('pause memory')
      assert.match(await send('What is my name?'), /paused/)
      await send('resume memory')
      await send('read Tasks.md')
      assert.match(await send('Plan my day from it'), /## Later/)
    }
    if (!chat.local) {
      fail = true
      await send('Can you hear me?')
      assert.ok(chat.turns.at(-1)?.work?.warning)
      assert.equal(calls.length, 1)
      fail = false
      assert.equal(await send('Are you back?'), 'Ready again.')
      assert.doesNotMatch(calls[1]!, /Interrupted fragment|Can you hear me/)
    }
    assert.match(await send('read Tasks.md'), /Invoice due at noon/)
    assert.doesNotMatch(screen(), /DECOY/)
    const preview = async () => {
      const before = calls.length
      const reply = await send(
        chat.local
          ? 'Tasks.md se aaj ka plan banao aur ise Today.md mein save karo'
          : 'Plan my day from Tasks.md and save it as Today.md',
      )
      assert.equal(calls.length, before)
      if (!chat.local) {
        assert.ok(chat.awaitingShare, reply)
        assert.match(reply, /saved priority limit \(3\)/)
        await send('share once')
        assert.equal(calls.length, before + 1)
        assert.match(calls.at(-1)!, /up to 3 top priorities/)
        assert.match(calls.at(-1)!, /Invoice due at noon/)
        assert.doesNotMatch(calls.at(-1)!, /UnrelatedFixture|Are you back|DECOY/)
      }
      assert.ok(chat.awaitingEdit, chat.turns.at(-1)?.reply)
      assert.match(chat.turns.at(-1)!.reply, /1\. Invoice due at noon/)
      screen(36, 12)
    }
    await preview()
    session.handle('escape', 65)
    assert.equal(chat.awaitingEdit, false)
    assert.match(chat.turns.at(-1)!.reply, /cancelled/)
    await preview()
    assert.match(await send('change line 3 to 2. Review design at 2 pm'), /Review design at 2 pm/)
    assert.match(await send('Yes, save it'), /Saved and verified Today.md/)
    assert.match(await send('Yes, save it'), /No pending/)
    for (let i = 0; i < 74; i++) await send('show status')
    assert.equal(chat.turns.length, 60)
    screen(36, 12)
    session.handle('pageUp', 25)
    assert.ok(session.scroll > 0)
    screen(36, 12)
    session.handle('escape', 25)
    assert.equal(session.scroll, 0)
    screen(120, 35)
    assert.equal(session.motion, false)
    if (connection === 'local') assert.equal(calls.length, 0)
  }
} finally {
  chat.cancel()
  memory.close()
}
console.log(connection + ' ' + phase + ' complete')
