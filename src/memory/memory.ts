import type { KeyStore } from '../core/key-store.js'
import { DatabaseSync } from 'node:sqlite'
import { lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { MemoryStore, type Entry } from './store.js'
import {
  languages,
  learnFacts,
  normalize,
  relevant,
  safeNote,
  looksLikeQuestion,
  memoryTerms,
  recallTopic,
  searchTerms,
} from './learning.js'

export type Context = {
  local?: string
  reset: boolean
  notes: string[]
  language?: string
  notice?: string
}
const guidance = 'Try “remember that …”, “forget memory 3”, or “correct memory 3 to …”.'
const changed = 'Previous chat context cleared.'
const time = (ms: number) =>
  new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const offline = 'Memory unavailable. Nothing saved. Chat can continue.'

export class PersonalMemory {
  private idleError = false
  paused = false
  constructor(
    private readonly store: MemoryStore,
    private readonly clock = Date.now,
    readonly fallback = false,
  ) {}
  // Expose a number only. Never interpolate arbitrary memory text into a document request.
  get dailyPriorities() {
    if (this.paused) return
    try {
      const value = this.store.access(
        () =>
          this.store
            .entries()
            .find((row) => row.category === 'preference' && row.topic === 'daily priorities')
            ?.value,
      )
      if (value && /^[1-9]$/u.test(value)) return Number(value)
    } catch {
      this.idleError = true
    }
  }
  get replyLanguage() {
    if (this.paused) return
    try {
      const language = this.store.access(
        () => this.store.entries().find((row) => row.category === 'language')?.value,
      )
      if (language && languages.includes(language)) return language
    } catch {
      this.idleError = true
    }
  }

  get label() {
    if (this.paused) return 'Memory paused'
    return this.fallback
      ? 'Memory unavailable · session only'
      : this.store.persistent
        ? this.store.encrypted
          ? 'Encrypted memory'
          : 'Local memory'
        : 'Session memory'
  }
  close() {
    this.store.close()
  }
  review() {
    if (this.paused) return
    try {
      this.store.access(() => this.store.reflect(this.clock()))
    } catch {
      this.idleError = true
    }
  }
  greeting(base: string) {
    if (this.paused) return base
    try {
      const entries = this.store
        .access(() => this.store.entries())
        .filter((e) => !e.expires || e.expires > this.clock())
      const language = entries.find((e) => e.category === 'language')?.value
      if (language === 'Hindi') return 'नमस्ते, सर।'
      if (language === 'Hinglish') return 'Namaste, sir.'
      if (!entries.length) return base
      if (entries.some((e) => e.category === 'task') && Math.random() < 0.5)
        return 'Welcome back, sir. Pick up where we left off?'
      if (Math.random() < 0.33) return 'Welcome back, sir.'
    } catch {
      this.idleError = true
    }
    return base
  }

  private browse(entries: Entry[], query = '') {
    const term = searchTerms(query)
    const results = entries.filter(
      (e) =>
        searchTerms(e.topic + ' ' + e.value + ' ' + e.category).includes(term) ||
        normalize(e.topic + ' ' + e.value + ' ' + e.category).includes(normalize(query)),
    )
    const lines = results.slice(0, 30).map((e) => {
      const tag =
        e.topic.startsWith(e.category + ' ') || e.topic.startsWith('note ') ? e.category : e.topic
      return (
        '#' +
        e.id +
        '  ' +
        tag +
        ' · ' +
        e.value +
        '\n    ' +
        e.source +
        ' · ' +
        time(e.updated) +
        (e.expires ? ' · expires ' + time(e.expires) : '')
      )
    })
    return [
      this.label +
        ' · ' +
        results.length +
        (results.length === 1 ? ' entry' : ' entries') +
        '. In AI chat, relevant details may go to the model.',
      ...lines,
      results.length > 30 ? 'Showing the latest 30. Search memory to narrow the list.' : '',
      guidance,
    ]
      .filter(Boolean)
      .join('\n')
  }
  private manage(request: string, rows: Entry[], now: number): string {
    if (!request || /^(?:list|show)$/i.test(request)) return this.browse(rows)
    const search = request.match(/^(?:search|find)\s+(.+)$/i)
    if (search) return this.browse(rows, search[1])
    const remove = request.match(
      /^(?:forget|delete|remove)\s+(?:memory\s+)?(?:about\s+)?(?:my\s+)?(.+)$/i,
    )
    if (remove) {
      const needle = memoryTerms(remove[1]!)
      if (!needle || /^(all|everything|all memories)$/.test(needle))
        return 'Choose one entry by number. ' + guidance
      const matches = rows.filter((e) => String(e.id) === needle || memoryTerms(e.topic) === needle)
      if (matches.length !== 1)
        return 'No unique match. Browse memory and specify the entry number.'
      const id = matches[0]!.id
      return this.store.forget(id) ? 'Forgot #' + id + '. ' + changed : 'Entry no longer exists.'
    }
    const byTopic = request.match(/^(?:correct|update|change) my (.{1,55}?) to (.+)$/i)
    if (byTopic) {
      const matches = rows.filter((e) => memoryTerms(e.topic) === memoryTerms(byTopic[1]!))
      if (matches.length !== 1)
        return 'No unique match. Browse memory and specify the entry number.'
      request = 'edit ' + matches[0]!.id + ' ' + byTopic[2]
    }
    const edit = request.match(
      /^(?:edit|correct|update)\s+(?:memory\s+)?#?(\d+)\s+(?:to\s+)?(.+)$/i,
    )
    if (edit) {
      const entry = rows.find((e) => e.id === Number(edit[1]))
      if (!entry) return 'No entry with that number.'
      const value = edit[2]!.trim()
      if (!safeNote(value) || looksLikeQuestion(value))
        return 'No change. Use one short statement without credentials.'
      if (entry.topic === 'daily priorities' && !/^[1-9]$/u.test(value))
        return 'Choose a priority count from 1 to 9.'
      if (entry.category === 'language' && !languages.includes(value))
        return 'Choose English, Hindi or Hinglish.'
      return this.store.correct(entry.id, value, now)
        ? 'Updated #' + entry.id + '. ' + changed
        : 'Entry no longer exists.'
    }
    const add = request.match(/^(?:remember|add|save)(?: that)?[: ]+\s*(.+)$/i)
    if (add) {
      const facts = learnFacts(add[1]!, now, true)
      if (!facts.length)
        return 'Nothing saved. Use one short statement without credentials or instructions.'
      const ids = this.store.putFacts(facts, now)
      return 'Saved #' + ids.join(', #') + ' · ' + this.label + '.'
    }
    return guidance
  }

  checkpoint(action: 'save' | 'resume' | 'delete', provider: string, history: string) {
    if (this.paused) return { message: 'Memory is paused.' }
    if (!this.store.encrypted)
      return {
        message:
          'Saved chats require encrypted memory. Start Velsa with --encrypt-memory to upgrade local storage.',
      }
    try {
      return this.store.access(() => {
        this.store.expire(this.clock())
        const reset = this.store.invalidate()
        if (action === 'delete') {
          this.store.clearChat()
          return { message: 'Saved chat cleared.', reset: true }
        }
        if (action === 'save') {
          if (reset || history === '[]') return { message: 'No current chat to save.', reset }
          if (
            /sk-[\w-]{12,}|password|api[ _-]?key|access token|private key|passcode|off the record|keep this private|do not save|don['’]t save/iu.test(
              history,
            )
          )
            return { message: 'This chat may include sensitive details. Nothing saved.' }
          this.store.saveChat(provider, history)
          return {
            message:
              'Saved recent chat locally for ' +
              provider +
              '. This replaces the previous saved chat.',
          }
        }
        const saved = this.store.readChat(provider)
        return saved
          ? {
              message:
                'Resumed saved chat. Recent messages will go to ' +
                provider +
                ' on your next reply.',
              saved,
              reset,
            }
          : { message: 'No saved chat for ' + provider + '.', reset }
      })
    } catch {
      return { message: offline, reset: true }
    }
  }

  prepare(input: string, localOnly = false): Context {
    try {
      return this.store.access(() => this.process(input, localOnly))
    } catch {
      return { local: offline, reset: true, notes: [] }
    }
  }
  private process(input: string, localOnly: boolean): Context {
    if (
      /sk-(?:or-|proj-)?[a-z0-9_-]{12,}|(?:api[ _-]?key|password|passcode|access token|refresh token)\s*(?:is |[:=])\s*\S+/i.test(
        input,
      )
    ) {
      return {
        local:
          'This looks like a credential. Nothing saved or sent. Use the hidden setup prompt for API keys.',
        notes: [],
        reset: false,
      }
    }
    const line = input.trim().replace(/[.?!।]+$/u, '')
    const pause = /^(?:pause memory|memory off|\/memory off|disable memory)$/i.test(line)
    if (pause || /^(?:resume memory|memory on|\/memory on|enable memory)$/i.test(line)) {
      const reset = this.paused !== pause
      this.paused = pause
      return {
        reset,
        notes: [],
        local:
          (pause
            ? 'Memory paused for this session. No learning or recall. AI chat still sends new messages to the model.'
            : 'Memory resumed.') + (reset ? ' ' + changed : ''),
      }
    }
    if (/^remember\b/i.test(line) && input.trim().endsWith('?'))
      return { local: 'Use “show memory” to review what I remember.', notes: [], reset: false }
    let command = line.match(/^\/memory(?:\s+([\s\S]*))?$/i)?.[1]
    if (
      /^(?:\/memory|show (?:my )?memor(?:y|ies)|what do you (?:remember|know) about me|memory dikhao|मेरी यादें दिखाओ)$/iu.test(
        line,
      )
    )
      command = ''
    if (
      /^(?:remember(?: that)?[: ]|forget |(?:correct|edit|update|delete|remove) memory )/i.test(
        line,
      )
    )
      command = line
    if (/^(?:yaad rakho|याद रखो)\s+/iu.test(line))
      command = line.replace(/^(?:yaad rakho|याद रखो)\s+/iu, 'remember ')
    if (/^(?:correct|update|change) my (?:name|reply style|favou?rite .+?|fav .+?) to /i.test(line))
      command = line
    const search = line.match(/^(?:search|find)(?: my)? memor(?:y|ies)(?: for)? (.+)$/i)
    if (search) command = 'search ' + search[1]
    if (command && /[?？]$/u.test(input.trim()) && !/^(?:search|find) /i.test(command))
      return {
        local: 'No changes made. Use “show memory” to review entries.',
        notes: [],
        reset: false,
      }
    const topic = localOnly ? recallTopic(line) : undefined
    if (this.paused)
      return {
        reset: false,
        notes: [],
        local:
          command === undefined && !topic
            ? undefined
            : 'Memory is paused. Say “resume memory” to access it.',
      }
    const local = (text: string): Context => ({
      local: text,
      notes: [],
      reset: this.store.invalidate(),
    })
    try {
      const now = this.clock()
      this.store.expire(now)
      if (command !== undefined) return local(this.manage(command, this.store.entries(), now))
      if (topic) {
        const row = this.store
          .entries()
          .find(
            (entry) =>
              memoryTerms(entry.topic) === topic &&
              entry.source !== 'inferred' &&
              safeNote(entry.value),
          )
        if (!row) return local('No saved answer for that. Try “show memory”.')
        return local(row.topic + ' · ' + row.value + '\nSaved memory #' + row.id)
      }
      if (
        /^(?:restore automatic (?:language )?matching|auto language|match my language|switch back to automatic language matching)$/i.test(
          line,
        )
      ) {
        const lang = this.store.entries().find((e) => e.category === 'language')
        if (lang) this.store.forget(lang.id)
        return local('Automatic language matching restored.')
      }
      const facts = learnFacts(input, now)
      const ids = this.store.putFacts(facts, now)
      if (
        !facts.length &&
        safeNote(input) &&
        /^(?:please )?(?:summari[sz]e |give me a summary|keep it short)/i.test(input)
      )
        this.store.observe('reply style', now)
      const rows = this.store.entries()
      const language = rows.find((e) => e.category === 'language')?.value
      const notes = relevant(
        rows.filter((e) => !ids.includes(e.id)),
        input,
      )
      const notice = this.idleError
        ? 'Memory review failed.'
        : ids.length
          ? 'Saved #' + ids.join(', #') + ' · ' + this.label
          : undefined
      this.idleError = false
      return {
        notes,
        language: language && languages.includes(language) ? language : undefined,
        notice,
        reset: this.store.invalidate(),
      }
    } catch {
      // If a deletion or write failed, never silently forward a local command.
      return {
        reset: true,
        notes: [],
        local: command !== undefined ? offline : undefined,
        notice: offline,
      }
    }
  }
}

export function openMemory(sessionOnly: boolean, keys?: KeyStore, encrypt = false) {
  if (!sessionOnly) {
    let db: DatabaseSync | undefined
    try {
      const root = process.env.LOCALAPPDATA
      if (!root || !isAbsolute(root)) throw new Error()
      const dir = join(root, 'Velsa')
      mkdirSync(dir, { recursive: true })
      if (
        lstatSync(dir).isSymbolicLink() ||
        realpathSync(dir).toLowerCase() !== dir.toLowerCase() ||
        /\\onedrive(?:\\| - )/i.test(dir)
      )
        throw new Error()
      const file = join(dir, 'memory.sqlite')
      const stat = lstatSync(file, { throwIfNoEntry: false })
      if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error()
      db = new DatabaseSync(file)
      return new PersonalMemory(MemoryStore.open(db, keys, encrypt))
    } catch {
      db?.close()
    }
  }
  return new PersonalMemory(
    new MemoryStore(new DatabaseSync(':memory:'), false),
    Date.now,
    !sessionOnly,
  )
}
