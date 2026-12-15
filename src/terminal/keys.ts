export type Key =
  | 'enter'
  | 'newline'
  | 'tab'
  | 'escape'
  | 'interrupt'
  | 'eof'
  | 'toggleEmma'
  | 'home'
  | 'end'
  | 'backspace'
  | 'delete'
  | 'wordBack'
  | 'eraseLine'
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'wheelUp'
  | 'wheelDown'
  | 'pageUp'
  | 'pageDown'
  | { text: string }

const keys = new Map<string, Key>([
  ['\r', 'enter'],
  ['\n', 'newline'],
  ['\x1b\r', 'newline'],
  ['\x1b\n', 'newline'],
  ['\x1b[13;2u', 'newline'],
  ['\x1b[27;2;13~', 'newline'],
  ['\x1b[13;3u', 'newline'],
  ['\x1b[Q', 'toggleEmma'],
  ['\x1b[12~', 'toggleEmma'],
  ['\x1b[A', 'up'],
  ['\x1b[B', 'down'],
  ['\x1b[C', 'right'],
  ['\x1b[D', 'left'],
  ['\x1b[H', 'home'],
  ['\x1b[F', 'end'],
  ['\x1b[1~', 'home'],
  ['\x1b[4~', 'end'],
  ['\x01', 'home'],
  ['\x05', 'end'],
  ['\x1b[3~', 'delete'],
  ['\x08', 'backspace'],
  ['\x7f', 'backspace'],
  ['\x17', 'wordBack'],
  ['\x15', 'eraseLine'],
  ['\x1b[5~', 'pageUp'],
  ['\x1b[6~', 'pageDown'],
  ['\x03', 'interrupt'],
  ['\x04', 'eof'],
  ['\t', 'tab'],
  ['\x1b', 'escape'],
])
const startPaste = '\x1b[200~'
const endPaste = '\x1b[201~'
const maxPaste = 65536

export function cleanText(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .replaceAll('\t', '  ')
    .replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, '')
}

// TTY reads may split a key or paste marker, or carry several keys together.
export class Keys {
  private pending = ''
  private paste: string | undefined
  get waiting() {
    return !!this.pending && this.paste === undefined
  }
  finishEscape(): Key[] {
    const lone = this.pending === '\x1b'
    this.pending = ''
    return lone ? ['escape'] : []
  }
  read(chunk: string): Key[] {
    const events: Key[] = []
    let data = this.pending + chunk
    this.pending = ''
    // Some consoles deliver a multiline paste in a single unmarked read.
    if (
      this.paste === undefined &&
      !data.includes('\x1b') &&
      /[^\r\n][\r\n]+[^\r\n]/.test(data) &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(data)
    ) {
      return [{ text: cleanText(data) }]
    }
    while (data) {
      if (this.paste !== undefined) {
        const end = data.indexOf(endPaste)
        if (end < 0) {
          const split = data.lastIndexOf('\x1b')
          if (split >= 0 && endPaste.startsWith(data.slice(split))) {
            this.pending = data.slice(split)
            data = data.slice(0, split)
          }
          this.paste = (this.paste + data).slice(0, maxPaste)
          break
        }
        events.push({ text: cleanText((this.paste + data.slice(0, end)).slice(0, maxPaste)) })
        this.paste = undefined
        data = data.slice(end + endPaste.length)
        continue
      }
      const plain = data.match(/^[^\x00-\x1f\x7f-\x9f]+/u)?.[0]
      if (plain) {
        events.push({ text: plain })
        data = data.slice(plain.length)
        continue
      }
      let key = data[0]!
      if (key === '\x1b') {
        const seq = data.match(/^\x1b(?:\[[0-9;:?<>]*[ -/]*[@-~]|O[A-Z]|[^\[O])/u)?.[0]
        if (!seq) {
          if (data.length <= 64) this.pending = data
          break
        }
        key = seq
      }
      data = data.slice(key.length)
      if (key.endsWith('\r') && data.startsWith('\n')) data = data.slice(1)
      if (key === startPaste) {
        this.paste = ''
        continue
      }
      const wheel = key.match(/^\x1b\[<(64|65);\d+;\d+M$/)
      if (wheel) {
        events.push(wheel[1] === '64' ? 'wheelUp' : 'wheelDown')
        continue
      }
      const event = keys.get(key.replace(/^\x1bO/, '\x1b['))
      if (event) events.push(event)
    }
    return events
  }
}
