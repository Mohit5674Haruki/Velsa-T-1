import { diff, lines, preserveEndings } from './diff.js'
import { createHash, randomUUID } from 'node:crypto'
import { WorkspaceError, type Workspace } from './tools.js'

type Change = {
  kind: 'create' | 'update' | 'append' | 'line' | 'replace'
  find?: string
  name: string
  text: string
  line?: number
}
export type EditRequest = Change | { kind: 'reject'; message: string }
export type Base = { version: string; bytes: Buffer }
export const isNew = (base: Base) => base.version.startsWith('new:')
export type Preview = {
  scope: Change | { kind: 'draft-line'; line: number; text: string }
  part: string
  base: Base
  edit: Readonly<{ name: string; version: string; bytes: string; digest: string; id: string }>
  display: string
}

const guidance =
  'Use one .txt or .md file in workspace. Try “create Note.md: Hello” or “change line 2 in Note.md to Tea”.'
const reject = (message = guidance): EditRequest => ({ kind: 'reject', message })
export const fileName = (s: string) =>
  s
    .trim()
    .replace(/^"([^"]+)"$/u, '$1')
    .replaceAll('\\', '/')
const unsafe =
  /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\u202A-\u202E\u2066-\u2069]|sk-[\w-]{12,}|\b(?:password|passcode|api[ _-]?key|access token|refresh token|private key|secret|authorization|client[ _-]?secret)\b|पासवर्ड/iu

// Parse just the user instruction. The body and previous model response are
// opaque data, even when they contain another command or an approval phrase.
export function editRequest(input: string, previous?: string): EditRequest | undefined {
  const line = input.replace(/^(?:(?:can|could|would) you |please |कृपया |zara )+/iu, '')
  const save =
    /^(?:save (?:it|this|that|(?:your |the )?(?:last )?(?:reply|answer|plan)) (?:as|to|in) (.+?)|(?:is(?:e|ko)|is plan ko|ye|इसे|इस प्लान को) (.+?) (?:mein|me|में) (?:save karo|save kar do|सेव करो|सहेजो))[.!?।]?$/iu.exec(
      line,
    )
  if (save) {
    if (!previous) return reject('Ask for a reply first, then say “save it as Note.md”.')
    return { kind: 'create', name: fileName(save[1] ?? save[2]!), text: previous }
  }
  const literal =
    /^(?:replace|change) "([^"\r\n]+)" (?:with|to) "([^"\r\n]+)" in (.+?)[.!?।]?$/iu.exec(line)
  if (literal)
    return { kind: 'replace', name: fileName(literal[3]!), find: literal[1]!, text: literal[2]! }
  const change =
    /^(?:change|replace|edit|update) line (\d+) (?:in|of) (.+?)(?: to | with |: ?)([\s\S]+)$/iu.exec(
      line,
    )
  if (change)
    return { kind: 'line', line: Number(change[1]), name: fileName(change[2]!), text: change[3]! }
  const direct =
    /^(create|write|update|rewrite|append to)(?: a)?(?: new)?(?: file)? (.+?): ?([\s\S]*)$/iu.exec(
      line,
    )
  if (direct && /\.\w+["”]?$/.test(direct[2]!)) {
    const verb = direct[1]!.toLowerCase()
    return {
      kind:
        verb === 'append to'
          ? 'append'
          : verb === 'update' || verb === 'rewrite'
            ? 'update'
            : 'create',
      name: fileName(direct[2]!),
      text: direct[3]!,
    }
  }
  const hindi = /^(.+?\.(?:txt|md)"?) (?:mein likho|banao|में लिखो|बनाओ): ?([\s\S]+)$/iu.exec(line)
  if (hindi) return { kind: 'create', name: fileName(hindi[1]!), text: hindi[2]! }
  if (/^(?:save it|yes,? save it|save once|haan save karo)[.!।]?$/iu.test(line))
    return reject('No pending file preview.')
  if (
    /^(?:create|update|rewrite|append to|change line|replace line|write|edit|save|delete|remove|rename|move)\s+.*\.(?:txt|md|csv|json|ts|js|cs|cmd)(?=$|\s|[".:?!])/i.test(
      line,
    )
  )
    return reject()
}

export function validateTarget(name: string) {
  if (
    name.length > 200 ||
    name.split('/').length > 7 ||
    !/\.(?:md|txt)$/i.test(name) ||
    /^(?:project|src|tests|workspace)\//i.test(name) ||
    name
      .split('/')
      .some(
        (part) =>
          !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.-]{0,95}$/u.test(part) || /\.\.| \.|[ .]$/.test(part),
      )
  )
    throw new WorkspaceError(guidance)
}
function validate(name: string, text: string) {
  validateTarget(name)
  if (!text.trim() || !text.isWellFormed() || unsafe.test(text) || text.startsWith('\uFEFF'))
    throw new WorkspaceError(
      'Use nonempty UTF-8 text without credentials or hidden control characters.',
    )
}

export function preview(base: Base, change: Change): Preview {
  const { name, text, kind } = change
  validate(name, text)
  const creating = isNew(base)
  if (creating && kind !== 'create')
    throw new WorkspaceError('Document not found. Use create for a new file.')
  if (!creating && kind === 'create')
    throw new WorkspaceError(
      'File already exists. Choose a new name or explicitly request an update.',
    )
  const raw = base.bytes.toString('utf8')
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  const before = raw.slice(bom.length)
  const eol = before.match(/\r\n|\r|\n/)?.[0] ?? '\n'
  let after = creating ? text : text.replace(/\r\n|\r|\n/g, eol)
  if (kind === 'line') {
    const rows = lines(before)
    const index = change.line! - 1
    if (!rows[index] || /[\r\n]/.test(text))
      throw new WorkspaceError('Choose one existing line and one replacement line.')
    rows[index] = text + (rows[index]!.match(/(?:\r\n|\r|\n)$/)?.[0] ?? '')
    after = rows.join('')
  }
  if (kind === 'append') {
    const ends = /[\r\n]$/.test(before)
    after =
      before + (before && !ends ? eol : '') + after + (ends && !after.endsWith(eol) ? eol : '')
  }
  if (kind === 'replace') {
    const needle = change.find
    if (!needle || !before.includes(needle))
      throw new WorkspaceError('No exact match. Check the spelling and case.')
    if (before.indexOf(needle) !== before.lastIndexOf(needle))
      throw new WorkspaceError('More than one match. Choose a line number or a longer phrase.')
    after = before.replace(needle, () => after)
  }
  if (kind === 'update') after = preserveEndings(before, text, eol)
  return buildPreview(base, name, change, before, after, bom)
}

function buildPreview(
  base: Base,
  name: string,
  scope: Preview['scope'],
  before: string,
  after: string,
  bom: string,
): Preview {
  const kind = scope.kind
  if (before === after) throw new WorkspaceError('No changes needed.')
  const bytes = Buffer.from(bom + after)
  if (bytes.length > 32768) throw new WorkspaceError('The proposed file exceeds 32 KiB.')
  const digest = createHash('sha256').update(bytes).digest('hex')
  const edit = Object.freeze({
    name,
    version: base.version,
    bytes: bytes.toString('base64'),
    digest,
    id: randomUUID().replaceAll('-', ''),
  })
  const part =
    kind === 'line' || kind === 'draft-line'
      ? 'line ' + scope.line
      : kind === 'append'
        ? 'the addition'
        : kind === 'replace'
          ? 'the replacement'
          : 'the draft'
  const label = (isNew(base) ? 'Create ' : 'Update ') + name
  const display = [
    label + ' · UTF-8' + (bom ? ' with BOM' : '') + ' · ' + bytes.length + ' bytes',
    diff(before, after),
    '',
    label + ' · ' + digest.slice(0, 12),
    '“Yes, save it” · “revise: …” changes ' + part + ' · Esc cancels',
  ].join('\n')
  return { edit, base, display, scope, part }
}

export function referencedEdit(input: string, name: string | undefined): EditRequest | undefined {
  const line =
    /^(?:change|replace|edit|update) line (\d+) (?:in|of) (?:it|this file|that file)(?: to | with |: ?)([\s\S]+)$/iu.exec(
      input,
    )
  const append = /^append to (?:it|that file|this file): ?([\s\S]+)$/iu.exec(input)
  if (!line && !append) return
  if (!name) return reject('Open one workspace note first or give its exact name.')
  return line
    ? { kind: 'line', name, line: Number(line[1]), text: line[2]! }
    : { kind: 'append', name, text: append![1]! }
}

export async function prepareEdit(workspace: Workspace, change: Change, signal: AbortSignal) {
  validate(change.name, change.text)
  const base = await workspace.snapshot(change.name, signal)
  signal.throwIfAborted()
  return preview(base, change)
}

export function revise(draft: Preview, text: string, line?: number) {
  if (line === undefined) {
    if (draft.scope.kind !== 'draft-line') return preview(draft.base, { ...draft.scope, text })
    line = draft.scope.line
  }
  validate(draft.edit.name, text)
  const proposed = Buffer.from(draft.edit.bytes, 'base64')
    .toString('utf8')
    .replace(/^\uFEFF/u, '')
  const rows = lines(proposed)
  const previous = rows[line - 1]
  if (!previous || /[\r\n]/.test(text))
    throw new WorkspaceError('Choose an existing line in the draft.')
  rows[line - 1] = text + (previous.match(/(?:\r\n|\r|\n)$/)?.[0] ?? '')
  const raw = draft.base.bytes.toString('utf8')
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  return buildPreview(
    draft.base,
    draft.edit.name,
    { kind: 'draft-line', line, text },
    raw.slice(bom.length),
    rows.join(''),
    bom,
  )
}

export function decision(input: string) {
  if (
    /^(?:yes,? save it|save it|save once|haan,? save karo|हाँ,? सेव करो)[.!।]?$/iu.test(input.trim())
  )
    return { kind: 'approve' } as const
  const row = /^(?:change|replace|edit|update) line (\d+) (?:to|with) (.+)$/iu.exec(input)
  if (row) return { kind: 'revise', line: Number(row[1]), text: row[2]! } as const
  const change = /^(?:revise|change (?:it|draft) to|बदलो)(?:: ?| )([\s\S]+)$/iu.exec(input)
  if (change) return { kind: 'revise', text: change[1]!, line: undefined } as const
  return { kind: 'cancel' } as const
}
