import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MemoryStore } from '../memory/store.js'
import { PersonalMemory } from '../memory/memory.js'
import { Workspace } from '../workspace/tools.js'
import { prepareEdit } from '../workspace/edits.js'

const root = resolve(import.meta.dirname, '../../..')
export const version: string = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version

// Never use the user's database, provider credentials or workspace documents
// for diagnostics. Exercise the same helper against an isolated test root.
function directory(name: string) {
  const path = join(root, name)
  const stat = lstatSync(path)
  return (
    stat.isDirectory() &&
    !stat.isSymbolicLink() &&
    realpathSync(path).toLowerCase() === path.toLowerCase()
  )
}

export async function diagnose() {
  console.log('Velsa ' + version + ' · offline installation check')
  let ok = true
  const report = (success: boolean, title: string, hint: string) => {
    console.log((success ? 'OK    ' : 'CHECK ') + title + (success ? '' : ' · ' + hint))
    if (!success) ok = false
  }
  report(
    process.platform === 'win32' && Number(process.versions.node.split('.')[0]) >= 26,
    'Windows · Node ' + process.versions.node,
    'Use Node 26 or newer on Windows.',
  )
  try {
    const memory = new PersonalMemory(new MemoryStore(new DatabaseSync(':memory:'), false))
    try {
      memory.prepare('Remember that I prefer two priorities in my daily plans')
      report(memory.dailyPriorities === 2, 'Temporary memory', 'Check SQLite support.')
    } finally {
      memory.close()
    }
  } catch {
    report(false, 'Temporary memory', 'Check SQLite support.')
  }
  let folder = false
  try {
    folder = directory('workspace')
  } catch {
    /* Missing workspace. */
  }
  report(folder, 'Workspace folder', 'Use a regular workspace folder beside velsa.cmd.')
  let dir: string | undefined
  try {
    if (!directory('dist')) throw new Error()
    dir = mkdtempSync(join(root, 'dist', 'check-'))
    mkdirSync(join(dir, 'workspace'))
    const workspace = new Workspace(dir)
    const signal = new AbortController().signal
    for (const kind of ['create', 'update'] as const) {
      const text = kind === 'create' ? 'पहला' : 'Second'
      const draft = await prepareEdit(workspace, { kind, text, name: 'Probe.md' }, signal)
      await workspace.commit(draft.edit)
      if (readFileSync(join(dir, 'workspace', 'Probe.md'), 'utf8') !== text) throw new Error()
    }
    report(true, 'Disposable note · create, update and read back', '')
  } catch {
    report(
      false,
      'Workspace helper',
      'Rebuild and check permissions and transactional file support on this drive.',
    )
  } finally {
    if (dir)
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
      } catch {
        report(false, 'Diagnostic cleanup', 'Close other programs using dist/check-* and retry.')
      }
  }
  console.log('No account, personal memory or document contents tested.')
  return ok
}
