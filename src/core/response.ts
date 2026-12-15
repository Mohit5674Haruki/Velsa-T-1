import { cleanText } from '../terminal/keys.js'
import { speakSentence } from './speech.js'

// Only unwrap balanced emphasis in prose. Code, tables, indentation, formulas
// and literal identifiers stay intact. The original is never reconstructed.
function prose(line: string) {
  if (/^(?: {4}|\t)|[|`$\\]|(?:=>|[=<>]|\d\s*[*+/-]\s*\d)|^ {0,3}(?:[-*+] |\d+\. )/.test(line))
    return line
  return line
    .replace(/^#{1,6} +(?=\S)/u, '')
    .replace(/(^|[\s(])(\*\*|__|\*|_)([^\s*_](?:[^*_\n]*?[^\s*_])?)\2(?=$|[\s,.:;!?।)])/gu, '$1$3')
}

export function literalReply(user: string) {
  return /\b(?:verbatim|exactly|literal|markdown|as written|unchanged)\b/i.test(user)
}

type Fence = { symbol: string; size: number }
export class ResponseStream {
  original = ''
  private complete = ''
  private preview = ''
  private line = ''
  private fence?: Fence
  private spoken = 0
  private scanned = 0
  private sentences: string[] = []
  private ended = false
  constructor(
    private readonly onSentence?: (text: string) => void,
    private readonly literal = false,
  ) {}

  get display() {
    // Preview only the unfinished line. Committed lines never need reformatting.
    return this.complete + this.preview
  }
  get speech() {
    return this.sentences.join(' ')
  }
  private emit(value: string) {
    if (!value) return
    this.sentences.push(value)
    this.onSentence?.(value)
  }

  private processLine(end: boolean) {
    const line = this.line
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (this.fence || marker) {
      if (!end) return
      if (!this.fence) {
        this.fence = { symbol: marker![1]![0]!, size: marker![1]!.length }
        this.emit(
          /[\u0900-\u097f]/.test(this.sentences.at(-1) ?? '')
            ? 'कोड स्क्रीन पर है।'
            : 'Code shown on screen.',
        )
      } else if (
        marker &&
        !marker[2]!.trim() &&
        marker[1]![0] === this.fence.symbol &&
        marker[1]!.length >= this.fence.size
      )
        this.fence = undefined
      this.complete += cleanText(line)
      return
    }
    // Advance once past each accepted boundary. Wait for whitespace so a
    // split decimal, URL or abbreviation cannot become a partial sentence.
    const boundary = /[.!?।…]+[*_”"')]*(?=\s)/gu
    boundary.lastIndex = this.scanned
    for (let match = boundary.exec(line); match; match = boundary.exec(line)) {
      this.scanned = boundary.lastIndex
      const part = line.slice(this.spoken, boundary.lastIndex)
      if (/\b(?:Dr|Mrs?|Prof|vs|e\.g|i\.e|[A-Z])\.$/u.test(part)) continue
      if ((part.match(/`/g)?.length ?? 0) % 2) continue
      this.emit(speakSentence(cleanText(part)))
      this.spoken = boundary.lastIndex
    }
    // A whitespace-delimited prefix cannot acquire another boundary later.
    let tail = line.length
    while (tail > this.scanned && !/\s/u.test(line[tail - 1]!)) tail--
    this.scanned = tail
    if (end) {
      this.emit(speakSentence(cleanText(line.slice(this.spoken))))
      this.complete += cleanText(this.literal ? line : prose(line))
    }
  }
  push(delta: string) {
    if (this.ended) throw new Error('Response already finished')
    this.original += delta
    // Keep a trailing carriage return until we know whether it starts CRLF.
    const joined = this.line + delta
    if (!/[\r\n]/.test(delta) && !this.line.endsWith('\r')) {
      this.line = joined
      this.preview += cleanText(delta)
      if (/\s/u.test(delta)) this.processLine(false)
      return
    }
    const parts = joined.split(/\r\n|\n|\r(?!\n|$)/)
    const tail = parts.pop()!
    for (const part of parts) {
      this.line = part
      this.processLine(true)
      this.complete += '\n'
      this.spoken = 0
      this.scanned = 0
    }
    this.line = tail
    this.preview = cleanText(tail)
    if (/\s/u.test(delta)) this.processLine(false)
  }
  finish() {
    if (!this.ended) {
      this.ended = true
      this.processLine(true)
      this.line = ''
      this.preview = ''
    }
    return { original: this.original, display: this.display, speech: this.speech }
  }
}
export function processResponse(text: string, literal = false) {
  const stream = new ResponseStream(undefined, literal)
  stream.push(text)
  return stream.finish()
}
