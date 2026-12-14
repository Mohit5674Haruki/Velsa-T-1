import { createServer } from 'node:net'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import type { KeyStore } from '../core/key-store.js'
import { grant, planStore, registration, resource, saveSession, signIn } from './chatgpt-auth.js'
import { ConnectionError } from './openrouter.js'

const oauth = 'https://auth.openai.com/api/accounts/oauth/'
const expired = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
])

// Exclusive loopback bind serializes rotating grants across terminal windows.
// No data is exchanged. The OS releases the lock on process exit.
async function exclusive<T>(signal: AbortSignal, work: () => Promise<T>) {
  for (let attempt = 0; attempt < 80; attempt++) {
    signal.throwIfAborted()
    const guard = createServer((socket) => socket.destroy())
    try {
      const ready = once(guard, 'listening')
      guard.listen({ host: '127.0.0.1', port: 48371, exclusive: true })
      await ready
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e
      await delay(100, undefined, { signal })
      continue
    }
    try {
      signal.throwIfAborted()
      return await work()
    } finally {
      guard.close()
    }
  }
  throw new ConnectionError(
    'ChatGPT login is busy in another window or the lock port is unavailable. Try again shortly.',
  )
}

export async function hasPlanSession() {
  try {
    const store = await planStore()
    return Boolean(store.getPassword() && registration(store).refresh)
  } catch {
    return false
  }
}

// Session-only mode keeps the required host and client binding while isolating renewal.
export function temporaryLogin() {
  let temporary: string | null = null
  return async (signal: AbortSignal, interactive = true) => {
    const vault = await planStore()
    const local: KeyStore = {
      getPassword() {
        if (temporary) return temporary
        const saved = registration(vault)
        return JSON.stringify({ ...saved, refresh: undefined })
      },
      setPassword(value) {
        const saved = registration(vault)
        if (!saved.client) {
          const binding = JSON.parse(value) as ReturnType<typeof registration>
          saveSession(vault, { ...binding, refresh: undefined })
        }
        temporary = value
      },
      deleteCredential() {
        temporary = null
        return true
      },
    }
    return resumePlan(local, signal, interactive)
  }
}

export async function connectPlan(signal: AbortSignal, interactive = true) {
  const store = await planStore()
  return resumePlan(store, signal, interactive)
}

export function resumePlan(
  store: KeyStore,
  signal: AbortSignal,
  interactive: boolean,
  request = fetch,
) {
  return exclusive(signal, async () => {
    const saved = registration(store)
    if (!saved.refresh || !saved.client) {
      if (interactive) return signIn(store, signal)
      throw new ConnectionError('ChatGPT needs a fresh sign-in. Say "use ChatGPT".')
    }
    // Once sent, finish saving any rotation even if the user cancels the model lookup.
    const response = await request(oauth + 'token', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: saved.client,
        resource,
        refresh_token: saved.refresh,
      }),
    })
    const token = (await response.json()) as Record<string, unknown>
    if (!response.ok) {
      const reason =
        typeof token.error === 'string'
          ? token.error
          : (token.error as { code?: string } | undefined)?.code
      if (reason && expired.has(reason)) {
        saveSession(store, { ...saved, refresh: undefined })
        throw new ConnectionError(
          'Your saved ChatGPT login expired or was revoked. Please sign in again.',
        )
      }
      throw new ConnectionError(
        'ChatGPT renewal is temporarily unavailable. Your saved login was kept.',
      )
    }
    const scopes = typeof token.scope === 'string' ? token.scope.split(/\s+/) : undefined
    if (
      scopes &&
      (!scopes.includes('resource.invoke') || !scopes.includes('chatgpt.tokens.use.direct'))
    ) {
      saveSession(store, { ...saved, refresh: undefined })
      throw new ConnectionError('ChatGPT plan permission is missing. Please sign in again.')
    }
    if (typeof token.refresh_token === 'string' && token.refresh_token)
      saveSession(store, { ...saved, refresh: token.refresh_token })
    signal.throwIfAborted()
    return grant(token)
  })
}

export async function signOutPlan(signal: AbortSignal, store?: KeyStore, request = fetch) {
  const vault = store ?? (await planStore())
  return exclusive(signal, async () => {
    const saved = registration(vault)
    if (!saved.refresh || !saved.client) return 'No saved ChatGPT login.'
    let confirmed = false
    for (let i = 0; i < 2; i++) {
      try {
        const r = await request(oauth + 'revoke', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(6000),
          body: new URLSearchParams({
            client_id: saved.client,
            token_type_hint: 'refresh_token',
            token: saved.refresh,
          }),
        })
        confirmed = r.status === 200
        if (r.status < 500) break
      } catch {
        /* One bounded retry, then report local-only sign-out. */
      }
      if (i === 0) await delay(400)
    }
    saveSession(vault, { ...saved, refresh: undefined })
    return confirmed
      ? 'Signed out of ChatGPT.'
      : 'Removed the local login. Remote sign-out was not confirmed. Check ChatGPT settings.'
  })
}
