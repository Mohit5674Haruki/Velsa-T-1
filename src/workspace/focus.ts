import { dailyPlanSource } from './daily-plan.js'

// Only validated file names live here. Never keep file contents, model replies
// or authorization in conversational state.
type Selection = { kind: 'read' | 'ask'; names: string[]; question: string }
type Clarify = { kind: 'clarify'; question: string }
type Pick = { kind: 'read' | 'ask'; question: string }
const ordinal = new Map<string, number>()
;[
  'first pehla pehli पहला पहली पहले',
  'second doosra dusra doosri dusri दूसरा दूसरी दूसरे',
  'third teesra tisra teesri तीसरा तीसरी',
  'fourth chautha चौथा चौथी',
  'fifth paanchva पांचवां',
  'sixth',
  'seventh',
  'eighth',
].forEach((words, i) => {
  for (const word of words.split(' ')) ordinal.set(word, i + 1)
})

function position(value: string, count: number) {
  const token = value
    .replace(/^(?:the |file |number |result |#)+/iu, '')
    .replace(/ (?:one|file|result|wala|wali|वाला|वाली)$/iu, '')
    .replace(/[०-९]/gu, (d) => String(d.charCodeAt(0) - 0x966))
  if (/^(?:last|aakhri|akhri|आखिरी)$/u.test(token)) return count
  if (/^\d{1,3}(?:st|nd|rd|th)?$/.test(token)) return parseInt(token, 10)
  return ordinal.get(token)
}

const reading = /^(?:read|open|show|display|padho|kholo|पढ़ो|खोलो)$/iu
const one = /^(?:it|this|that|this file|that file|the file|that one|ise|isko|इसे|इसको)$/iu
const many =
  /^(?:both|both files|them|those|these|all of them|these files|dono|inko|दोनों|इन्हें|इन दोनों)$/iu
const pair = /^(?:both|both files|dono|दोनों|इन दोनों)$/iu
const question =
  /^(?:what|who|where|which|when|how|why|can you tell me)\b.+\b(?:in|from|about|according to) (it|that file|these files|them|both)$/i

function parseReference(input: string, pick?: Pick) {
  const line = input
    .trim()
    .toLowerCase()
    .replace(/[.!?।]+$/u, '')
    .replace(/^(?:(?:could|can|would) you |please |zara |कृपया )+/u, '')
  const direct =
    /^(read|open|show|display|summari[sz]e|explain|compare|review|analyse|analyze|translate|describe) (?:me )?(.+?)(?: (?:in|into) (?:hindi|english|hinglish|brief|detail|bullet points|\d+ (?:lines?|points?)))?$/u.exec(
      line,
    )
  const reverse =
    /^(.+?) (?:ko |की )?(padho|kholo|samjhao|summari[sz]e karo|compare karo|पढ़ो|खोलो|समझाओ|तुलना करो|सार बताओ)$/u.exec(
      line,
    )
  const verb = direct?.[1] ?? reverse?.[2]
  const target = direct?.[2] ?? reverse?.[1] ?? question.exec(line)?.[1] ?? dailyPlanSource(line)
  if (target && target.length < 90)
    return {
      kind: verb && reading.test(verb) ? ('read' as const) : ('ask' as const),
      target,
      question: input,
    }
  if (pick) return { ...pick, target: line }
  if (position(line, 1) !== undefined && !/^\d+$/.test(line))
    return { kind: 'read' as const, target: line, question: input }
}

export class FileFocus {
  private choices: string[] = []
  private current: string[] = []
  private pick?: Pick
  clear() {
    this.choices = []
    this.current = []
    this.pick = undefined
  }
  remember(names: string[], fromSelection = false) {
    if (!fromSelection) this.choices = names
    this.current = names
    this.pick = undefined
  }
  get single() {
    return this.current.length === 1 ? this.current[0] : undefined
  }
  resolve(input: string): Selection | Clarify | undefined {
    if (!this.choices.length || /[\r\n]/.test(input)) return
    const parsed = parseReference(input, this.pick)
    if (!parsed) return
    const { target, kind, question } = parsed
    const clarify = (message: string): Clarify => {
      this.pick = { kind, question }
      const sample = this.choices.slice(0, 6).map((name, i) => i + 1 + '. ' + name)
      return {
        kind: 'clarify',
        question: [
          message,
          ...sample,
          this.choices.length > 6 ? 'Use the original list for more numbers.' : '',
        ]
          .filter(Boolean)
          .join('\n'),
      }
    }
    let names: string[]
    if (one.test(target)) {
      if (!this.single) return clarify('Which file? Reply with its number.')
      names = [this.single]
    } else if (many.test(target)) {
      names = this.current.length > 1 ? this.current : this.choices
      if (pair.test(target) && names.length !== 2)
        return clarify('Which two files? Reply with two numbers.')
    } else {
      const indexes = target
        .split(/\s*(?:,|\s+(?:and|aur|और)\s+)\s*/u)
        .map((t) => position(t, this.choices.length))
      if (indexes.some((i) => i === undefined)) return
      const result = new Set<string>()
      for (const index of indexes) {
        const name = this.choices[index! - 1]
        if (!name) return clarify('Which file number from this list?')
        result.add(name)
      }
      names = [...result]
    }
    if (names.length > 8) return clarify('Choose up to eight files by number.')
    if (/^(?:please )?compare\b|तुलना|compare karo/iu.test(question) && names.length < 2)
      return clarify('Which files should I compare? Reply with two numbers.')
    this.pick = undefined
    return { kind, names, question }
  }
}
