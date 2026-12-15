import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { KeyStore } from '../core/key-store.js'

// Only the encrypted snapshot goes to disk. SQLite still handles atomic replacement
// and serializes writers across windows. The working database stays in RAM.
function seal(key: Buffer, data: Uint8Array) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  const body = Buffer.concat([cipher.update(data), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), body])
}
function unseal(key: Buffer, blob: Uint8Array) {
  const decipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12))
  decipher.setAuthTag(blob.subarray(12, 28))
  return Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()])
}

export class Vault {
  readonly working = new DatabaseSync(':memory:')
  private key: Buffer
  private version = -1
  constructor(
    private readonly disk: DatabaseSync,
    keys: KeyStore,
    migrate: boolean,
  ) {
    disk.exec(
      'PRAGMA busy_timeout=1500; PRAGMA secure_delete=ON; PRAGMA temp_store=MEMORY; BEGIN IMMEDIATE',
    )
    try {
      const schema = disk.prepare('PRAGMA user_version').get()?.user_version
      if (schema !== 2 && !(migrate && schema === 1)) throw new Error('Unsupported memory format')
      let saved = keys.getPassword()
      if (!saved && schema === 1) {
        const generated = randomBytes(32).toString('base64')
        keys.setPassword(generated)
        saved = keys.getPassword()
        if (saved !== generated) throw new Error('Memory key unavailable')
      }
      if (!saved) throw new Error('Missing memory key')
      this.key = Buffer.from(saved, 'base64')
      if (this.key.length !== 32) throw new Error('Invalid memory key')
      if (schema === 1) {
        this.working.deserialize(disk.serialize())
        this.working.exec(
          'CREATE TABLE checkpoint(id INTEGER PRIMARY KEY CHECK(id=1), provider TEXT NOT NULL, history TEXT NOT NULL) STRICT',
        )
        disk.exec(
          'DROP TABLE entries; DROP TABLE observations; CREATE TABLE vault(id INTEGER PRIMARY KEY CHECK(id=1), data BLOB NOT NULL) STRICT; PRAGMA user_version=2',
        )
        this.save()
      }
      this.load()
      this.version = this.dataVersion()
      disk.exec('COMMIT')
    } catch (error) {
      if (disk.isTransaction) disk.exec('ROLLBACK')
      this.working.close()
      throw error
    }
  }
  private dataVersion() {
    return Number(this.disk.prepare('PRAGMA data_version').get()?.data_version)
  }
  private load() {
    const data = this.disk.prepare('SELECT data FROM vault WHERE id=1').get()?.data
    if (!(data instanceof Uint8Array)) throw new Error('Missing memory snapshot')
    this.working.deserialize(unseal(this.key, data))
    this.working.prepare('SELECT id FROM entries LIMIT 1').get()
    this.working.prepare('SELECT id FROM checkpoint LIMIT 1').get()
  }
  private save() {
    this.disk
      .prepare('INSERT OR REPLACE INTO vault VALUES(1,?)')
      .run(seal(this.key, this.working.serialize()))
  }
  private changes() {
    return this.working.prepare('SELECT total_changes() AS n').get()?.n
  }
  run<T>(action: (reloaded: boolean) => T) {
    this.disk.exec('BEGIN IMMEDIATE')
    try {
      const version = this.dataVersion()
      const reloaded = version !== this.version
      if (reloaded) this.load()
      const before = this.changes()
      const result = action(reloaded)
      if (before !== this.changes()) this.save()
      this.disk.exec('COMMIT')
      this.version = version
      return result
    } catch (error) {
      this.version = -1
      if (this.disk.isTransaction) this.disk.exec('ROLLBACK')
      throw error
    }
  }
  close() {
    this.key.fill(0)
    this.disk.close()
  }
}
