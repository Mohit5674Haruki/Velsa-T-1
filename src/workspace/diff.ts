import { WorkspaceError } from './tools.js'

export const lines = (text: string) => text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? []
const limit = 512
type Step = { kind: 'add' | 'remove'; old: number; next: number }

// Myers shortest edit script. Each layer records the furthest old-line
// index on each diagonal. Bound the trace by edit count, not document size.
function changes(a: string[], b: string[]): Step[] {
  const trace: Int32Array[] = []
  const middle = limit + 1
  const far = new Int32Array(2 * limit + 3)
  for (let d = 0; d <= limit; d++) {
    trace.push(far.slice())
    for (let k = -d; k <= d; k += 2) {
      const i = middle + k
      const add = k === -d || (k !== d && far[i - 1]! < far[i + 1]!)
      let x = add ? far[i + 1]! : far[i - 1]! + 1
      let y = x - k
      while (x < a.length && y < b.length && a[x] === b[y]) {
        x++
        y++
      }
      far[i] = x
      if (x !== a.length || y !== b.length) continue
      const result: Step[] = []
      for (let layer = d; layer > 0; layer--) {
        const prev = trace[layer]!
        const diag = x - y
        const j = middle + diag
        const insert = diag === -layer || (diag !== layer && prev[j - 1]! < prev[j + 1]!)
        const prior = insert ? diag + 1 : diag - 1
        x = prev[middle + prior]!
        y = x - prior
        result.push({ kind: insert ? 'add' : 'remove', old: x, next: y })
      }
      return result.reverse()
    }
  }
  throw new WorkspaceError('More than 512 changed lines. Request a smaller edit to review.')
}

const ending = (s: string) => s.match(/(?:\r\n|\r|\n)$/)?.[0] ?? ''
const body = (s: string) => s.slice(0, s.length - ending(s).length)

// Match content before choosing line endings. Preserve endings on unchanged
// rows and pair replacements with their original rows within each hunk.
export function preserveEndings(before: string, text: string, fallback: string) {
  const old = lines(before),
    next = lines(text)
  const edits = changes(old.map(body), next.map(body))
  let a = 0,
    b = 0
  const output: string[] = []
  const row = (original?: string) => {
    const s = next[b]!
    const final = b === next.length - 1
    const term =
      final && !ending(s) && !ending(before) ? '' : (original && ending(original)) || fallback
    output.push(body(s) + term)
    b++
  }
  for (let i = 0; i < edits.length;) {
    const first = edits[i]!
    while (a < first.old && b < first.next) row(old[a++])
    const start = a
    let end = b
    while (i < edits.length && edits[i]!.old === a && edits[i]!.next === end) {
      if (edits[i++]!.kind === 'remove') a++
      else end++
    }
    let original = start
    while (b < end) row(original < a ? old[original++] : undefined)
  }
  while (b < next.length) row(old[a++])
  return output.join('')
}

function quoted(s: string) {
  return JSON.stringify(s).replace(
    /[\p{Cf}\u2028\u2029]/gu,
    (ch) => '\\u{' + ch.codePointAt(0)!.toString(16) + '}',
  )
}

export function diff(before: string, after: string) {
  const old = lines(before),
    next = lines(after)
  const output: string[] = []
  let a = 0
  for (const step of changes(old, next)) {
    if (output.length && step.old > a) output.push('  … ' + (step.old - a) + ' unchanged lines …')
    a = step.old
    if (step.kind === 'remove') output.push('− ' + (a + 1) + '  ' + quoted(old[a++]!))
    else output.push('+ ' + (step.next + 1) + '  ' + quoted(next[step.next]!))
  }
  return output.join('\n')
}
