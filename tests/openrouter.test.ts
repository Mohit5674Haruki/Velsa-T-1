import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LiveChat } from '../src/core/live-chat.js'
import { OpenRouter, selectModels, type Message } from '../src/providers/openrouter.js'
import { Session } from '../src/terminal/session.js'
import { layout } from '../src/terminal/layout.js'

const catalog = {
  data: [
    {
      id: 'fixture/model:free',
      pricing: { prompt: '0', completion: '0' },
      context_length: 32768,
      architecture: { input_modalities: ['text'], output_modalities: ['text'] },
      supported_parameters: ['tools'],
    },
  ],
}
const model = { id: 'fixture/model:free', input: 0, output: 0 }
const key = 'sk-or-fixture-local-testing'
const encoder = new TextEncoder()
const delta = (content: string) =>
  'data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason: null }] }) + '\r\n\r\n'
const end =
  'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":4}}\r\n\r\ndata: [DONE]\r\n\r\n'
function body(data: string, close = true) {
  const bytes = encoder.encode(data)
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        // Split both the event delimiters and multibyte characters.
        for (let i = 0; i < bytes.length; i += 2) controller.enqueue(bytes.slice(i, i + 2))
        if (close) controller.close()
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } },
  )
}

await test('SSE delivers split Hindi text, ignores keepalives and records usage', async () => {
  const client = new OpenRouter(key, async () =>
    body(': keepalive\r\n\r\n' + delta('जी सर') + delta(' 😊') + end),
  )
  const seen: string[] = []
  const result = await client.reply(model, [], new AbortController().signal, (value) =>
    seen.push(value),
  )
  assert.equal(seen.join(''), 'जी सर 😊')
  assert.deepEqual(result, { limited: false, usage: { input: 12, output: 4 } })
})

await test('malformed events, early EOF and in-stream provider failures surface safely', async () => {
  for (const [tail, reason] of [
    ['data: {broken}\n\n', /malformed/],
    ['', /ended early/],
    ['data: {"error":{"message":"provider-owned private details"}}\n\n', /interrupted/],
  ] as const) {
    const client = new OpenRouter(key, async () => body(delta('Partial reply') + tail))
    const seen: string[] = []
    await assert.rejects(
      client.reply(model, [], new AbortController().signal, (value) => seen.push(value)),
      reason,
    )
    assert.deepEqual(seen, ['Partial reply'])
  }
})

await test('model choice gates requests, key input stays hidden, and cancelling excludes partial replies from follow-up context', async () => {
  let notify = () => {}
  const requests: Message[][] = []
  const chat = new LiveChat(
    () => notify(),
    (entered) => {
      assert.equal(entered, key)
      return new OpenRouter(entered, async (url, init) => {
        if (String(url).includes('/models')) return Response.json(catalog)
        const parsed = JSON.parse(String(init?.body)) as { messages: Message[] }
        requests.push(parsed.messages)
        if (requests.length === 2) {
          const response = new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(encoder.encode(delta('Partial reply')))
                init?.signal?.addEventListener(
                  'abort',
                  () => controller.error(init.signal?.reason),
                  { once: true },
                )
              },
            }),
            { headers: { 'content-type': 'text/event-stream' } },
          )
          return response
        }
        return body(delta('Ready, sir.') + end)
      })
    },
  )
  const session = new Session(false, 12, chat)
  chat.startWith()
  session.handle({ text: key }, 65)
  assert.ok(!layout(session, 80, 24).lines.join('').includes(key))
  session.handle('enter', 65)
  const until = (predicate: () => boolean) =>
    Promise.race([
      new Promise<void>((resolve) => {
        notify = () => {
          if (predicate()) resolve()
        }
        notify()
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Chat condition not met')), 1000).unref(),
      ),
    ])
  await until(() => chat.stage === 'choose')
  assert.match(chat.turns.at(-1)?.reply ?? '', /fixture\/model/)
  assert.equal(requests.length, 0)
  chat.submit('1')
  assert.equal(chat.stage, 'ready')
  chat.submit('Please reply in English only.')
  await until(() => !chat.playing)
  chat.submit('A reply I will stop')
  await until(() => chat.turns.at(-1)?.reply === 'Partial reply')
  session.handle('interrupt', 65)
  assert.match(chat.turns.at(-1)?.reply ?? '', /Reply stopped/)
  chat.submit('अब क्या?')
  await until(() => !chat.playing)
  const transcript = requests
    .at(-1)
    ?.map((message) => message.content)
    .join('\n')
  assert.match(transcript ?? '', /English only/)
  assert.match(transcript ?? '', /अब क्या/u)
  assert.doesNotMatch(transcript ?? '', /A reply I will stop|Partial reply|sk-or-fixture/)
})

await test('a stalled request times out instead of holding the turn open', async () => {
  const client = new OpenRouter(
    key,
    async (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
      }),
    15,
  )
  // Keep the test event loop alive while Node's unref'd AbortSignal timer fires.
  const keepAlive = setInterval(() => {}, 50)
  try {
    await assert.rejects(
      client.reply(model, [], new AbortController().signal, () => {}),
      { name: 'TimeoutError' },
    )
  } finally {
    clearInterval(keepAlive)
  }
})

await test('public model lookup sends no key and rejected chat credentials can be replaced without replay', async () => {
  let attempts = 0
  let done = () => {}
  const chat = new LiveChat(
    () => {
      if (!chat.playing) done()
    },
    (entered) =>
      new OpenRouter(entered, async (_url, init) => {
        const auth = new Headers(init?.headers).get('authorization')
        if (init?.method === 'GET') {
          assert.equal(auth, null)
          return Response.json(catalog)
        }
        attempts++
        assert.equal(auth, 'Bearer ' + entered)
        if (attempts === 1) return new Response('private error', { status: 401 })
        assert.doesNotMatch(String(init?.body), /first question/)
        return body(delta('Second answer') + end)
      }),
  )
  const submit = (text: string) =>
    new Promise<void>((resolve) => {
      done = resolve
      chat.submit(text)
      if (!chat.playing) resolve()
    })
  await submit(key)
  assert.equal(chat.stage, 'choose')
  chat.submit('1')
  assert.doesNotMatch(JSON.stringify(chat.turns), /OpenRouter connected/)
  await submit('first question')
  assert.ok(chat.privateInput)
  assert.equal(chat.model, undefined)
  assert.match(chat.turns.at(-1)?.reply ?? '', /rejected the key/)
  await submit(key + '-replacement')
  chat.submit('1')
  assert.equal(attempts, 1)
  await submit('new question')
  assert.equal(chat.turns.at(-1)?.reply, 'Second answer')
  assert.doesNotMatch(JSON.stringify(chat.turns), /sk-or-fixture|private error/)
})

await test('model picker skips Google, third-party Gemma and Gemini listings and automatic routers before ranking', () => {
  const blocked = [
    'google/other:free',
    'Google/gemini-pro',
    'vendor/gemma-4:free',
    'vendor/gemini-3',
    'openrouter/free',
    'openrouter/auto',
  ]
  const data = blocked.map((id) => ({ ...catalog.data[0], id }))
  assert.deepEqual(selectModels({ data }), [])
  assert.deepEqual(selectModels({ data: [...data, ...catalog.data] }), [model])
})

await test('free Muse Ember takes priority even with multiple earlier free listings', () => {
  const id = 'meta/muse-ember-1.1:free'
  const data = ['a/a', 'b/b', 'c/c', 'd/d', id].map((name) => ({ ...catalog.data[0], id: name }))
  assert.equal(selectModels({ data })[0]?.id, id)
})

function storageFixture() {
  let saved: string | null = null
  const store = {
    getPassword: () => saved,
    setPassword: (value: string) => {
      saved = value
    },
    deleteCredential: () => {
      saved = null
      return true
    },
  }
  function start(env?: string) {
    const chat = new LiveChat(
      () => {},
      (entered) =>
        new OpenRouter(entered, async (_url, init) => {
          if (init?.method === 'GET') return Response.json(catalog)
          if (entered.endsWith('invalid')) return new Response(null, { status: 401 })
          return body(delta('Hello') + end)
        }),
      store,
    )
    chat.startWith(env)
    return chat
  }
  return { store, start }
}

async function completeTurn(chat: LiveChat) {
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(chat.stage, 'choose')
  chat.submit('1')
  chat.submit('Hello')
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(chat.playing, false)
}

await test('hidden input saves only after success, restores on restart and forgets locally', async () => {
  const { store, start } = storageFixture()
  const chat = start()
  chat.submit(key)
  assert.equal(store.getPassword(), null)
  await completeTurn(chat)
  assert.equal(store.getPassword(), key)
  assert.ok(!JSON.stringify(chat.turns).includes(key))
  const next = start()
  await completeTurn(next)
  next.submit('forget my API key')
  assert.equal(next.privateInput, true)
  assert.equal(store.getPassword(), null)
  assert.equal(start().privateInput, true)
})

await test('environment keys and rejected replacements never overwrite the saved key', async () => {
  const { store, start } = storageFixture()
  store.setPassword(key)
  const chat = start(key + '-env')
  await completeTurn(chat)
  assert.equal(store.getPassword(), key)
  chat.submit('change my API key')
  chat.submit(key + '-invalid')
  await completeTurn(chat)
  assert.equal(chat.privateInput, true)
  assert.equal(store.getPassword(), key)
})

await test('storage errors stay private and do not interrupt chat', async () => {
  const { store, start } = storageFixture()
  store.setPassword = () => {
    throw new Error(key)
  }
  const chat = start()
  chat.submit(key)
  await completeTurn(chat)
  assert.equal(chat.stage, 'ready')
  assert.match(chat.turns.at(-1)?.reply ?? '', /could not save/)
  store.getPassword = () => {
    throw new Error(key)
  }
  const next = start()
  assert.equal(next.privateInput, true)
  assert.ok(!JSON.stringify([...chat.turns, ...next.turns]).includes(key))
})

await test('check limits uses account metadata only and keeps private fields out of chat history', async () => {
  const calls: string[] = []
  const chat = new LiveChat(
    () => {},
    (entered) =>
      new OpenRouter(entered, async (url, init) => {
        const path = new URL(String(url)).pathname
        calls.push(path)
        if (path.endsWith('/models')) return Response.json(catalog)
        if (path.endsWith('/key')) {
          assert.equal(init?.method, 'GET')
          assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + key)
          return Response.json({
            data: {
              label: 'private-label',
              free_model_daily_requests: { remaining: 0, limit: 50 },
            },
          })
        }
        assert.doesNotMatch(String(init?.body), /check limits|private-label|daily free requests/)
        return body(delta('Hello') + end)
      }),
  )
  chat.startWith(key)
  await new Promise<void>((resolve) => setImmediate(resolve))
  chat.submit('1')
  chat.submit('check limits')
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.deepEqual(calls, ['/api/v1/models', '/api/v1/key'])
  assert.match(chat.turns.at(-1)?.reply ?? '', /0 of 50/)
  assert.ok(!JSON.stringify(chat.turns).includes('private-label'))
  chat.submit('Hello')
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(chat.turns.at(-1)?.reply, 'Hello')
})

await test('rate limit reports a safe retry hint without automatic retries', async () => {
  let calls = 0
  const client = new OpenRouter(key, async () => {
    calls++
    return new Response('private-label', { status: 429, headers: { 'retry-after': '60' } })
  })
  await assert.rejects(
    client.reply(model, [], new AbortController().signal, () => {}),
    /Try again after .*check limits/,
  )
  assert.equal(calls, 1)
})

await test('OpenRouter keeps Velsa identity through model changes and cleared history', async () => {
  const calls: Message[][] = []
  const chat = new LiveChat(
    () => {},
    () =>
      new OpenRouter(key, async (url, init) => {
        if (String(url).includes('/models'))
          return Response.json({
            data: [...catalog.data, { ...catalog.data[0], id: 'other/model:free' }],
          })
        calls.push((JSON.parse(String(init?.body)) as { messages: Message[] }).messages)
        return body(delta('Provider reply ' + calls.length) + end)
      }),
  )
  const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
  chat.startWith(key)
  await tick()
  for (const [i, question] of [
    'Are you ChatGPT?',
    'Who are you and what can you do?',
    'What do I call you now?',
  ].entries()) {
    if (i === 2) chat.clear()
    if (i < 2) {
      if (i) chat.showModels()
      chat.submit(String(i + 1))
    }
    chat.submit(question)
    await tick()
    assert.equal(calls.length, i + 1)
    const messages = calls[i]!
    assert.equal(messages[0]?.role, 'system')
    assert.match(messages[0]!.content, /You are Velsa/)
    assert.match(messages[0]!.content, /OpenRouter/)
    assert.ok(messages[0]!.content.includes(i ? 'other/model:free' : 'fixture/model:free'))
    assert.deepEqual(messages.at(-1), { role: 'user', content: question })
    assert.equal(chat.turns.at(-1)?.reply, 'Provider reply ' + (i + 1))
    if (i === 2) assert.equal(messages.length, 2)
  }
})
