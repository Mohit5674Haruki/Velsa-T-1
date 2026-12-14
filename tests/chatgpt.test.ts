import { resumePlan, signOutPlan } from '../src/providers/chatgpt-session.js'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { generateKeyPair, SignJWT } from 'jose'
import { signIn } from '../src/providers/chatgpt-auth.js'
import { ChatGPT } from '../src/providers/chatgpt.js'
import { LiveChat } from '../src/core/live-chat.js'

const pair = await generateKeyPair('RS256')
const client = 'oaiapp_example'
const signal = new AbortController().signal
function mockLogin() {
  let value: string | null = null
  const store = {
    getPassword: () => value,
    setPassword: (text: string) => {
      value = text
    },
    deleteCredential: () => false,
  }
  const attempts: URLSearchParams[] = []
  let exchanges = 0
  async function login(mode = 'allow') {
    return signIn(
      store,
      signal,
      async (url) => {
        const params = new URL(url).searchParams
        attempts.push(params)
        const callback = new URL(params.get('redirect_uri')!)
        callback.searchParams.set('state', 'wrong')
        const invalid = await fetch(callback)
        assert.equal(invalid.status, 400)
        callback.searchParams.set('state', params.get('state')!)
        if (mode === 'deny') callback.searchParams.set('error', 'access_denied')
        else {
          callback.searchParams.set('code', 'example-code')
          callback.searchParams.set('client_id', mode === 'wrong-client' ? 'oaiapp_wrong' : client)
        }
        await fetch(callback).catch(() => {})
      },
      async (_url, init) => {
        exchanges++
        const form = init?.body as URLSearchParams
        const params = attempts.at(-1)!
        assert.equal(form.get('client_id'), client)
        assert.equal(form.get('redirect_uri'), params.get('redirect_uri'))
        assert.equal(
          createHash('sha256').update(form.get('code_verifier')!).digest('base64url'),
          params.get('code_challenge'),
        )
        const id = await new SignJWT({ nonce: mode === 'nonce' ? 'bad' : params.get('nonce') })
          .setProtectedHeader({ alg: 'RS256' })
          .setIssuer('https://auth.openai.com')
          .setAudience(client)
          .setSubject('example-user')
          .setIssuedAt()
          .setExpirationTime('2m')
          .sign(pair.privateKey)
        return Response.json({
          id_token: id,
          access_token: 'fixture-access',
          refresh_token: 'fixture-renewal',
          expires_in: 3600,
          scope: mode === 'identity' ? 'openid' : params.get('scope'),
        })
      },
      async () => pair.publicKey,
    )
  }
  return { login, store, attempts, count: () => exchanges }
}

await test('loopback sign-in checks state, PKCE, signed identity and reuses registration only', async () => {
  const { login, store, attempts } = mockLogin()
  assert.equal((await login()).access, 'fixture-access')
  assert.doesNotMatch(store.getPassword()!, /fixture-access|example-code/)
  await login()
  const first = attempts[0]!,
    next = attempts[1]!
  assert.equal(first.get('client_id'), 'dynamic_agent_client')
  assert.equal(first.get('agent_name_hint'), 'Velsa')
  assert.match(
    first.get('ext_agent_host_id') ?? '',
    /^urn:uuid:[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
  )
  assert.equal(next.get('client_id'), client)
  assert.equal(next.get('agent_name_hint'), null)
  assert.equal(next.get('ext_agent_host_id'), first.get('ext_agent_host_id'))
  assert.notEqual(next.get('state'), first.get('state'))
  assert.notEqual(next.get('nonce'), first.get('nonce'))
})

await test('denial, bad nonce, missing plan consent and mismatched registrations fail closed', async () => {
  const { login, count } = mockLogin()
  await assert.rejects(login('deny'), /declined/)
  assert.equal(count(), 0)
  await assert.rejects(login('nonce'), /identity/)
  await assert.rejects(login('identity'), /not granted/)
  await assert.rejects(login('wrong-client'), /did not match/)
  assert.equal(count(), 2)
})

const listing = { slug: 'fixture', visibility: 'list', display_name: 'Fixture Model' }
const catalog = () => Response.json({ models: [{ ...listing, visibility: 'hide' }, listing] })
const stream = (...events: unknown[]) =>
  new Response(events.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join(''), {
    headers: { 'content-type': 'text/event-stream' },
  })
const delta = { type: 'response.output_text.delta', delta: 'Hello' }
const tick = () => new Promise<void>((resolve) => setImmediate(resolve))

await test('plan chat waits for consent, uses explicit context, reports usage and switches without sending history', async () => {
  const calls: string[] = []
  const chat = new LiveChat(
    () => {},
    undefined,
    undefined,
    () =>
      new ChatGPT(
        async () => ({ access: 'fixture-access', expiresAt: Date.now() + 3600000 }),
        async (url, init) => {
          if (String(url).endsWith('/models')) return catalog()
          calls.push(String(init?.body))
          return stream(delta, {
            type: 'response.completed',
            response: { usage: { input_tokens: 8, output_tokens: 2 } },
          })
        },
      ),
  )
  chat.startWith(undefined, true)
  assert.equal(chat.stage, 'plan')
  chat.submit('continue')
  await tick()
  assert.equal(chat.stage, 'choose')
  assert.equal(calls.length, 0)
  assert.equal(chat.turns.at(-1)?.reply.match(/Fixture Model/g)?.length, 1)
  chat.submit('1')
  chat.submit('first')
  await tick()
  chat.submit('second')
  await tick()
  assert.equal(calls.length, 2)
  const body = JSON.parse(calls[1]!) as Record<string, unknown>
  assert.equal(body.store, false)
  assert.equal(body.stream, true)
  assert.equal(body.model, 'fixture')
  assert.match(String(body.instructions), /Velsa/)
  assert.deepEqual(body.input, [
    { role: 'user', content: 'first' },
    { role: 'assistant', content: 'Hello' },
    { role: 'user', content: 'second' },
  ])
  assert.deepEqual(chat.usage, { input: 8, output: 2 })
  chat.submit('use OpenRouter')
  assert.equal(chat.privateInput, true)
  assert.equal(chat.provider, 'OpenRouter')
  assert.equal(calls.length, 2)
})

await test('incomplete and quota-limited streams cannot count as completed replies', async () => {
  for (const [reason, pattern] of [
    [
      {
        type: 'response.failed',
        response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } },
      },
      /limit reached/,
    ],
    [{ type: 'response.incomplete' }, /incomplete/],
    [{ type: 'response.in_progress' }, /before completion/],
  ] as const) {
    const plan = new ChatGPT(
      async () => ({ access: 'fixture-access', expiresAt: Date.now() + 3600000 }),
      async (url) => (String(url).endsWith('/models') ? catalog() : stream(delta, reason)),
    )
    const [model] = await plan.models(signal)
    await assert.rejects(
      plan.reply(model!, [], signal, () => {}),
      pattern,
    )
  }
})

await test('upgrade a bare UUID before opening the browser and preserve it after cancellation', async () => {
  const { login, store, attempts } = mockLogin()
  const host = '96d038f7-c49c-4bb4-bf75-1faaa831dc2a'
  store.setPassword(JSON.stringify({ host }))
  await assert.rejects(login('deny'), /declined/)
  assert.equal(store.getPassword(), JSON.stringify({ host: 'urn:uuid:' + host }))
  await login()
  assert.deepEqual(
    attempts.map((p) => p.get('ext_agent_host_id')),
    ['urn:uuid:' + host, 'urn:uuid:' + host],
  )
})
await test('invalid host identifiers fail before opening a browser', async () => {
  const { login, store, attempts } = mockLogin()
  store.setPassword(JSON.stringify({ host: '-'.repeat(36) }))
  await assert.rejects(login(), /Invalid ChatGPT registration/)
  assert.equal(attempts.length, 0)
})

async function fixtureReply(response: Response) {
  const plan = new ChatGPT(
    async () => ({ access: 'fixture-access', expiresAt: Date.now() + 3600000 }),
    async (url) => (String(url).endsWith('/models') ? catalog() : response),
  )
  const [model] = await plan.models(signal)
  let reply = ''
  await plan.reply(model!, [], signal, (text) => {
    reply += text
  })
  return reply
}

await test('valid ChatGPT events work across byte boundaries regardless of media type', async () => {
  const text = 'Hello ' + String.fromCodePoint(0x1f44b)
  const bytes = new TextEncoder().encode(
    ': keepalive\r\n\r\nevent: response.output_text.delta\r\ndata: ' +
      JSON.stringify({ ...delta, delta: text }) +
      '\r\n\r\ndata: {"type":"response.completed"}\n\n',
  )
  for (const type of [
    undefined,
    'application/json',
    'text/plain',
    'Text/Event-Stream; charset=UTF-8',
  ]) {
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
          controller.close()
        },
      }),
      { headers: type ? { 'content-type': type } : {} },
    )
    assert.equal(await fixtureReply(response), text)
  }
})

await test('empty, HTML, malformed and JSON replies fail safely without exposing raw responses', async () => {
  for (const [response, pattern] of [
    [new Response(null, { status: 204 }), /Empty ChatGPT response.*204/],
    [
      new Response('<html>private details', { headers: { 'content-type': 'text/html' } }),
      /web page.*200/,
    ],
    [new Response('data: private details\n\n'), /Malformed ChatGPT event/],
    [Response.json({ message: 'private details' }), /JSON instead/],
    [
      Response.json(
        { error: { code: 'subscription_sharing_user_not_eligible', message: 'private details' } },
        { status: 403 },
      ),
      /ineligible.*403/,
    ],
    [
      Response.json({
        error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'private details' },
      }),
      /limit reached.*200/,
    ],
  ] as const) {
    await assert.rejects(fixtureReply(response), (error: Error) => {
      assert.match(error.message, pattern)
      assert.doesNotMatch(error.message, /private details|fixture-access/)
      return true
    })
  }
})

await test('ChatGPT generates every identity answer with persistent instructions and natural history', async () => {
  const calls: string[] = []
  const chat = new LiveChat(
    () => {},
    undefined,
    undefined,
    () =>
      new ChatGPT(
        async () => ({ access: 'fixture-access', expiresAt: Date.now() + 3600000 }),
        async (url, init) => {
          if (String(url).endsWith('/models')) return catalog()
          calls.push(String(init?.body))
          return stream(delta, { type: 'response.completed' })
        },
      ),
  )
  chat.startWith(undefined, true)
  chat.submit('continue')
  await tick()
  chat.submit('1')
  const questions = [
    'are you chat gpt',
    'who are you',
    'are you claude',
    'who made you',
    'What did you mean by that?',
    'Tum kaun ho?',
    'Speak only Hindi',
    'Who are you?',
  ]
  for (const [i, question] of questions.entries()) {
    chat.submit(question)
    await tick()
    assert.equal(calls.length, i + 1)
    const request = JSON.parse(calls[i]!) as {
      instructions: string
      input: { role: string; content: string }[]
    }
    assert.match(request.instructions, /You are Velsa/)
    assert.match(request.instructions, /Active model ID: fixture/)
    assert.match(request.instructions, /user created the Velsa project/)
    assert.deepEqual(request.input.at(-1), { role: 'user', content: question })
    assert.equal(chat.turns.at(-1)?.reply, delta.delta)
    if (i) assert.deepEqual(request.input.at(-2), { role: 'assistant', content: delta.delta })
  }
})

await test('restart renews the saved session, serializes rotation, and signs out without losing registration', async () => {
  const { store, login, attempts } = mockLogin()
  await login()
  const tokens: string[] = []
  const request: typeof fetch = async (_url, init) => {
    const form = init?.body as URLSearchParams
    assert.equal(form.get('grant_type'), 'refresh_token')
    assert.equal(form.get('client_id'), client)
    assert.equal(form.has('scope'), false)
    tokens.push(form.get('refresh_token')!)
    await tick()
    return Response.json({
      access_token: 'temporary',
      expires_in: 3600,
      refresh_token: 'rotation-' + tokens.length,
    })
  }
  await Promise.all([
    resumePlan(store, signal, false, request),
    resumePlan(store, signal, false, request),
  ])
  assert.deepEqual(tokens, ['fixture-renewal', 'rotation-1'])
  assert.equal(attempts.length, 1)
  assert.doesNotMatch(store.getPassword()!, /temporary/)
  let revoked = ''
  const result = await signOutPlan(signal, store, async (_url, init) => {
    revoked = (init?.body as URLSearchParams).get('token')!
    return new Response(null, { status: 200 })
  })
  assert.match(result, /Signed out/)
  assert.equal(revoked, 'rotation-2')
  assert.ok(store.getPassword()?.includes(client))
  await assert.rejects(resumePlan(store, signal, false, request), /fresh sign-in/)
})

await test('transient failures preserve the session and revoked credentials require a new login', async () => {
  const { store, login } = mockLogin()
  await login()
  const before = store.getPassword()
  await assert.rejects(
    resumePlan(store, signal, false, async () =>
      Response.json({ error: 'temporary' }, { status: 503 }),
    ),
    /temporarily/,
  )
  assert.equal(store.getPassword(), before)
  await assert.rejects(
    resumePlan(store, signal, false, async () =>
      Response.json({ error: 'invalid_grant' }, { status: 400 }),
    ),
    /expired/,
  )
  assert.doesNotMatch(store.getPassword()!, /fixture-renewal/)
})

await test('saved login opens picker without a browser and renews before expiry without replaying prompts', async () => {
  const interactive: boolean[] = []
  const calls: string[] = []
  const chat = new LiveChat(
    () => {},
    undefined,
    undefined,
    () =>
      new ChatGPT(
        async (_signal, allow = true) => {
          interactive.push(allow)
          return {
            access: 'grant-' + interactive.length,
            expiresAt: Date.now() + (interactive.length === 1 ? 1000 : 3600000),
          }
        },
        async (url, init) => {
          calls.push(new Headers(init?.headers).get('authorization')!)
          return String(url).endsWith('/models')
            ? catalog()
            : stream(delta, { type: 'response.completed' })
        },
      ),
  )
  chat.startWith(undefined, false, true)
  await tick()
  assert.equal(chat.stage, 'choose')
  assert.deepEqual(interactive, [false, false])
  assert.deepEqual(calls, ['Bearer grant-2'])
  chat.submit('1')
  chat.submit('Hello')
  await tick()
  assert.deepEqual(calls, ['Bearer grant-2', 'Bearer grant-2'])
})
