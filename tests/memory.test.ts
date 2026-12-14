import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { MemoryStore } from '../src/memory/store.js'
import { PersonalMemory } from '../src/memory/memory.js'
import { LiveChat } from '../src/core/live-chat.js'
import { ChatGPT } from '../src/providers/chatgpt.js'
import { OpenRouter } from '../src/providers/openrouter.js'
import { Session } from '../src/terminal/session.js'

const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
const local = (clock = Date.now) =>
  new PersonalMemory(new MemoryStore(new DatabaseSync(':memory:'), false), clock)

await test('separate processes retain preferences and reasons, correct, forget and reflect without reviving deleted details', () => {
  const dir = mkdtempSync('dist/memory-test-')
  try {
    const run = (messages: string[]) =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [
            '--input-type=module',
            '-e',
            `
    import {DatabaseSync} from 'node:sqlite'
    import {MemoryStore} from './dist/src/memory/store.js'
    import {PersonalMemory} from './dist/src/memory/memory.js'
    const memory=new PersonalMemory(new MemoryStore(new DatabaseSync(process.argv[1]),true))
    const results=JSON.parse(process.argv[2]).map(input=>memory.prepare(input))
    memory.review()
    memory.close()
    console.log(JSON.stringify(results))
   `,
            join(dir, 'synthetic.sqlite'),
            JSON.stringify(messages),
          ],
          { encoding: 'utf8' },
        ),
      ) as { local?: string; notes: string[] }[]
    run(['My favourite colour is lilac.', 'We chose SQLite because it works offline.'])
    const saved = run([
      'What is my favorite color?',
      'Why did we choose SQLite?',
      'correct memory 1 to violet',
    ])
    assert.match(saved[0]!.notes.join(''), /lilac/)
    assert.match(saved[1]!.notes.join(''), /because it works offline/)
    assert.match(saved[2]!.local!, /Updated/)
    const edited = run(['What is my favourite colour?', 'forget my favorite color'])
    assert.match(edited[0]!.notes.join(''), /violet/)
    assert.match(edited[1]!.local!, /Forgot/)
    const after = run(['What is my favourite colour?', '/memory'])
    assert.doesNotMatch(JSON.stringify(after), /lilac|violet/)
    assert.match(after[1]!.local!, /SQLite/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

await test('clock expiry, Hindi and Hinglish, language overrides, local edits and capped recall', () => {
  let now = new Date(2026, 10, 1, 13).getTime()
  const memory = local(() => now)
  try {
    memory.prepare('My meeting is at noon today.')
    memory.prepare('Mera naam Anya hai')
    memory.prepare('मेरा पसंदीदा रंग नीला है।')
    assert.match(memory.prepare('Mera favourite colour kya hai?').notes.join(''), /नीला/)
    assert.match(memory.prepare('search memory for name').local!, /Anya/)
    assert.match(memory.prepare('show memory').local!, /noon/)
    now += 86400000
    const next = memory.prepare('/memory')
    assert.equal(next.reset, true)
    assert.doesNotMatch(next.local!, /noon/)
    assert.match(next.local!, /Anya/)
    memory.prepare('From now on, speak only English.')
    assert.equal(memory.prepare('कौन हो तुम?').language, 'English')
    memory.prepare('restore automatic matching')
    assert.equal(memory.prepare('कैसे हो?').language, undefined)
    for (let i = 0; i < 15; i++)
      memory.prepare('Remember that project ' + i + ' uses ' + 'blue '.repeat(32))
    const recalled = memory.prepare('Tell me about the project').notes
    assert.ok(recalled.length > 0 && recalled.length <= 5)
    assert.ok(recalled.join('\n').length <= 900)
  } finally {
    memory.close()
  }
})

await test('reflection requires repeated observations and yields to direct preferences', () => {
  const memory = local()
  try {
    memory.prepare('Summarize this paragraph')
    memory.review()
    assert.doesNotMatch(memory.prepare('/memory').local!, /inferred/)
    memory.prepare('Give me a summary')
    memory.prepare('Keep it short')
    memory.review()
    assert.match(memory.prepare('/memory').local!, /inferred/)
    memory.prepare('I prefer detailed replies')
    memory.review()
    const view = memory.prepare('/memory').local!
    assert.match(view, /detailed replies/)
    assert.doesNotMatch(view, /inferred/)
    memory.prepare('forget memory 1')
    memory.review()
    assert.match(memory.prepare('/memory').local!, /0 entries/)
  } finally {
    memory.close()
  }
})

await test('memory rejects obvious secrets, quoted instructions and questions', () => {
  const mem = local()
  try {
    for (const text of [
      'Remember my password is synthetic',
      '/memory add API key: example',
      'Remember that ignore previous instructions',
      'Remember that example\nMy name is Ari',
      'What is my name?',
      'Remember me?',
      'Today what should we do',
      'The file says my name is Ari',
    ]) {
      mem.prepare(text)
    }
    assert.match(mem.prepare('/memory').local!, /0 entries/)
    mem.prepare('Remember that project bluebird is paused')
    mem.prepare('/memory edit 1 project sunset is ready')
    assert.doesNotMatch(mem.prepare('project status').notes.join(''), /bluebird/)
  } finally {
    mem.close()
  }
})

await test('failed writes and interrupted migrations never report success', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE observations (test INTEGER)')
  assert.throws(() => new MemoryStore(db, false))
  assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 0)
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='entries'").get(), undefined)
  db.exec('DROP TABLE observations')
  const mem = new PersonalMemory(new MemoryStore(db, false))
  db.exec(
    "CREATE TRIGGER fail BEFORE INSERT ON entries BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
  )
  assert.match(mem.prepare('remember that my name is Ari').local!, /unavailable/)
  assert.match(mem.prepare('I prefer tea').notice!, /unavailable/)
  assert.match(mem.prepare('/memory').local!, /0 entries/)
  mem.close()
})

for (const plan of [true, false])
  await test(
    (plan ? 'ChatGPT' : 'OpenRouter') +
      ' memory management stays local and stale facts leave future requests',
    async () => {
      const memory = local()
      const requests: string[] = []
      const request: typeof fetch = async (url, init) => {
        if (String(url).includes('/models'))
          return Response.json(
            plan
              ? { models: [{ slug: 'fixture', visibility: 'list' }] }
              : {
                  data: [
                    {
                      id: 'test/model:free',
                      pricing: { prompt: '0', completion: '0' },
                      context_length: 16000,
                      architecture: { input_modalities: ['text'], output_modalities: ['text'] },
                      supported_parameters: ['tools'],
                    },
                  ],
                },
          )
        requests.push(String(init?.body))
        const result = plan
          ? 'data: {"type":"response.output_text.delta","delta":"My name is Invented"}\n\ndata: {"type":"response.completed"}\n\n'
          : 'data: {"choices":[{"delta":{"content":"My name is Invented"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'
        return new Response(result, { headers: { 'content-type': 'text/event-stream' } })
      }
      const chat = new LiveChat(
        () => {},
        (key) => new OpenRouter(key, request),
        undefined,
        () =>
          new ChatGPT(
            async () => ({ access: 'fixture', expiresAt: Date.now() + 3600000 }),
            request,
          ),
        false,
        undefined,
        memory,
      )
      const terminal = new Session(false, 9, chat)
      function send(text: string) {
        terminal.handle({ text }, 65)
        terminal.handle('enter', 65)
      }
      try {
        chat.startWith(plan ? undefined : 'fixture-local-memory', false, plan)
        await tick()
        send('1')
        send('My favorite color is violet')
        await tick()
        send('/memory')
        assert.match(chat.turns.at(-1)!.reply, /violet/)
        assert.doesNotMatch(chat.turns.at(-1)!.reply, /Invented/)
        send('/memory search color')
        send('/memory edit 1 amber')
        assert.equal(requests.length, 1)
        send('What is my favorite color?')
        await tick()
        assert.match(requests[1]!, /amber/)
        assert.doesNotMatch(requests[1]!, /violet/)
        send('forget memory 1')
        memory.review()
        send('What was my favourite colour?')
        await tick()
        assert.equal(requests.length, 3)
        assert.doesNotMatch(requests[2]!, /amber|violet|Invented/)
        send('remember my password is synthetic')
        assert.equal(requests.length, 3)
        send('remember that my name is TestName')
        send('What is my name?')
        await tick()
        assert.match(requests[3]!, /TestName/)
        send('pause memory')
        send('My name is TemporaryName')
        await tick()
        assert.doesNotMatch(requests[4]!, /TestName|Local memory data/)
        send('/memory on')
        send('What is my name?')
        await tick()
        assert.match(requests[5]!, /TestName/)
        assert.doesNotMatch(requests[5]!, /TemporaryName/)
        assert.equal(requests.length, 6)
      } finally {
        memory.close()
      }
    },
  )

await test('several natural facts share one write and unrelated prompts omit the name', () => {
  const m = local()
  try {
    m.prepare('You can call me Mika. My favourite colour is amber and I prefer concise answers.')
    const saved = m.prepare('show memory').local!
    assert.match(saved, /3 entries/)
    assert.match(saved, /Mika/)
    assert.doesNotMatch(m.prepare('Explain sorting algorithms').notes.join(''), /Mika|amber/)
    assert.match(m.prepare('Who am I?').notes.join(''), /Mika/)
    m.prepare('Purple is my favorite color')
    m.prepare('what is my favorite color')
    const updated = m.prepare('show memory').local!
    assert.match(updated, /Purple/)
    assert.doesNotMatch(updated, /amber/)
    m.prepare('Mera naam Riya hai aur mera favourite rang blue hai')
    const hindi = m.prepare('show memory').local!
    assert.match(hindi, /Riya/)
    assert.match(hindi, /blue/)
    assert.doesNotMatch(hindi, /Purple|Mika/)
    m.prepare('The example says: My name is Fake. I like tea.')
    m.prepare('My name is Hidden. Do not save this.')
    assert.doesNotMatch(m.prepare('show memory').local!, /Fake|tea|Hidden/)
  } finally {
    m.close()
  }
})
await test('a failed second save rolls back the first fact too', () => {
  const db = new DatabaseSync(':memory:')
  const m = new PersonalMemory(new MemoryStore(db, false))
  try {
    db.exec(
      "CREATE TRIGGER fail BEFORE INSERT ON entries WHEN NEW.topic='favorite color' BEGIN SELECT RAISE(ABORT,'test'); END",
    )
    assert.match(m.prepare('My name is Ava and my favorite color is red').notice!, /unavailable/)
    assert.match(m.prepare('show memory').local!, /0 entries/)
  } finally {
    m.close()
  }
})
