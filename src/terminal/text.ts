import width from 'string-width'
import type { Key } from './keys.js'

export { width }
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
export const split = (s: string) => Array.from(segmenter.segment(s), (part) => part.segment)

export function fit(text: string, cells: number) {
  if (width(text) <= cells) return text
  if (cells < 1) return ''
  cells--
  let out = ''
  for (const c of split(text)) {
    cells -= width(c)
    if (cells < 1) break
    out += c
  }
  return out + '…'
}

export function wrap(text: string, cells: number) {
  const rows: string[] = []
  for (const line of text.split('\n')) {
    let row = '',
      length = 0
    for (const word of line.split(/(?<=\s)/u)) {
      const wordWidth = width(word)
      if (length + wordWidth > cells && row) {
        rows.push(row.trimEnd())
        row = ''
        length = 0
      }
      if (wordWidth <= cells) {
        row += word
        length += wordWidth
        continue
      }
      for (const c of split(word)) {
        const w = width(c)
        if (length + w > cells) {
          rows.push(row)
          row = ''
          length = 0
        }
        row += c
        length += w
      }
    }
    rows.push(row.trimEnd())
  }
  return rows
}

export const maxInput = 8192
type Position = { row: number; col: number }

export class Editor {
  private chars: string[] = []
  private cursor = 0
  private desiredColumn: number | undefined
  get value() {
    return this.chars.join('')
  }

  set(text: string) {
    this.chars = split(text)
    this.cursor = this.chars.length
    this.desiredColumn = undefined
  }
  private replace(start: number, end: number, insert: string) {
    const prefix = this.chars.slice(0, start).join('') + insert
    // A newly typed vowel or joiner can change a neighbouring cluster.
    this.chars = split(prefix + this.chars.slice(end).join(''))
    this.cursor = split(prefix).length
  }
  layout(cells: number) {
    const lines = ['']
    const positions: Position[] = []
    let col = 0
    for (const c of this.chars) {
      const w = width(c)
      if (col + w > cells) {
        lines.push('')
        col = 0
      }
      positions.push({ row: lines.length - 1, col })
      if (c === '\n') {
        lines.push('')
        col = 0
      } else {
        lines[lines.length - 1] += c
        col += w
      }
    }
    if (col === cells) {
      lines.push('')
      col = 0
    }
    positions.push({ row: lines.length - 1, col })
    return { lines, positions, caret: positions[this.cursor]! }
  }

  edit(key: Key, cells: number) {
    if (key === 'up' || key === 'down') {
      const { caret, positions } = this.layout(cells)
      this.desiredColumn ??= caret.col
      const row = caret.row + (key === 'up' ? -1 : 1)
      const at = positions.findLastIndex((p) => p.row === row && p.col <= this.desiredColumn!)
      if (at >= 0) this.cursor = at
      return
    }
    this.desiredColumn = undefined
    const pos = this.cursor
    if (typeof key === 'object' || key === 'newline') {
      const text = key === 'newline' ? '\n' : key.text
      if (this.value.length + text.length > maxInput)
        return 'Message too long · 8,192 character limit'
      this.replace(pos, pos, text)
    } else if (key === 'left') this.cursor = Math.max(0, pos - 1)
    else if (key === 'right') this.cursor = Math.min(this.chars.length, pos + 1)
    else if (key === 'backspace' && pos > 0) this.replace(pos - 1, pos, '')
    else if (key === 'delete') this.replace(pos, pos + 1, '')
    else if (key === 'home') this.cursor = pos === 0 ? 0 : this.chars.lastIndexOf('\n', pos - 1) + 1
    else if (key === 'end') {
      const end = this.chars.indexOf('\n', pos)
      this.cursor = end < 0 ? this.chars.length : end
    } else if (key === 'eraseLine') this.set('')
    else if (key === 'wordBack') {
      let start = pos
      while (start > 0 && /\s/.test(this.chars[start - 1]!)) start--
      while (start > 0 && !/\s/.test(this.chars[start - 1]!)) start--
      this.replace(start, pos, '')
    }
  }
}
