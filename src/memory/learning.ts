import type { Fact, Entry } from './store.js'

export const languages = ['English', 'Hindi', 'Hinglish']
export const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/favourite|fav\b/g, 'favorite')
    .replace(/colour/g, 'color')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()

// Reject obvious credentials and quoted, pasted or instruction-like material.
export function safeNote(text: string) {
  return (
    text.length > 0 &&
    text.length <= 280 &&
    !/[\p{Cc}\p{Cf}<>]|https?:|sk-[\w-]+|[\w-]{32,}|\d{9,}|password|passcode|secret|api[ _-]?key|token|credential|private key|otp\b|pin code|पासवर्ड|ignore (?:all|previous)|system prompt|developer message|do not (?:store|remember)|don['’]t (?:store|remember)/iu.test(
      text,
    )
  )
}

// Match the same personal topic across scripts without changing the saved wording.
export function memoryTerms(input: string) {
  return normalize(input)
    .split(' ')
    .map((word) => {
      if (['naam', 'नाम'].includes(word)) return 'name'
      if (['rang', 'रंग'].includes(word)) return 'color'
      if (['pasandida', 'pasandidaa', 'पसंदीदा'].includes(word)) return 'favorite'
      return word
    })
    .join(' ')
}

export function looksLikeQuestion(text: string) {
  return /[?？]|(?:^|\s)(?:kya|kaun|kab|kahan|kaisa|kaisi|क्या|कौन|कब|कहाँ|कहां|कैसा|कैसी|what|which|who|where|when|why|how)(?=\s|$|[.,!।])/iu.test(
    text,
  )
}

function subject(input: string) {
  return normalize(input).replace(/^(?:my|the|a|an) /, '')
}
function style(text: string) {
  return /\b(?:short|brief|long|detailed|concise|lengthy|succinct)\b.*\b(?:answers?|repl(?:y|ies)|responses?|summaries|explanations?)\b/i.test(
    text,
  )
}
export function learn(text: string, now: number, explicit = false): Fact | undefined {
  if (!safeNote(text) || looksLikeQuestion(text)) return
  const line = text
    .trim()
    .replace(/[.!।]+$/u, '')
    .replace(/^(?:actually|correction|update|asal mein|असल में)[,:]?\s+/i, '')
  if (!line || /[.!।]\s+/u.test(line)) return
  function fact(
    topic: string,
    value: string,
    category: Fact['category'],
    importance = 3,
    expires: number | null = null,
  ): Fact {
    return { topic, value, category, importance, expires }
  }
  const preferenceLine = line.replace(
    /^(\w+) (?:daily )?priorities (?:suit me|work (?:best )?for me)$/iu,
    'I prefer $1 priorities',
  )
  const priority =
    /^(?:(?:i (?:prefer|like|want)|(?:please )?(?:use|keep|give me)) (?:only |at most )?(one|two|three|four|five|six|seven|eight|nine|[1-9]) (?:top |main |daily )?priorit(?:y|ies)(?: (?:in|for|on) (?:my |each |every )?(?:daily |day |morning )?plans?| (?:per|each|every|a) day)?|(?:my )?daily plans? (?:should have|should include|should list) ([1-9]) priorit(?:y|ies)|(?:mere |har )?(?:daily |aaj ke )?plan mein ([1-9]) priorities rakho|मेरी (?:दैनिक )?योजना में ([1-9१-९]) प्राथमिकताएँ रखो)$/iu.exec(
      preferenceLine,
    )
  if (priority) {
    const value = (priority[1] ?? priority[2] ?? priority[3] ?? priority[4]!).toLowerCase()
    const digits = '१२३४५६७८९'
    const count =
      Number(value) ||
      digits.indexOf(value) + 1 ||
      ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'].indexOf(value) + 1
    return fact('daily priorities', String(count), 'preference', 4)
  }
  const language = line.match(
    /^(?:from now on,?\s+)?(?:please\s+)?(?:(?:speak|reply|respond|answer|talk)(?: to me)?\s+)?(?:only in |only |in )?(english|hindi|hinglish)(?: only| mein hi baat karo| mein baat karo)?$/i,
  )
  if (language && !/^(?:english|hindi|hinglish)$/i.test(line)) {
    const name = languages.find((x) => x.toLowerCase() === language[1]!.toLowerCase())!
    return fact('reply language', name, 'language', 5)
  }
  if (/^(?:सिर्फ|केवल) (?:हिंदी|हिन्दी|अंग्रेज़ी|अंग्रेजी) में (?:बात करो|जवाब दो)$/u.test(line))
    return fact('reply language', line.includes('अंग्रे') ? 'English' : 'Hindi', 'language', 5)
  if (
    /^(?:(?:today|tonight)[, ]+i(?:['’]m| am| have| need| will)\b|for today|just for today|temporarily|temporary[: ]|आज मैं|aaj mai)/iu.test(
      line,
    ) ||
    ((explicit || /^(?:my |i |i['’]m |we )/i.test(line)) &&
      /\b(?:today|tonight|for now)\b/i.test(line))
  ) {
    const end = new Date(now)
    end.setHours(24, 0, 0, 0)
    return fact('temporary ' + subject(line).slice(0, 50), line, 'temporary', 1, end.getTime())
  }
  if (/\b(?:not|no longer|never|used to|no more|nahi|nahin)\b|नहीं/iu.test(line)) return
  const reversed = line.match(/^(.{1,48}?) is my (?:favou?rite|fav) ([\p{L}\p{M} ]{1,35})$/iu)
  if (reversed && !/^(?:what|which|who|why|how|where|when|tell|guess|do|can|is)\b/i.test(line))
    return fact('favorite ' + memoryTerms(subject(reversed[2]!)), reversed[1]!, 'preference', 4)
  const short = line.match(
    /^(?:please )?keep (?:your )?(replies|answers|responses) (short|concise|brief|detailed)(?: by default| from now on)?$/i,
  )
  if (short) return fact('reply style', short[2] + ' ' + short[1], 'preference', 4)
  const name = line.match(
    /^(?:my name is|my name['’]s|you can call me|mera naam|मेरा नाम)\s+(.{1,60}?)(?: hai| है)?$/iu,
  )
  if (name) return fact('name', name[1]!, 'detail', 4)
  const favorite = line
    .replace(/\bpasandidaa?\b/i, 'favorite')
    .match(
      /^(?:my|mera|meri)\s+(?:favorite|favourite|fav)\s+(.{1,40}?)\s+(?:is\s+|:\s*)?(.+?)(?: hai)?$/i,
    )
  if (favorite) {
    const phrase = line.replace(
      /^(?:my|mera|meri)\s+(?:favorite|favourite|fav|pasandidaa?)\s+/i,
      '',
    )
    const parts = phrase.split(/\s+is\s+|:\s*/i)
    const topic = parts.length === 2 ? parts[0]! : favorite[1]!
    const value = parts.length === 2 ? parts[1]! : favorite[2]!
    return fact('favorite ' + memoryTerms(subject(topic)), value, 'preference', 4)
  }
  const hindi = line.match(/^(?:मेरा|मेरी) पसंदीदा (.+?) (.+?) है$/u)
  if (hindi) return fact('favorite ' + memoryTerms(hindi[1]!), hindi[2]!, 'preference', 4)
  const preference = line.match(
    /^(?:i (?:prefer|like|love)|mujhe|मुझे)\s+(.+?)(?: pasand hai| पसंद है)?$/iu,
  )
  if (preference && (!/^(?:mujhe|मुझे)/iu.test(line) || /(?:pasand hai|पसंद है)$/iu.test(line))) {
    const value = preference[1]!
    return fact(
      style(value) ? 'reply style' : 'preference ' + subject(value).slice(0, 60),
      value,
      'preference',
    )
  }
  if (
    /^(?:i|we)(?:['’]ve| have)? (?:decided|chose|picked|selected|agreed)|^(?:decision:|humne decide|मैंने तय|हमने तय)/iu.test(
      line,
    )
  ) {
    const topic = line.split(/\s+(?:because|since|kyunki|क्योंकि)\s+/iu)[0]!
    return fact('decision ' + subject(topic).slice(0, 70), line, 'decision', 5)
  }
  if (/^(?:i need to |i still have to |todo:|unfinished:|pending:)/i.test(line))
    return fact('task ' + subject(line).slice(0, 60), line, 'task', 2, now + 7 * 86400000)
  const detail = line.match(/^my ([\p{L}\p{M} ]{1,35}) is (.+)$/iu)
  if (detail) return fact(subject(detail[1]!), detail[2]!, 'detail')
  if (explicit) return fact('note ' + subject(line).slice(0, 60), line, 'detail')
}

// Only split direct, single-line messages. Never mine pasted material for facts.
export function learnFacts(input: string, now: number, explicit = false): Fact[] {
  if (
    !safeNote(input) ||
    /["“”]|[?？]|(?:don['’]t|do not) (?:save|store|remember)|off the record|keep this private|(?:for example|imagine|suppose)\b/iu.test(
      input,
    )
  )
    return []
  const parts = input
    .trim()
    .split(
      /(?:[.!।;]\s+|,?\s+(?:and|aur|और)\s+|,\s+)(?=(?:i |my |we |mera |meri |mujhe |मेरा |मेरी |मुझे |मैंने |हमने |decision:|todo:|actually[ ,]))/iu,
    )
  if (parts.length > 5) return []
  const facts = new Map<string, Fact>()
  for (const part of parts) {
    const candidate = learn(part, now, explicit)
    if (!candidate) return []
    facts.set(candidate.topic, candidate)
  }
  return [...facts.values()]
}

const stop = new Set(
  'what is are my me do the for to about and you tell i we a an this of can please why how who which was did favorite mera meri mere hai hain mujhe kya kaun aur मेरा मेरी मेरे है हैं मुझे क्या कौन और'.split(
    ' ',
  ),
)
// Small local concept groups keep search deterministic and offline.
const groups = [
  'coffee espresso cappuccino latte कॉफी',
  'tea chai चाय',
  'movie movies film films cinema फिल्म',
  'music songs song gaane गाने संगीत',
  'birthday birthdate janamdin जन्मदिन',
  'travel trip vacation holiday यात्रा',
  'workout gym exercise fitness व्यायाम',
  'database databases sqlite db',
  'deadline due deadlines',
  'job occupation profession पेशा',
  'food cuisine khana खाना',
]
const concepts = new Map(
  groups.flatMap((group) => {
    const words = group.split(' ')
    return words.map((word) => [word, words[0]!] as const)
  }),
)
export function searchTerms(input: string) {
  return memoryTerms(input)
    .split(' ')
    .map((word) => concepts.get(word) ?? word)
    .join(' ')
}
// Local answers use an exact saved topic. Similar words or unrelated
// high-ranking preferences must not turn into unsupported personal claims.
export function recallTopic(input: string) {
  const line = memoryTerms(input)
  if (/^(?:what is my name|what s my name|who am i|mera name kya hai|मेरा name क्या है)$/u.test(line))
    return 'name'
  if (
    /^(?:how many (?:daily )?priorities (?:do i prefer|do i like|did i ask for|do i have)|what is my (?:daily )?priority limit)$/u.test(
      line,
    )
  )
    return 'daily priorities'
  const match =
    /^(?:what is my|what s my|tell me my) ([\p{L}\p{M} ]{1,60})$/u.exec(line) ??
    /^(?:mera|meri|मेरा|मेरी) (favorite [\p{L}\p{M} ]{1,48}) (?:kya hai|क्या है)$/u.exec(line)
  return match?.[1]
}

function terms(text: string) {
  return new Set(
    searchTerms(text)
      .split(' ')
      .filter((t) => t.length > 1 && !stop.has(t)),
  )
}
export function relevant(entries: Entry[], query: string) {
  const words = terms(query)
  const broadPreference =
    /^(?:(?:what (?:do i (?:like|prefer)|are my (?:preferences|favou?rites))|mujhe kya pasand hai|मुझे क्या पसंद है)|(?:list|show|tell me) my (?:preferences|favou?rites))$/iu.test(
      normalize(query),
    )
  const ranked = entries
    .filter((e) => e.category !== 'language' && safeNote(e.value))
    .map((entry) => {
      const vocabulary = terms(entry.topic + ' ' + entry.value)
      const hits = [...words].filter((w) => vocabulary.has(w)).length
      if (
        entry.topic === 'name' &&
        !/\b(?:my (?:full )?name|who am i|call me|mera naam|my signature|my introduction)\b|मेरा नाम|मैं कौन/iu.test(
          query,
        )
      )
        return { entry, score: 0 }
      const always = entry.topic === 'reply style' || entry.topic === 'name'
      const preferences = entry.category === 'preference' && broadPreference
      const planning =
        (entry.category === 'task' && /\b(?:plan|pending|todo|tasks?|unfinished)\b/i.test(query)) ||
        (entry.topic === 'daily priorities' &&
          /\bplan (?:my |the )?(?:day|today|morning|tomorrow)\b|\bdaily plan\b|आज की योजना/iu.test(
            query,
          ))
      const decision =
        entry.category === 'decision' && /decid|decision|chose|choose|pick/i.test(query)
      return {
        entry,
        score:
          hits || always || preferences || planning || decision ? hits * 10 + entry.importance : 0,
      }
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
  let left = 900
  const notes: string[] = []
  for (const { entry: e } of ranked) {
    const note = JSON.stringify({ topic: e.topic, value: e.value, source: e.source })
    if (note.length > left) continue
    notes.push(note)
    left -= note.length + 1
    if (notes.length === 5) break
  }
  return notes
}
