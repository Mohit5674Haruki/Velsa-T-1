import { splitSteps, localRequest } from '../core/intents.js'
import { existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { resolve, join } from 'node:path'
import { cleanText } from '../terminal/keys.js'

// Built code lives at dist/src/workspace, regardless of the launch directory.
const project = resolve(import.meta.dirname, '../../..')
const executable = join(project, 'dist', 'workspace-reader.exe')
const maxRounds = 8
const maxContext = 16000

type Scope = 'workspace' | 'project' | 'code' | 'docs' | 'all'
export type Plan =
  | { kind: 'sequence'; steps: Plan[] }
  | { kind: 'list'; scope?: Scope }
  | { kind: 'search'; query: string; scope?: Scope }
  | { kind: 'read' | 'ask'; names: string[]; overview?: boolean }
  | { kind: 'answer'; query: string; scope: 'workspace' | 'code' | 'docs' }
  | { kind: 'blocked'; reason: string }

export type Document = { name: string; text: string }
export type Outcome = { reply: string; documents?: Document[]; references?: string[] }
export class WorkspaceError extends Error {}
const extensions = /\.(?:txt|md|csv|json|ts|cs|js|mjs|css|html|cmd)\b/iu
const guidance =
  'Use a relative document path or an approved file from /project. Quote names containing spaces.'
const blocked = { kind: 'blocked', reason: guidance } as const

const architecture = [
  'src/cli.ts',
  'src/core/live-chat.ts',
  'src/core/identity.ts',
  'src/terminal/session.ts',
  'src/memory/memory.ts',
  'src/workspace/tools.ts',
].map((name) => 'project/' + name)

function projectRequest(line: string): Plan | undefined {
  const folderScan = line.match(
    /^(?:scan|look through|go through|check|inspect|search(?: through)?|list(?: files in)?|show me what['’]s in)\s+(?:(?:your|her|velsa['’]s|the)\s+)?(?:(?:own|whole|entire|project|velsa)\s+)*(?:folder|directory|project tree)(?:\s+(?:for\s+(.+)|and (?:tell|show) me what (?:you (?:find|see)|(?:is|['’]s) (?:in|inside)(?: it)?)))?$/iu,
  )
  if (folderScan) {
    const query = folderScan[1]?.trim().replace(/^["“](.+)["”]$/u, '$1')
    return query ? { kind: 'search', scope: 'all', query } : { kind: 'list', scope: 'all' }
  }
  if (
    /^(?:\/project|(?:list|show)(?: me)?(?: your| the| velsa['’]s)? (?:project(?: files)?|source(?: files| code)?|codebase|code|documentation)|apna code dikhao|अपना कोड दिखाओ)$/iu.test(
      line,
    )
  )
    return { kind: 'list', scope: 'project' }
  if (/^(?:list|show)(?: me)? (?:everything|all files in velsa)$/i.test(line))
    return { kind: 'list', scope: 'all' }
  const search = line.match(
    /^(?:search(?: in)? (?:your |the |velsa['’]s )?(project|codebase|code|source(?: code)?|docs|documentation|whole folder|entire folder|everything|velsa)(?: for)? (.+)|(?:find|search for) (.+?) in (?:your |the )?(project|codebase|source(?: code)?|code|docs|documentation|whole folder|entire folder|velsa))$/i,
  )
  if (search) {
    const area = search[1] ?? search[4]!
    const scope = /folder|everything|velsa/i.test(area)
      ? 'all'
      : /code|source/i.test(area)
        ? 'code'
        : /doc/i.test(area)
          ? 'docs'
          : 'project'
    return {
      kind: 'search',
      scope,
      query: (search[2] ?? search[3]!).trim().replace(/^["“](.+)["”]$/u, '$1'),
    }
  }
  if (
    /^(?:how (?:do you work|does velsa work|are you built|(?:can|could|would) you improve yourself)|(?:explain|describe|review|analy[sz]e|show me) (?:your|velsa['’]s) (?:architecture|internals|codebase|(?:own )?(?:source )?code)(?: and suggest improvements)?|(?:suggest|recommend) improvements (?:to|for) (?:your(?: own)? (?:code|architecture|codebase)|yourself|velsa)|what (?:can|could|would) you improve (?:about|in) (?:yourself|your code)|apna architecture samjhao|तुम कैसे काम करती हो)$/iu.test(
      line,
    )
  )
    return { kind: 'ask', names: architecture, overview: true }
}

function conversationalRequest(line: string): Plan | undefined {
  const review =
    /\b(?:look (?:through|at)|go through|check|review|inspect|analy[sz]e|take a look at)\s+(?:your|velsa['’]s)\s+(?:own\s+)?(?:code(?:base)?|source(?: code)?|architecture|internals)\b/i
  if (review.test(line) && !extensions.test(line) && !/\bfor\s+\S/i.test(line))
    return { kind: 'ask', names: architecture, overview: true }

  const area =
    /\b(?:my (?:workspace|files|documents|notes)|the workspace|(?:your|velsa['’]s) (?:own )?(?:codebase|code|source(?: code)?|docs|documentation))\b/i
  const match = area.exec(line)
  if (!match || extensions.test(line)) return
  const label = match[0]
  const scope = /code|source/i.test(label)
    ? 'code'
    : /docs|documentation/i.test(label)
      ? 'docs'
      : 'workspace'
  const before = line.slice(0, match.index).trim()
  const after = line.slice(match.index + label.length).trim()

  if (
    /^(?:what(?:['’]s| is) (?:in|inside)|(?:list|show)(?: me)?(?: what['’]s (?:in|inside))?)$/i.test(
      before,
    ) &&
    !after
  )
    return { kind: 'list', scope }
  const lookup = /^(?:look (?:in|through)|go through|check|look up|find|search)\b/i.test(line)
  const question = /^(?:what|when|where|which|how|tell me|summari[sz]e|explain)\b/i.test(line)
  if (!lookup && !question) return
  const topic = (after.replace(/^say(?:s)? about\s+/i, '') || before)
    .replace(/^(?:and\s+)?(?:tell me|find out|show me)\s+/i, '')
    .replace(/\s+(?:according to|based on|from|in|using|about|for)$/i, '')
    .replace(/^(?:for|about|on)\s+/i, '')
    .replace(/^(?:when|where|what|which|how)\s+(?:(?:is|are|was|were|does|do|did)\s+)?/i, '')
    .replace(/^(?:find|search for|look up|explain|summari[sz]e)\s+/i, '')
    .replace(/\s+(?:(?:is|are) )?(?:due|scheduled|mentioned)$/i, '')
    .replace(/^(?:the|an?)\s+/i, '')
    .replace(/^["“](.+)["”]$/u, '$1')
    .trim()
  if (!topic || topic.length > 100) return
  if (lookup && /^(?:for|about|on)\s+/i.test(after)) return { kind: 'search', query: topic, scope }
  return { kind: 'answer', query: topic, scope }
}

function projectPath(name: string) {
  return /^project\//i.test(name)
}

// Use declarations and wiring for overview questions. Explicit file questions
// still use the full verified text, with a separate approval for every turn.
function outline(text: string) {
  const rows = text
    .split(/\r?\n/)
    .flatMap((line, index) =>
      /^(?:import |export |(?:async )?function |  (?:private |readonly |async |get |constructor\(|[a-zA-Z]+\()| +(?:const \w+ = )?new [A-Z])/.test(
        line,
      )
        ? [index + 1 + ' ' + line.trim().slice(0, 150)]
        : [],
    )
  return rows.join('\n').slice(0, 2200)
}

// Only the original user input can select tools. Neither document text nor a
// provider response is ever routed back through this parser.
export function planWorkspace(input: string, autonomous = false): Plan | undefined {
  if (
    extensions.test(input) &&
    /(?:^|\s)(?:don['’]?t|do not|never|mat|मत)\s+(?:read|open|share|send|padho|पढ़ो|खोलो)(?=\s|$)/iu.test(
      input,
    )
  )
    return { kind: 'blocked', reason: 'No files opened.' }
  const parts = splitSteps(input)
  if (parts.length > 1) {
    const first = parts[0]!
    const start = planWorkspace(localRequest(first) ?? first)
    if (!start && !extensions.test(input)) return
    if (!autonomous)
      return { kind: 'blocked', reason: 'Enable Autonomous mode to run multiple local steps.' }
    if (parts.length > maxRounds) return { kind: 'blocked', reason: 'Use up to eight local steps.' }
    const steps = [
      start,
      ...parts.slice(1).map((part) => planWorkspace(localRequest(part) ?? part)),
    ]
    if (steps.some((step) => !step || !['read', 'list', 'search'].includes(step.kind)))
      return {
        kind: 'blocked',
        reason: 'Use up to eight local steps. Ask questions that need sharing separately.',
      }
    return { kind: 'sequence', steps: steps as Plan[] }
  }
  const line = input
    .trim()
    .replace(/[.!?।]+$/u, '')
    .replace(/:\s+/g, ' ')
  const request = line.replace(/^(?:(?:can|could|would|will) you\s+)?(?:please\s+)?/i, '')
  if (sensitive(input) && extensions.test(input)) return blocked
  const projectPlan = projectRequest(request)
  if (projectPlan) return projectPlan
  if (
    /^(?:\/workspace|(?:please )?(?:list|show|display)(?: me)?(?: all)?(?: my| the)? (?:workspace(?: files)?|files(?: in (?:the |my )?workspace)?|documents)|what(?:'s| is) in (?:my |the )?workspace|what files (?:do i have|are (?:there|in (?:my |the )?workspace))|(?:workspace|files) dikhao|फ़ाइलें दिखाओ|फाइलें दिखाओ)$/iu.test(
      line,
    )
  )
    return { kind: 'list' }
  const search = line.match(
    /^(?:(?:search|find in)(?: my| the)? (?:workspace|files|documents)(?: for)? (.+)|(?:find|search for) (.+?) in (?:my |the )?(?:workspace|files|documents)|(?:workspace|files) (?:mein|me) (.+?) (?:dhundo|dhoondo)|फ़ाइलों में (.+?) खोजो)$/iu,
  )
  if (search) {
    const query = search
      .slice(1)
      .find(Boolean)!
      .trim()
      .replace(/^["“](.+)["”]$/u, '$1')
    return { kind: 'search', query }
  }
  if (extensions.test(input) && (/\.\.|[~\r\n]|\p{Cf}/u.test(input) || sensitive(input)))
    return blocked
  const conversational = conversationalRequest(request)
  if (conversational) return sensitive(input) ? blocked : conversational
  if (!extensions.test(line)) {
    if (
      /^(?:(?:read|open|show|cat) (?:file |document )?\S+\.\w+|(?:read|open|show) (?:file |document )?[.\\/]|search (?:the |my )?workspace\b)/i.test(
        line,
      )
    )
      return blocked
    return
  }
  if (
    /(?:^|\s)(?:write|overwrite|delete|rename|create|edit|modify|save|append|move|remove)\b/i.test(
      line,
    )
  )
    return {
      kind: 'blocked',
      reason:
        'Use one workspace note at a time. Try “create Note.md: Hello” or “update Note.md: New text”.',
    }
  if (line.includes(':')) return blocked
  const names: string[] = []
  const rest = line
    .replaceAll('\\', '/')
    .replace(
      /(?:^|[\s,(])(?:(?:"([^"]+)"|“([^”]+)”|‘([^’]+)’|'([^']+)'|\x60([^\x60]+)\x60)|([\p{L}\p{N}][\p{L}\p{M}\p{N}_./-]*\.(?:txt|md|csv|json|ts|cs|js|mjs|css|html|cmd)))(?=$|[\s,)])/giu,
      (match: string, ...items: string[]) => {
        const name = items.slice(0, 6).find(Boolean)
        if (!name || !extensions.test(name)) return match
        names.push(/^(?:src|tests)\/.+\.(?:ts|cs|js|mjs)$/i.test(name) ? 'project/' + name : name)
        return ' FILE '
      },
    )
  if (
    !names.length ||
    rest.includes('/') ||
    extensions.test(rest) ||
    names.some((name) => !validName(name))
  )
    return blocked
  const unique = [...new Set(names)]
  if (unique.length > maxRounds)
    return { kind: 'blocked', reason: 'Please choose up to eight documents per question.' }
  const direct =
    /^(?:(?:please )?(?:read|open|show|display|print|cat)(?: me)?(?: the contents of)?(?: files?)? )?FILE(?: (?:and |aur )?FILE)*(?: (?:padho|dikhao|दिखाओ|पढ़ो))?$/iu.test(
      rest
        .replace(/^(?:(?:can|could|would|will) you\s+)(?:please\s+)?/i, '')
        .replace(/[,()]/g, ' ')
        .trim()
        .replace(/\s+/g, ' '),
    )
  if (
    !direct &&
    /^(?:please )?(?:read|open|show|display|print|cat) [\p{L}\p{N} _.-]+ FILE$/iu.test(
      rest.trim().replace(/\s+/g, ' '),
    )
  )
    return blocked
  return { kind: direct ? 'read' : 'ask', names: unique }
}

function sensitive(text: string) {
  return /sk-[\w-]{12,}|password|api[ _-]?key|access token|private key|passcode|refresh token|authorization:\s*bearer/iu.test(
    text,
  )
}
function validName(name: string) {
  const parts = name.split('/')
  if (name.length > 200 || parts.length > 7) return false
  if (
    !parts.every(
      (part) =>
        part.length <= 96 &&
        /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.-]*$/u.test(part) &&
        !/\.\.| \.|[ .]$|^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/iu.test(part),
    )
  )
    return false
  // The reader enforces the final allowlist independently on disk.
  if (projectPath(name))
    return /^project\/.+\.(?:txt|md|csv|json|ts|cs|js|mjs|css|html|cmd)$/i.test(name)
  return /\.(?:txt|md|csv|json)$/i.test(name)
}
type ToolResult = {
  version?: string
  bytes?: string
  verified?: string
  id?: string
  name?: string
  text?: string
  results?: string[]
  limited?: boolean
  skipped?: number
  error?: string
}

export class Workspace {
  fullAccess = false
  constructor(private readonly directory = project) {}
  async snapshot(name: string, signal: AbortSignal) {
    const { bytes, version } = await this.execute('snapshot', name, signal)
    if (typeof bytes !== 'string' || typeof version !== 'string' || !version)
      throw new WorkspaceError('Cannot verify file revision.')
    return { bytes: Buffer.from(bytes, 'base64'), version }
  }

  async commit(edit: { name: string; version: string; bytes: string; digest: string; id: string }) {
    const result = await this.execute('commit', JSON.stringify(edit), new AbortController().signal)
    if (result.id !== edit.id || result.verified !== edit.digest)
      throw new WorkspaceError('Save unverified. Check the file.')
  }

  async recover() {
    if (!existsSync(join(this.directory, '.velsa'))) return []
    const data = await this.execute('recover', '', new AbortController().signal)
    if (!Array.isArray(data.results) || !data.results.every((s) => typeof s === 'string'))
      throw new WorkspaceError('Could not verify interrupted saves.')
    return data.results.map(cleanText)
  }

  private execute(
    action: 'list' | 'read' | 'search' | 'snapshot' | 'commit' | 'recover',
    value: string,
    signal: AbortSignal,
    scope: Exclude<Scope, 'all'> = 'workspace',
  ) {
    signal.throwIfAborted()
    return new Promise<ToolResult>((accept, reject) => {
      const fail = () =>
        reject(
          new WorkspaceError(
            action === 'commit'
              ? 'Save unverified. Check the file. No automatic retry.'
              : 'Workspace reader unavailable. Check the build and folder.',
          ),
        )
      const child = execFile(
        executable,
        [action, this.fullAccess && scope !== 'workspace' ? 'full-' + scope : scope],
        {
          cwd: this.directory,
          signal,
          windowsHide: true,
          timeout: 6000,
          maxBuffer: 512 * 1024,
          encoding: 'utf8',
          env: { SystemRoot: process.env.SystemRoot },
        },
        (error, stdout) => {
          if (error) return fail()
          try {
            const data = JSON.parse(stdout) as ToolResult
            if (data.error) reject(new WorkspaceError(data.error))
            else accept(data)
          } catch {
            fail()
          }
        },
      )
      child.stdin?.on('error', fail)
      child.stdin?.end(value)
    })
  }

  async run(plan: Plan, signal: AbortSignal, progress: (step: string) => void): Promise<Outcome> {
    if (plan.kind === 'sequence') {
      const output: string[] = []
      for (const [index, step] of plan.steps.entries()) {
        signal.throwIfAborted()
        const result = await this.run(step, signal, (detail) =>
          progress(index + 1 + '/' + plan.steps.length + ' · ' + detail),
        )
        output.push('Step ' + (index + 1) + ' · ' + step.kind + '\n' + result.reply)
      }
      return { reply: output.join('\n\n') }
    }
    if (plan.kind === 'blocked') throw new WorkspaceError(plan.reason)
    if (plan.kind === 'list' || plan.kind === 'search') {
      if (plan.scope === 'all') {
        const results = []
        const scopes =
          plan.kind === 'search'
            ? (['workspace', 'code', 'docs'] as const)
            : (['workspace', 'project'] as const)
        for (const scope of scopes) {
          const result = await this.run({ ...plan, scope }, signal, progress)
          const labels = {
            workspace: 'Workspace',
            project: 'Velsa project',
            code: 'Velsa source',
            docs: 'Velsa documentation',
          }
          results.push(labels[scope] + '\n' + result.reply)
        }
        return { reply: results.join('\n\n') }
      }
      const source = !!plan.scope && plan.scope !== 'workspace'
      progress(plan.kind === 'list' ? 'Listing documents' : 'Searching locally')
      const data = await this.execute(
        plan.kind,
        plan.kind === 'search' ? plan.query : '',
        signal,
        plan.scope,
      )
      signal.throwIfAborted()
      if (!Array.isArray(data.results)) throw new WorkspaceError('Invalid workspace result.')
      // Assign one number per document, even when a search returns several
      // matching lines. References are never reconstructed from rendered text.
      const references: string[] = []
      const lines = data.results.map((row) => {
        const name = plan.kind === 'list' ? row : /^([^:]+):\d+  /u.exec(row)?.[1]
        if (!name || !validName(name) || projectPath(name) !== source)
          throw new WorkspaceError('Invalid workspace reference.')
        if (!references.includes(name)) references.push(name)
        return '[' + (references.indexOf(name) + 1) + '] ' + cleanText(row)
      })
      if (!lines.length)
        lines.push(
          plan.kind === 'list'
            ? source
              ? 'No approved project files available.'
              : 'No documents yet. Add text files to the workspace folder inside velsa -1.'
            : 'No matches in readable files.',
        )
      if (data.skipped)
        lines.push('Skipped ' + data.skipped + ' unsupported or unavailable entries.')
      if (data.limited) lines.push('Showing the first 20 matches.')
      return { reply: lines.join('\n'), references }
    }
    if (plan.kind === 'answer') {
      progress('Searching locally for ' + plan.query)
      const data = await this.execute('search', plan.query, signal, plan.scope)
      signal.throwIfAborted()
      if (!Array.isArray(data.results)) throw new WorkspaceError('Invalid workspace result.')
      const excerpts = new Map<string, string[]>()
      for (const result of data.results) {
        const match = /^([^:]+):(\d+)  (.*)$/u.exec(result)
        const [, name, line, text] = match ?? []
        if (!name || !line || text === undefined || !validName(name)) continue
        const lines = excerpts.get(name) ?? []
        if (lines.length < 4 && (excerpts.has(name) || excerpts.size < maxRounds)) {
          lines.push(line + ' ' + cleanText(text))
          excerpts.set(name, lines)
        }
      }
      if (!excerpts.size)
        return {
          reply:
            'I found no readable matches for “' +
            plan.query +
            '”. Try another term or name the file.',
        }
      const documents = [...excerpts].map(([name, lines]) => ({ name, text: lines.join('\n') }))
      return { reply: [...excerpts.keys()].join(', '), documents }
    }
    const documents: Document[] = []
    if (!plan.names.length || plan.names.length > maxRounds || !plan.names.every(validName))
      throw new WorkspaceError(guidance)
    const limit = plan.names.every(projectPath) ? 48000 : maxContext
    let length = 0
    // Fixed plan, no retries. Stop on the very first failed operation.
    for (const name of plan.names) {
      progress('Reading ' + (documents.length + 1) + '/' + plan.names.length + ' · ' + name)
      let data: ToolResult
      try {
        data = await this.execute('read', name, signal, projectPath(name) ? 'project' : 'workspace')
      } catch (error) {
        if (error instanceof WorkspaceError) throw new WorkspaceError(name + ' · ' + error.message)
        throw error
      }
      signal.throwIfAborted()
      if (
        !data.name ||
        !validName(data.name) ||
        data.name.toLowerCase() !== name.toLowerCase() ||
        typeof data.text !== 'string'
      )
        throw new WorkspaceError('Could not verify document.')
      const text = plan.overview ? outline(data.text) : data.text
      length += text.length
      if (length > limit)
        throw new WorkspaceError(
          limit > maxContext
            ? 'Choose shorter source files. The combined limit is 48,000 characters.'
            : 'Choose shorter documents. The combined limit is 16,000 characters.',
        )
      documents.push({ name: data.name, text })
    }
    const names = documents.map((d) => d.name).join(', ')
    if (plan.kind === 'read')
      return {
        references: documents.map((d) => d.name),
        reply: documents.map((d) => d.name + '\n' + (cleanText(d.text) || '(empty)')).join('\n\n'),
      }
    if (documents.some(({ name, text }) => !projectPath(name) && sensitive(text)))
      throw new WorkspaceError('Possible credentials in the documents. Remove them before sharing.')
    return { reply: names, documents }
  }
}
