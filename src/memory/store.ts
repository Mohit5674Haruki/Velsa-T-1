import type { DatabaseSync } from 'node:sqlite'

export type Fact = {
  topic: string
  category: 'preference' | 'decision' | 'detail' | 'task' | 'temporary' | 'language' | 'habit'
  value: string
  importance: number
  expires: number | null
}
export type Entry = Fact & {
  id: number
  source: 'stated' | 'corrected' | 'inferred'
  confidence: number
  updated: number
}

export class MemoryStore {
  private version: number
  private dirty = false
  constructor(
    private readonly db: DatabaseSync,
    readonly persistent: boolean,
  ) {
    db.exec('PRAGMA busy_timeout=1500; PRAGMA secure_delete=ON; PRAGMA temp_store=MEMORY')
    this.transaction(() => {
      const v = db.prepare('PRAGMA user_version').get()?.user_version
      if (v === 1) return
      if (v !== 0) throw new Error('Unknown memory schema')
      db.exec(`
        CREATE TABLE entries(
          id INTEGER PRIMARY KEY AUTOINCREMENT, topic TEXT UNIQUE NOT NULL,
          category TEXT NOT NULL, value TEXT NOT NULL, source TEXT NOT NULL,
          confidence REAL NOT NULL, importance INTEGER NOT NULL, updated INTEGER NOT NULL,
          expires INTEGER
        ) STRICT;
        CREATE TABLE observations(topic TEXT PRIMARY KEY, hits INTEGER NOT NULL, updated INTEGER NOT NULL) STRICT;
        PRAGMA user_version=1;
      `)
    })
    this.version = this.dataVersion()
  }
  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const output = fn()
      this.db.exec('COMMIT')
      return output
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
  }
  private dataVersion() {
    return Number(this.db.prepare('PRAGMA data_version').get()?.data_version)
  }
  // Other Velsa windows may have forgotten or corrected an entry.
  invalidate() {
    const version = this.dataVersion()
    const reset = this.dirty || version !== this.version
    this.version = version
    this.dirty = false
    return reset
  }
  entries(): Entry[] {
    return this.db
      .prepare('SELECT * FROM entries ORDER BY updated DESC, id DESC')
      .all() as unknown as Entry[]
  }
  expire(now: number) {
    const removed = this.db.prepare('DELETE FROM entries WHERE expires <= ?').run(now)
    if (removed.changes) this.dirty = true
    this.db.prepare('DELETE FROM observations WHERE updated <= ?').run(now - 7 * 86400000)
  }
  putFacts(facts: Fact[], now: number) {
    if (!facts.length) return []
    return this.transaction(() =>
      facts.map((fact) => {
        const old = this.db
          .prepare('SELECT id,source,value FROM entries WHERE topic=?')
          .get(fact.topic)

        const row = this.db
          .prepare(
            `INSERT INTO entries(topic,category,value,source,confidence,importance,updated,expires)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(topic) DO UPDATE SET
        category=excluded.category,value=excluded.value,source=excluded.source,confidence=excluded.confidence,
        importance=excluded.importance,updated=excluded.updated,expires=excluded.expires RETURNING id`,
          )
          .get(
            fact.topic,
            fact.category,
            fact.value,
            'stated',
            1,
            fact.importance,
            now,
            fact.expires,
          )
        this.db.prepare('DELETE FROM observations WHERE topic=?').run(fact.topic)
        if (old && old.value !== fact.value) this.dirty = true
        return Number(row?.id)
      }),
    )
  }
  correct(id: number, value: string, now: number) {
    return this.transaction(() => {
      const changed = this.db
        .prepare(
          `UPDATE entries SET value=?, source='corrected',confidence=1,updated=?,
        topic=CASE WHEN topic LIKE category || ' %' OR topic LIKE 'note %' THEN category || ' #' || id ELSE topic END,
        category=CASE WHEN source='inferred' THEN 'preference' ELSE category END,
        expires=CASE WHEN source='inferred' THEN NULL ELSE expires END WHERE id=? RETURNING topic`,
        )
        .get(value, now, id)
      if (!changed) return false
      this.db.prepare('DELETE FROM observations WHERE topic=?').run(String(changed.topic))
      this.dirty = true
      return true
    })
  }
  forget(id: number) {
    return this.transaction(() => {
      const row = this.db.prepare('DELETE FROM entries WHERE id=? RETURNING topic').get(id)
      if (!row) return false
      this.db.prepare('DELETE FROM observations WHERE topic=?').run(String(row.topic))
      this.dirty = true
      return true
    })
  }
  observe(topic: string, now: number) {
    this.db
      .prepare(
        `INSERT INTO observations(topic,hits,updated) SELECT ?,1,?
      WHERE NOT EXISTS(SELECT 1 FROM entries WHERE topic=?)
      ON CONFLICT(topic) DO UPDATE SET hits=hits+1,updated=excluded.updated`,
      )
      .run(topic, now, topic)
  }
  reflect(now: number) {
    this.expire(now)
    // Infer from counts only. No prompts, model output or file data enter this table.
    this.transaction(() => {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO entries(topic,category,value,source,confidence,importance,updated,expires)
        SELECT topic,'habit','Often asks for concise summaries','inferred',0.6,1,?,?
        FROM observations WHERE topic='reply style' AND hits>=3`,
        )
        .run(now, now + 7 * 86400000)
      this.db.exec('DELETE FROM observations WHERE hits>=3')
    })
  }
  close() {
    this.db.close()
  }
}
