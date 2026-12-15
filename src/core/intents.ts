import type { Effort } from '../providers/openrouter.js'

type Switch = 'emma' | 'stats' | 'motion' | 'details' | 'autonomous' | 'fullaccess' | 'memory'
type SearchArea = 'workspace' | 'memory' | 'docs' | 'code' | 'project'
type State = 'on' | 'off' | 'toggle'
export type Control =
  | { name: Switch; setting: State }
  | { name: 'orb'; setting: 'text' | 'sixel' | 'toggle' }
  | {
      name:
        | 'quick'
        | 'home'
        | 'help'
        | 'model'
        | 'exit'
        | 'clear'
        | 'limits'
        | 'workspace'
        | 'project'
        | 'auto'
        | Effort
    }

type Intent =
  | { kind: 'controls'; actions: Control[] }
  | { kind: 'clarify'; question: string; subject?: Switch | 'effort' }
  | { kind: 'assist' }
  | { kind: 'search'; area: SearchArea; query: string }
  | { kind: 'request'; text: string }

const vocabulary = {
  on: 'enable activate start resume expand unpause chalu chaalu चालू शुरू',
  off: 'disable deactivate stop pause hide collapse fold band roko बंद बन्द रोक रोको छिपाओ',
  show: 'display list dikhao dikha दिखाओ दिखा बताओ',
  use: 'switch select choose change set badlo lagao बदलो लगाओ',
  toggle: 'toggle',
  emma: 'एम्मा एमा',
  motion: 'animation animations एनिमेशन एनीमेशन',
  stats: 'statistics आँकड़े आंकड़े स्टैट्स',
  details: 'detail विवरण डिटेल्स',
  orb: 'logo ऑर्ब',
  fullaccess: 'फुलएक्सेस',
  autonomous: 'ऑटोनॉमस',
  quick: 'instant क्विक',
  memory: 'memories यादें मेमोरी',
  model: 'models मॉडल',
  effort: 'reasoning रीजनिंग',
  limits: 'limit allowance लिमिट',
  help: 'shortcuts controls madad मदद',
  home: 'होम',
  read: 'open padho पढ़ो पढो खोलो',
  search: 'find dhundo dhoondo खोजो ढूंढो',
  files: 'documents फ़ाइलें फाइलें',
  workspace: 'वर्कस्पेस',
  code: 'source codebase कोड',
  docs: 'documentation दस्तावेज़',
  project: 'प्रोजेक्ट',
} as const
type Word = keyof typeof vocabulary
const dictionary = new Map<string, Word>()
for (const key of Object.keys(vocabulary) as Word[]) {
  for (const alias of (key + ' ' + vocabulary[key]).split(' ')) dictionary.set(alias, key)
}

// Bound error correction to a single edit or adjacent transposition in a
// command slot. Never apply it to a filename, argument or confirmation.
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false
  if (a.length > b.length) return near(b, a)
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1)
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  )
}
function word(token: string): Word | undefined {
  const known = dictionary.get(token)
  if (known || !/^[a-z]{4,14}$/.test(token)) return known
  let result: Word | undefined
  for (const [candidate, key] of dictionary) {
    if (candidate.length < 4 || !near(token, candidate)) continue
    if (result && result !== key) return
    result = key
  }
  return result
}

function polite(text: string) {
  return text
    .trim()
    .replace(
      /^(?:(?:hey\s+)?velsa[, ]+|(?:can|could|will|would) you\s+|(?:please|pls|plz|kindly|zara|jara|कृपया|ज़रा|जरा|मुझे|mujhe)\s+)+/iu,
      '',
    )
}
const punctuation = /[.!?।]+$/u
const filler = new Set(
  'the my a me to for mode मोड karo kar do kr kardo krdo करो कर दो करदो please pls plz now ab अभी'.split(
    ' ',
  ),
)
const switches = new Set<Word>([
  'emma',
  'stats',
  'motion',
  'details',
  'memory',
  'autonomous',
  'fullaccess',
])
const isSwitch = (name: Word | undefined): name is Switch => !!name && switches.has(name)
const ask = (question: string, subject?: Switch | 'effort'): Intent => ({
  kind: 'clarify',
  question,
  subject,
})
const controls = (...actions: Control[]): Intent => ({ kind: 'controls', actions })
const request = (text: string): Intent => ({ kind: 'request', text })

function control(text: string, previous?: Switch): Intent | undefined {
  if (text.length > 130 || !/^[\p{L}\p{M} ,.!?।]+$/u.test(text)) return
  if (/(?:^|\s)(?:not|no|never|dont|mat|नहीं|मत|nahi|nahin|without|if|unless)(?:\s|$)/iu.test(text))
    return
  const phrase = polite(text)
    .replace(punctuation, '')
    .trim()
    .toLowerCase()
    .replace(/full access|फुल एक्सेस/gu, 'fullaccess')
    .replace(/reasoning effort/g, 'effort')
  if (!/[?？]$/.test(text)) {
    if (/^velsa band karo$/i.test(text)) return controls({ name: 'exit' })
    if (/^(?:exit|quit|close velsa|वेल्सा बंद करो)$/.test(phrase)) return controls({ name: 'exit' })
    if (
      /^(?:clear (?:the |my )?(?:chat|conversation|history)|start (?:over|a new chat)|chat (?:clear karo|saaf karo)|चैट साफ करो)$/.test(
        phrase,
      )
    )
      return controls({ name: 'clear' })
  }
  const tokens = phrase.split(/\s+/).filter((t) => !filler.has(t))
  const exact = tokens.join(' ')
  if (/^(?:(?:show|open|go|return) )?(?:home(?: screen)?|big orb)$/.test(exact))
    return controls({ name: 'home' })
  if (/^(?:check|show|see) (?:openrouter )?(?:rate )?limits?$/.test(exact))
    return controls({ name: 'limits' })
  if (/^(?:open|show|bring up|use) (?:model picker|model list|model menu|models)$/.test(exact))
    return controls({ name: 'model' })
  if (!tokens.length || tokens.length > 5) return
  const words = tokens.map((t) => word(t) ?? t)
  const intent = words.filter((w) => ['on', 'off', 'use', 'show', 'toggle'].includes(w))
  const objects = words.filter(
    (w) => !intent.includes(w) && !['turn', 'put', 'make', 'करें'].includes(w),
  )
  if (objects.length === 1 && objects[0] === 'it' && previous) objects[0] = previous
  if (!objects.length && previous && intent.length === 1 && tokens.length === 1)
    objects.push(previous)
  if (objects.length === 2 && objects.includes('orb') && objects.includes('motion'))
    objects.splice(objects.indexOf('orb'), 1)
  if (objects.length === 2 && objects.includes('effort')) {
    const level = objects.find((w) => w !== 'effort')
    if (
      level &&
      ['high', 'medium', 'low', 'minimal', 'none', 'auto'].includes(level) &&
      intent.every((w) => w === 'use')
    )
      return controls({ name: level as Effort | 'auto' })
  }
  if (
    objects.length === 2 &&
    objects.includes('orb') &&
    intent.every((w) => w === 'use' || w === 'show')
  ) {
    const setting = objects.find((w) => w !== 'orb')
    if (setting === 'sixel' || setting === 'text') return controls({ name: 'orb', setting })
  }
  if (objects.length !== 1) return
  const name = objects[0] as Word
  const verbs = intent.filter((w) => w !== 'use' || intent.length === 1)
  const verb = verbs[0]
  if (verbs.length > 1)
    return isSwitch(name) && name !== 'autonomous' && name !== 'fullaccess'
      ? ask('Should I turn ' + name + ' on or off?', name)
      : undefined
  if (!verb && tokens.some((t) => !dictionary.has(t))) return
  if (name === 'effort' && (!verb || verb === 'use'))
    return ask('Which reasoning effort, low, medium, high or auto?', 'effort')
  if (name === 'orb' && verb === 'toggle') return controls({ name, setting: 'toggle' })
  if (name === 'quick' && (!verb || verb === 'use' || verb === 'on')) return controls({ name })
  if (name === 'model' && (verb === 'use' || verb === 'show')) return controls({ name })
  if ((name === 'limits' || name === 'help' || name === 'home') && (!verb || verb === 'show'))
    return controls({ name })
  if (!isSwitch(name)) return
  if (name === 'fullaccess' || name === 'autonomous') {
    // Never infer permission from a mentioned mode, typo or pronoun.
    if (
      !tokens.every((t) =>
        [
          'autonomous',
          'fullaccess',
          'on',
          'off',
          'enable',
          'disable',
          'toggle',
          'turn',
          'activate',
          'deactivate',
          'chalu',
          'chaalu',
          'band',
          'चालू',
          'बंद',
          'ऑटोनॉमस',
        ].includes(t),
      ) ||
      !['on', 'off', 'toggle'].includes(verb ?? '') ||
      text.endsWith('?')
    )
      return ask(
        'Please say enable or disable ' +
          (name === 'fullaccess' ? 'Full Access' : 'Autonomous mode') +
          '.',
      )
  }
  if (
    text.endsWith('?') &&
    /^(?:emma|memory|motion|animation|stats|details) (?:on|off)$/.test(phrase)
  )
    return ask('Do you want to turn ' + name + ' on or off?', name)
  if (name === 'memory' && (!verb || verb === 'show')) return request('show memory')
  if (name === 'memory' && (verb === 'use' || verb === 'toggle')) return
  if (verb === 'show' && name !== 'stats' && name !== 'details') return
  if (verb === 'use' && name !== 'emma') return
  if (!verb) return ask('Turn ' + name + ' on or off?', name)
  const setting = verb === 'show' || verb === 'use' ? 'on' : verb
  if (setting === 'on' || setting === 'off' || setting === 'toggle')
    return controls({ name, setting })
}

// The model can propose only reversible controls and local listings. Its output is never
// reparsed as user input, even after confirmation.
const proposals: Record<string, Control> = {
  stats_on: { name: 'stats', setting: 'on' },
  stats_off: { name: 'stats', setting: 'off' },
  details_on: { name: 'details', setting: 'on' },
  details_off: { name: 'details', setting: 'off' },
  motion_on: { name: 'motion', setting: 'on' },
  motion_off: { name: 'motion', setting: 'off' },
  orb_text: { name: 'orb', setting: 'text' },
  orb_sixel: { name: 'orb', setting: 'sixel' },
  home: { name: 'home' },
  help: { name: 'help' },
  model: { name: 'model' },
  list_workspace: { name: 'workspace' },
  list_project: { name: 'project' },
}
export const interpretationPrompt =
  'Classify the requested terminal change or local file listing. list_workspace lists documents. list_project lists approved source files. Return just one exact identifier from ' +
  Object.keys(proposals).join(', ') +
  '. Use NONE for discussion, negation, ambiguity, multiple actions or other requests. No explanation.'

export class IntentRouter {
  private search?: SearchArea
  get awaitingQuery() {
    return !!this.search
  }
  private previous?: Switch
  private effort = false
  private proposal?: Control
  reset() {
    this.search = undefined
    this.previous = undefined
    this.effort = false
    this.proposal = undefined
  }
  propose(output: string) {
    const id = output.trim()
    this.proposal = Object.hasOwn(proposals, id) ? proposals[id] : undefined
    return this.proposal
      ? 'Apply “' + id.replace('_', ' ') + '”? Say yes or no.'
      : 'Which terminal setting or file list do you mean?'
  }
  route(input: string): Intent {
    const { previous, effort, proposal, search } = this
    this.reset()
    if (proposal) {
      if (/^(?:yes|haan|हाँ|apply)[.!।]?$/iu.test(input)) return controls(proposal)
      if (/^(?:no|cancel|nahi|नहीं)[.!।]?$/iu.test(input)) return ask('No change made.')
    }
    if (effort && /^(?:auto|high|low|medium|minimal|none)$/i.test(input))
      return controls({ name: input.toLowerCase() as Effort | 'auto' })
    if (/[\r\n]/.test(input) || input.startsWith('/')) return request(input)
    if (search) {
      if (/^(?:no|cancel|skip|रहने दो|नहीं)[.!।]?$/iu.test(input)) return ask('Search cancelled.')
      if (input.length > 100) return ask('Search cancelled. Use up to 100 characters.')
      return { kind: 'search', area: search, query: input }
    }
    const single = control(input, previous)
    if (single) {
      if (single.kind === 'controls') {
        const name = single.actions[0]!.name
        if (name === 'emma' || name === 'motion' || name === 'stats' || name === 'details')
          this.previous = name
      } else if (single.kind === 'clarify') {
        if (single.subject === 'effort') this.effort = true
        else if (
          single.subject === 'stats' ||
          single.subject === 'motion' ||
          single.subject === 'emma' ||
          single.subject === 'details'
        )
          this.previous = single.subject
      }
      return single
    }
    const parts = splitSteps(input, true)
    if (parts.length > 1 && parts.length <= 8) {
      const actions: Control[] = []
      for (const part of parts) {
        const result = control(part)
        if (
          result?.kind !== 'controls' ||
          !['motion', 'orb', 'stats', 'details', 'emma'].includes(result.actions[0]!.name)
        )
          break
        actions.push(...result.actions)
      }
      if (actions.length === parts.length) return controls(...actions)
    }
    const text = polite(input)
    const lookup = /^(?:search|find|खोजो) (?:my |the |your )?(\S+)(?: for)?$/iu.exec(
      text.replace(punctuation, ''),
    )
    if (lookup) {
      this.search = areaName(lookup[1]!)
      if (this.search) return ask('What should I search for in ' + this.search + '?')
    }
    const local = localRequest(text)
    if (local) return request(local)
    if (
      input.length < 160 &&
      /^[\p{L}\p{M} ,.!?।]+$/u.test(input) &&
      /^(?:make|keep|put|bring|give|let|switch|change|adjust|i want|i would like|give me|help me|mujhe|मुझे)\s/iu.test(
        text,
      ) &&
      /\b(?:orb|animation|stats|statistics|details|model picker|terminal display|token counts?|workspace files|workspace listing|source files|project files)\b/i.test(
        text,
      ) &&
      !/\b(?:not|never|don't|mat|nahi|password|key|secret|token is)\b/i.test(text)
    )
      return { kind: 'assist' }
    return request(input)
  }
}

// Split outside quoted names and code. The workspace planner still validates
// every step, including the combined step limit and read-only restriction.
export function splitSteps(text: string, includeAnd = false) {
  const parts: string[] = []
  let from = 0
  for (const match of text.matchAll(
    /"[^"]*"|“[^”]*”|`[^`]*`|'[^']*'|;[ \t]+|,?\s+(and then|then|aur phir|phir|फिर|और फिर|and|aur|और)\s+/giu,
  )) {
    if (!match[1] && !match[0].startsWith(';')) continue
    if (!includeAnd && /^(?:and|aur|और)$/iu.test(match[1] ?? '')) continue
    parts.push(text.slice(from, match.index).trim())
    from = match.index + match[0].length
  }
  parts.push(text.slice(from).trim())
  return parts
}

function areaName(token: string): SearchArea | undefined {
  const name = word(token.toLowerCase())
  if (name === 'files') return 'workspace'
  if (
    name === 'workspace' ||
    name === 'memory' ||
    name === 'code' ||
    name === 'docs' ||
    name === 'project'
  )
    return name
}

// Canonicalize the instruction only. All arguments come from the original
// string, never from case-folded or spelling-corrected tokens.
export function localRequest(text: string): string | undefined {
  const line = polite(text).replace(punctuation, '').trim()
  if (/\.\.$/.test(text)) return
  if (/^(?:अपना कोड|apna code) (?:dikhao|दिखाओ)$/iu.test(line)) return 'show project'
  if (/^(?:मेरी|meri|mere) (?:files|फ़ाइलें|फाइलें|documents) (?:dikhao|दिखाओ)$/iu.test(line))
    return 'show workspace'
  if (/^(?:मेरी|meri) (?:memory|यादें|मेमोरी) (?:dikhao|दिखाओ)$/iu.test(line)) return 'show memory'
  const match = /^(\S+)\s+(.+)$/u.exec(line)
  if (!match) return
  const first = match[1]!,
    tail = match[2]!
  const verb = word(first.toLowerCase())
  const area = areaName(first)
  if (verb === 'search' || verb === 'show') {
    const target = /^(?:(?:my|the|your|in|me|all)\s+)*(\S+)(?:\s+(?:for\s+)?(.+))?$/iu.exec(tail)
    const where = target && areaName(target[1]!)
    if (where && where !== 'workspace' && /^(?:your |my )?source code\b/i.test(tail)) return
    if (where && verb === 'show' && !target![2])
      return where === 'docs' ? 'show documentation' : 'show ' + where
    if (where && verb === 'search' && target![2]) return 'search ' + where + ' for ' + target![2]
  }
  if (area) {
    const query = /^(?:mein|me|में)\s+(.+?)\s+(\S+)(?:\s+(?:karo|करो))?$/iu.exec(tail)
    if (query && word(query[2]!.toLowerCase()) === 'search')
      return 'search ' + area + ' for ' + query[1]
    if (word(tail.toLowerCase()) === 'show')
      return area === 'docs' ? 'show documentation' : 'show ' + area
  }
  if (verb === 'read' && /^(?:the |my )?(?:files|workspace|project)$/i.test(tail))
    return 'show ' + tail.replace(/^(the|my) /i, '')
  if (verb === 'read' && /\.[a-z]+(?:["”']|$)/i.test(tail)) return 'read ' + tail
  const reverse = /^(.+\.[a-z]+["”']?)\s+(\S+)(?:\s+(?:karo|करो))?$/iu.exec(line)
  if (reverse && word(reverse[2]!.toLowerCase()) === 'read') return 'read ' + reverse[1]

  // Sensitive actions keep an explicit verb, object and direction. Never
  // manufacture a confirmation or drop a question mark on a mutation.
  if (/[?？]$/u.test(text)) return
  if (/^(?:chatgpt|openrouter)\s+(?:use karo|pe switch karo|पर जाओ)$/iu.test(line))
    return 'use ' + first
  if (/^(?:use|switch to|connect to|continue with)\s+(?:openrouter|chatgpt)$/iu.test(line))
    return line
  if (
    /^(?:save|resume|forget) (?:this|last|saved) chat$|^(?:save|discard) suggestion$|^(?:learn from this\s*:|remember |forget |(?:correct|edit|update|remove|delete) memory |(?:replace|change) (?:my )?(?:openrouter )?(?:api )?key$|sign out of chatgpt$|log out of chatgpt$)/iu.test(
      line,
    )
  )
    return text
  const edit =
    /^(?:memory|मेमोरी)\s+#?(\d+)\s+(?:(?:ko|को)\s+)?(.+?)\s+(?:kar do|कर दो|karo|करो)$/iu.exec(line)
  if (edit && !/^(?:delete|remove|forget|हटा)$/iu.test(edit[2]!))
    return 'correct memory ' + edit[1] + ' to ' + edit[2]
  const forget = /^(?:memory|मेमोरी)\s+#?(\d+)\s+(?:bhool jao|भूल जाओ|delete karo)$/iu.exec(line)
  if (forget) return 'forget memory ' + forget[1]
  if (/(?:^|\s)(?:mat|मत|नहीं|nahi|nahin|not|never|don['’]?t)(?=\s|$)/iu.test(line)) return
  const note = /^(.+?)\s+(?:yaad rakho|याद रखो)$/iu.exec(line)
  if (note) return 'remember that ' + note[1]
  if (/^(?:yaad rakho|याद रखो)\s/iu.test(line)) return text
  if (/^(?:chat|चैट) (?:save karo|सेव करो)$/iu.test(line)) return 'save this chat'
  if (/^(?:last chat kholo|पिछली चैट खोलो)$/iu.test(line)) return 'resume last chat'
}
