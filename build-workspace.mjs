import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const compiler = join(
  process.env.SystemRoot,
  'Microsoft.NET',
  'Framework64',
  'v4.0.30319',
  'csc.exe',
)
execFileSync(
  compiler,
  [
    '/nologo',
    '/codepage:65001',
    '/optimize+',
    '/reference:System.Web.Extensions.dll',
    '/out:' + join('dist', 'workspace-reader.exe'),
    join('src', 'workspace', 'WorkspaceReader.cs'),
    join('src', 'workspace', 'WorkspaceEdits.cs'),
  ],
  { stdio: 'inherit', windowsHide: true },
)
if (!existsSync('workspace')) mkdirSync('workspace')
