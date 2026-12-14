import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import type { KeyStore } from '../core/key-store.js'
import { ConnectionError } from './openrouter.js'

const issuer = 'https://auth.openai.com'
export const resource = 'https://api.openai.com/v1'
const dynamic = 'dynamic_agent_client'
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'))
const random = () => randomBytes(32).toString('base64url')
export type Registration = { host: string; client?: string; subject?: string; refresh?: string }
type Browser = (url: string) => Promise<void>

async function openBrowser(url: string) {
  const child = spawn(
    join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe'),
    ['url.dll,FileProtocolHandler', url],
    { stdio: 'ignore', windowsHide: true },
  )
  await once(child, 'spawn')
  child.unref()
}

export function registration(store: KeyStore): Registration {
  const raw = store.getPassword()
  if (!raw) {
    const first = { host: 'urn:uuid:' + randomUUID() }
    store.setPassword(JSON.stringify(first))
    return first
  }
  const saved = JSON.parse(raw) as Registration
  if (
    typeof saved?.host !== 'string' ||
    !/^(?:urn:uuid:)?[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      saved.host,
    ) ||
    (saved.refresh !== undefined &&
      (!saved.client || typeof saved.refresh !== 'string' || !saved.refresh)) ||
    (saved.client !== undefined &&
      (!validClient(saved.client) || typeof saved.subject !== 'string'))
  )
    throw new ConnectionError('Invalid ChatGPT registration in Windows Credential Manager.')
  // Earlier builds stored a bare UUID. Keep the host and account binding intact.
  if (!saved.host.startsWith('urn:uuid:')) {
    saved.host = 'urn:uuid:' + saved.host
    store.setPassword(JSON.stringify(saved))
  }
  return saved
}
function validClient(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{5,256}$/.test(id) && id !== dynamic
}

async function authorize(saved: Registration, signal: AbortSignal, browser: Browser) {
  const state = random(),
    nonce = random(),
    verifier = random()
  const server = createServer()
  try {
    signal.throwIfAborted()
    const listening = once(server, 'listening', { signal })
    server.listen(0, '127.0.0.1')
    await listening
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error()
    const host = '127.0.0.1:' + address.port
    const redirect = 'http://' + host + '/auth/callback'
    const params = new URLSearchParams({
      client_id: saved.client ?? dynamic,
      ...(saved.client ? {} : { agent_name_hint: 'Velsa' }),
      ext_agent_host_id: saved.host,
      response_type: 'code',
      redirect_uri: redirect,
      scope: 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
      resource,
      state,
      nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    })
    return await new Promise<{
      client: string
      code: string
      redirect: string
      verifier: string
      nonce: string
    }>((resolve, reject) => {
      const abort = () => reject(new ConnectionError('ChatGPT sign-in stopped or timed out.'))
      if (signal.aborted) return abort()
      signal.addEventListener('abort', abort, { once: true })
      let settled = false
      server.on('request', (req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.setHeader('Connection', 'close')
        const query = new URLSearchParams(req.url?.split('?').slice(1).join('?'))
        if (
          settled ||
          req.method !== 'GET' ||
          req.headers.host !== host ||
          !req.url?.startsWith('/auth/callback?') ||
          query.get('state') !== state ||
          query.getAll('state').length !== 1
        ) {
          res.writeHead(400).end('Invalid sign-in attempt.')
          return
        }
        settled = true
        signal.removeEventListener('abort', abort)
        res.end('Return to Velsa to check your sign-in. You can close this tab.')
        const client = query.get('client_id') ?? saved.client
        const code = query.get('code')
        if (query.has('error'))
          return reject(
            new ConnectionError(
              'ChatGPT sign-in was declined or unavailable. No plan access was granted.',
            ),
          )
        if (
          !validClient(client) ||
          (saved.client && client !== saved.client) ||
          !code ||
          query.getAll('code').length !== 1 ||
          query.getAll('client_id').length > 1
        )
          return reject(
            new ConnectionError('ChatGPT registration was incomplete or did not match.'),
          )
        resolve({ client, code, redirect, verifier, nonce })
      })
      void browser(issuer + '/api/accounts/authorize?' + params.toString()).catch(reject)
    })
  } finally {
    server.close()
    server.closeAllConnections()
  }
}

export type Grant = { access: string; expiresAt: number }
export function grant(token: Record<string, unknown>): Grant {
  if (typeof token.access_token !== 'string' || !token.access_token)
    throw new ConnectionError('Missing ChatGPT access grant.')
  const seconds =
    typeof token.expires_in === 'number' && token.expires_in > 0 ? token.expires_in : 3600
  return { access: token.access_token, expiresAt: Date.now() + seconds * 1000 }
}
export async function signIn(
  store: KeyStore,
  cancel: AbortSignal,
  browser: Browser = openBrowser,
  request = fetch,
  verifyKeys: JWTVerifyGetKey = keys,
) {
  const saved = registration(store)
  const auth = await authorize(
    saved,
    AbortSignal.any([cancel, AbortSignal.timeout(180000)]),
    browser,
  )
  const response = await request(issuer + '/api/accounts/oauth/token', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.any([cancel, AbortSignal.timeout(20000)]),
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: auth.client,
      code: auth.code,
      code_verifier: auth.verifier,
      redirect_uri: auth.redirect,
      resource,
    }),
  })
  if (!response.ok)
    throw new ConnectionError('ChatGPT sign-in exchange failed. Start a fresh sign-in.')
  const token = (await response.json()) as Record<string, unknown>
  if (typeof token.id_token !== 'string')
    throw new ConnectionError('OpenAI did not return a verified identity.')
  const { payload } = await jwtVerify(token.id_token, verifyKeys, {
    issuer,
    audience: auth.client,
    algorithms: ['RS256'],
    requiredClaims: ['sub', 'exp', 'nonce', 'iat'],
  })
  cancel.throwIfAborted()
  if (
    payload.nonce !== auth.nonce ||
    !payload.sub ||
    (saved.subject && saved.subject !== payload.sub) ||
    (payload.azp !== undefined && payload.azp !== auth.client)
  )
    throw new ConnectionError('ChatGPT identity did not match this sign-in.')
  const binding = { host: saved.host, client: auth.client, subject: payload.sub }
  if (!saved.client) saveSession(store, binding)
  const scopes = typeof token.scope === 'string' ? token.scope.split(/\s+/) : []
  if (
    !scopes.includes('chatgpt.tokens.use.direct') ||
    !scopes.includes('resource.invoke') ||
    typeof token.access_token !== 'string' ||
    !token.access_token
  )
    throw new ConnectionError('Signed in, but ChatGPT plan usage was not granted to Velsa.')
  if (typeof token.refresh_token !== 'string' || !token.refresh_token)
    throw new ConnectionError(
      'OpenAI did not grant a renewable ChatGPT login. Please review offline access.',
    )
  saveSession(store, { ...binding, refresh: token.refresh_token })
  return grant(token)
}

export function saveSession(store: KeyStore, value: Registration) {
  try {
    store.setPassword(JSON.stringify(value))
  } catch {
    throw new ConnectionError(
      'Windows could not save your ChatGPT session. Check Credential Manager.',
    )
  }
}

export async function planStore() {
  if (process.platform !== 'win32')
    throw new ConnectionError('ChatGPT registration requires Windows in this build.')
  const { Entry } = await import('@napi-rs/keyring')
  return new Entry('Velsa.ChatGPT', 'registration')
}
