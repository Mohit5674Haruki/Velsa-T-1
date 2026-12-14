import type { Entry } from '@napi-rs/keyring'

export type KeyStore = Pick<Entry, 'getPassword' | 'setPassword' | 'deleteCredential'>

export async function windowsKeyStore(
  service = 'Velsa.OpenRouter',
  account = 'api-key',
): Promise<KeyStore | undefined> {
  if (process.platform !== 'win32') return
  try {
    const { Entry } = await import('@napi-rs/keyring')
    return new Entry(service, account)
  } catch {
    // Missing native bindings must not prevent session-only chat.
    return
  }
}
