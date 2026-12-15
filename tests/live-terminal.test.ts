import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stripVTControlCharacters as plain } from 'node:util'
import { LiveChat } from '../src/core/live-chat.js'
import { ChatGPT } from '../src/providers/chatgpt.js'
import { OpenRouter } from '../src/providers/openrouter.js'
import { layout } from '../src/terminal/layout.js'
import { Session } from '../src/terminal/session.js'
import { width } from '../src/terminal/text.js'

const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
function send(session: Session, text: string) {
  session.handle({ text }, 65)
  session.handle('enter', 65)
}
function view(session: Session, cols = 100, rows = 30) {
  const screen = layout(session, cols, rows)
  assert.equal(screen.lines.length, rows)
  for (const line of screen.lines) assert.ok(width(line) <= cols, plain(line))
  return plain(screen.lines.join('\n'))
}
function preferences() {
  let entry: string | null = null
  return {
    getPassword: () => entry,
    setPassword: (value: string) => {
      entry = value
    },
    deleteCredential: () => {
      entry = null
      return true
    },
  }
}
function fixture(saved = preferences(), instant = false, denied = false) {
  const calls: { model: string; reasoning?: { effort: string } }[] = []
  const models = Array.from({ length: 8 }, (_, i) => ({
    slug: 'fixture-' + i,
    display_name: instant && i === 0 ? 'ChatGPT Instant' : 'Plan ' + i,
    visibility: 'list',
    supported_reasoning_levels: i ? [{ effort: 'low' }, { effort: 'high' }] : [],
  }))
  const chat = new LiveChat(
    () => {},
    undefined,
    undefined,
    () =>
      new ChatGPT(
        async () => ({ access: 'fixture', expiresAt: Date.now() + 3600000 }),
        async (url, init) => {
          if (String(url).endsWith('/models')) return Response.json({ models })
          calls.push(JSON.parse(String(init?.body)))
          if (denied) return new Response(null, { status: 401 })
          return new Response(
            'data: {"type":"response.output_text.delta","delta":"Hello"}\n\ndata: {"type":"response.completed","response":{"usage":{"input_tokens":10,"output_tokens":4}}}\n\n',
          )
        },
      ),
    false,
    saved,
  )
  const session = new Session(true, 9, chat)
  chat.startWith(undefined, false, true)
  return { chat, session, calls }
}

await test('model search, arrow selection, returning greeting and Escape never send chat', async () => {
  const saved = preferences()
  const { chat, session, calls } = fixture(saved)
  await tick()
  assert.doesNotMatch(view(session), /F2 Emma/)
  assert.match(view(session), /supports Emma/)
  send(session, 'next')
  assert.match(view(session), /Plan 7/)
  send(session, 'no matches here')
  assert.match(view(session), /No matches/)
  send(session, 'Plan 6')
  session.handle('down', 65)
  assert.match(view(session), /❯ 1. Plan 6/)
  session.handle('enter', 65)
  assert.equal(chat.model?.id, 'fixture-6')
  assert.match(view(session), /Good morning, sir/)
  send(session, 'change model')
  session.handle('escape', 65)
  assert.equal(chat.stage, 'ready')
  assert.equal(calls.length, 0)
  const again = fixture(saved)
  await tick()
  assert.equal(again.chat.stage, 'ready')
  assert.match(view(again.session), /Good morning, sir/)
  assert.equal(again.calls.length, 0)
})

await test('Emma stays on across replies and cancellation until toggled off', async () => {
  const { chat, session, calls } = fixture()
  await tick()
  send(session, '2')
  send(session, 'reasoning low')
  session.handle({ text: 'first prompt' }, 65)
  session.handle('toggleEmma', 65)
  assert.equal(session.mode, 'emma')
  assert.equal(session.editor.value, 'first prompt')
  session.handle('enter', 65)
  await tick()
  assert.equal(calls[0]?.reasoning?.effort, 'high')
  assert.match(JSON.stringify(calls[0]), /Emma is enabled for this reply/)
  assert.equal(session.mode, 'emma')
  session.handle('tab', 65)
  assert.match(view(session), /Requested effort · high/)
  assert.match(view(session), /ChatGPT · fixture-1/)
  session.handle('tab', 65)
  assert.match(view(session), /Velsa · Emma · [0-9.]+s/)
  assert.doesNotMatch(view(session), /ChatGPT|fixture-1/)
  send(session, 'show stats')
  assert.match(view(session), /10 in \/ 4 out/)
  assert.match(view(session), /cost unavailable/)
  assert.ok(view(session).includes('Using ChatGPT plan / fixture-1'))
  send(session, 'second')
  await tick()
  assert.equal(calls[1]?.reasoning?.effort, 'high')
  assert.match(JSON.stringify(calls[1]), /Emma is enabled for this reply/)
  send(session, 'Emma chalu karo')
  send(session, 'interrupt me')
  session.handle('escape', 65)
  await tick()
  assert.equal(chat.emma, true)
  send(session, '/emma')
  assert.equal(chat.emma, false)
  assert.equal(chat.effort, 'low')
  assert.match(view(session), /Reply stopped/)
  send(session, 'एनीमेशन रोक दो')
  assert.equal(session.motion, false)
  send(session, 'resume animation')
  assert.equal(session.motion, true)
  send(session, 'hide stats')
  assert.equal(session.stats, false)
  assert.equal(calls.length, 3)
})

await test('unavailable effort is honest, and live menus and stats fit narrow screens', async () => {
  const { session, calls } = fixture()
  await tick()
  send(session, '1')
  session.handle('toggleEmma', 65)
  assert.match(session.notice, /unavailable/)
  assert.equal(session.mode, 'auto')
  send(session, 'show stats')
  for (const [w, h] of [
    [36, 12],
    [54, 17],
    [80, 24],
    [120, 35],
  ] as const) {
    session.editor.set('/')
    view(session, w, h)
    session.editor.set('')
    view(session, w, h)
  }
  send(session, '/help')
  assert.match(view(session), /Terminal controls/)
  send(session, '/auto')
  send(session, 'hello')
  await tick()
  assert.equal(calls.length, 1)
  assert.equal(calls[0]?.reasoning, undefined)
})

await test('OpenRouter paid selection is explicit and estimates use the selected rates', async () => {
  const saved = preferences()
  const calls: string[] = []
  const create = () =>
    new LiveChat(
      () => {},
      (key) =>
        new OpenRouter(key, async (url, init) => {
          if (String(url).includes('/models'))
            return Response.json({
              data: [
                {
                  id: 'test/paid',
                  pricing: { prompt: '0.000001', completion: '0.000002' },
                  context_length: 16000,
                  architecture: { input_modalities: ['text'], output_modalities: ['text'] },
                  supported_parameters: ['tools', 'reasoning'],
                },
              ],
            })
          calls.push(String(init?.body))
          return new Response(
            'data: {"choices":[{"delta":{"content":"Done"},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":5}}\n\ndata: [DONE]\n\n',
            { headers: { 'content-type': 'text/event-stream' } },
          )
        }),
      undefined,
      undefined,
      false,
      saved,
    )
  const chat = create()
  const session = new Session(false, 12, chat)
  chat.startWith('fixture-for-live-terminal')
  await tick()
  assert.equal(chat.stage, 'choose')
  assert.equal(calls.length, 0)
  send(session, '1')
  send(session, 'reasoning medium')
  send(session, 'test')
  await tick()
  assert.equal(JSON.parse(calls[0]!).reasoning.effort, 'medium')
  assert.match(view(session), /Velsa · [0-9.]+s/)
  assert.match(view(session), /Velsa · Paid/)
  assert.doesNotMatch(view(session), /OpenRouter|test\/paid/)
  send(session, '/stats')
  assert.ok(view(session).includes('OpenRouter / test/paid'))
  assert.match(chat.statsLines.join(' '), /0[.]000020/)
  assert.equal(saved.getPassword(), null)
  const again = create()
  again.startWith('fixture-for-live-terminal')
  await tick()
  assert.equal(again.stage, 'choose')
})

await test('Quick uses listed Instant, Emma persists until disabled, manual selections survive restart', async () => {
  const saved = preferences()
  saved.setPassword('ChatGPT/fixture-2')
  const { session, chat, calls } = fixture(saved, true)
  await tick()
  assert.equal(chat.quick, true)
  assert.equal(calls.length, 0)
  send(session, 'first')
  await tick()
  assert.equal(calls[0]?.model, 'fixture-0')
  assert.equal(calls[0]?.reasoning, undefined)
  assert.ok(chat.turns.at(-1)?.work?.steps.some((step) => step.startsWith('First text')))
  session.handle('toggleEmma', 65)
  send(session, 'harder task')
  await tick()
  assert.equal(calls[1]?.model, 'fixture-1')
  assert.equal(calls[1]?.reasoning?.effort, 'high')
  send(session, 'another')
  await tick()
  assert.equal(calls[2]?.model, 'fixture-1')
  assert.equal(calls[2]?.reasoning?.effort, 'high')
  const restarted = fixture(saved, true)
  await tick()
  assert.equal(restarted.chat.emma, true)
  assert.equal(restarted.chat.quick, true)
  send(session, 'Emma off')
  send(session, 'quick again')
  await tick()
  assert.equal(calls[3]?.model, 'fixture-0')
  assert.equal(calls.length, 4)
  send(session, 'change model')
  send(session, '3')
  const restored = fixture(saved, true)
  await tick()
  assert.equal(restored.chat.emma, false)
  assert.equal(restored.chat.quick, false)
  assert.equal(restored.chat.model?.id, 'fixture-2')
})

await test('/home restores the large greeting without sending or discarding history', async () => {
  const { session, chat, calls } = fixture()
  await tick()
  send(session, '2')
  const start = layout(session, 100, 30).orb
  send(session, '/emma')
  send(session, 'keep this context')
  await tick()
  assert.notDeepEqual(layout(session, 100, 30).orb, start)
  send(session, '/home')
  assert.deepEqual(layout(session, 100, 30).orb, start)
  assert.match(view(session), /Good morning, sir/)
  assert.doesNotMatch(view(session), /keep this context/)
  session.handle('escape', 65)
  assert.match(view(session), /keep this context/)
  send(session, 'show the big orb')
  assert.equal(session.home, true)
  assert.equal(calls.length, 1)
  send(session, 'continue please')
  await tick()
  assert.equal(session.home, false)
  assert.match(JSON.stringify(calls[1]), /keep this context/)
  assert.equal(calls[1]?.reasoning?.effort, 'high')
  send(session, '/clear')
  assert.equal(chat.turns.length, 0)
  assert.equal(chat.emma, true)
  send(session, 'change model')
  send(session, '1')
  assert.match(view(session), /Emma paused/)
  assert.equal(chat.emma, false)
  send(session, 'change model')
  send(session, '2')
  assert.equal(chat.emma, true)
  assert.equal(calls.length, 2)
})

await test('Quick falls back to advertised low effort without inventing an Instant model', async () => {
  const { session, chat, calls } = fixture()
  await tick()
  send(session, 'quick')
  assert.equal(chat.stage, 'ready')
  send(session, 'hello')
  await tick()
  assert.equal(calls.length, 1)
  assert.equal(calls[0]?.model, 'fixture-1')
  assert.equal(calls[0]?.reasoning?.effort, 'low')
  send(session, 'reasoning high')
  assert.equal(chat.quick, false)
  assert.equal(chat.effort, 'high')
})

await test('reselecting ChatGPT preserves model, history and effort without reconnecting', async () => {
  const { chat, session, calls } = fixture()
  await tick()
  send(session, '2')
  send(session, 'reasoning low')
  send(session, 'remember this turn')
  await tick()
  const first = chat.turns.at(-1)
  for (const command of [
    '/use chatgpt',
    '/chatgpt',
    'use ChatGPT',
    'switch to chatgpt',
    'connect to ChatGPT',
  ]) {
    send(session, command)
    assert.equal(chat.stage, 'ready')
    assert.equal(chat.turns.at(-1), first)
    assert.equal(chat.model?.id, 'fixture-1')
    assert.equal(chat.effort, 'low')
    assert.match(session.notice, /already active/)
  }
  assert.equal(calls.length, 1)
  send(session, 'forget my OpenRouter key')
  assert.equal(chat.stage, 'ready')
  send(session, 'follow up')
  await tick()
  assert.match(JSON.stringify(calls[1]), /remember this turn/)
})

await test('incomplete slash searches cannot switch, clear, sign out or quit on first Enter', async () => {
  const { chat, session } = fixture()
  await tick()
  send(session, '1')
  send(session, 'keep this')
  await tick()
  const first = chat.turns.at(-1)
  for (const partial of ['/openr', '/cle', '/signo', '/exi']) {
    session.editor.set(partial)
    assert.notEqual(session.handle('enter', 65), 'quit')
    assert.match(session.notice, /Esc to cancel/)
    session.handle('escape', 65)
    assert.equal(chat.stage, 'ready')
    assert.equal(chat.turns.at(-1), first)
  }
  send(session, '/openrouter')
  assert.equal(chat.stage, 'key')
})

await test('ChatGPT can still reconnect after confirmed authentication failure', async () => {
  const { chat, session } = fixture(preferences(), false, true)
  await tick()
  send(session, '1')
  send(session, 'hello')
  await tick()
  assert.match(chat.turns.at(-1)!.reply, /sign in again/)
  send(session, '/use chatgpt')
  assert.equal(chat.stage, 'plan')
})

await test('OpenRouter re-selection and temporary ChatGPT sign-out preserve a live OpenRouter chat', async () => {
  let lookups = 0
  const calls: string[] = []
  const chat = new LiveChat(
    () => {},
    (key) =>
      new OpenRouter(key, async (url, init) => {
        if (String(url).includes('/models')) {
          lookups++
          return Response.json({
            data: [
              {
                id: 'test/text:free',
                pricing: { prompt: '0', completion: '0' },
                context_length: 16000,
                architecture: { input_modalities: ['text'], output_modalities: ['text'] },
                supported_parameters: ['tools'],
              },
            ],
          })
        }
        calls.push(String(init?.body))
        return new Response(
          'data: {"choices":[{"delta":{"content":"Hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
          { headers: { 'content-type': 'text/event-stream' } },
        )
      }),
    undefined,
    undefined,
    true,
  )
  const session = new Session(false, 12, chat)
  chat.startWith('fixture-for-live-terminal')
  await tick()
  send(session, '1')
  send(session, 'previous question')
  await tick()
  for (const command of [
    '/use openrouter',
    '/openrouter',
    'use OpenRouter',
    'sign out of ChatGPT',
  ]) {
    send(session, command)
    assert.equal(chat.stage, 'ready')
    assert.equal(chat.model?.id, 'test/text:free')
  }
  send(session, 'next question')
  await tick()
  assert.equal(lookups, 1)
  assert.match(calls[1]!, /previous question/)
})
