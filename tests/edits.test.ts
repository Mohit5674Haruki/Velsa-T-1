import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stripVTControlCharacters } from 'node:util'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { Workspace } from '../src/workspace/tools.js'
import { type Preview, decision, editRequest, prepareEdit, revise } from '../src/workspace/edits.js'
import { LiveChat } from '../src/core/live-chat.js'
import { OpenRouter } from '../src/providers/openrouter.js'
import { Session } from '../src/terminal/session.js'
import { layout } from '../src/terminal/layout.js'

function fixture() {
  const dir = mkdtempSync(resolve('dist', 'm6-'))
  const root = join(dir, 'workspace')
  const meta = join(dir, '.velsa')
  mkdirSync(root)
  const workspace = new Workspace(dir)
  const file = join(root, 'Note.md')
  const preview = async (input: string) => {
    const change = editRequest(input)
    assert.ok(change && change.kind !== 'reject', input)
    return prepareEdit(workspace, change, new AbortController().signal)
  }
  return {
    dir,
    root,
    meta,
    file,
    workspace,
    preview,
    close: () => rmSync(dir, { recursive: true, force: true }),
  }
}

await test('preview is local and exact, revision replaces old bytes, duplicate receipt cannot replay', async () => {
  const f = fixture()
  try {
    const original = await f.preview('Create Note.md: Draft')
    const draft = revise(original, 'सोमवार\nCall Ana')
    assert.notEqual(draft.edit.id, original.edit.id)
    assert.notEqual(draft.edit.digest, original.edit.digest)
    assert.match(draft.display, /\+ 1  "सोमवार\\n"/)
    assert.equal(existsSync(f.file), false)
    assert.equal(existsSync(f.meta), false)
    await assert.rejects(f.preview('create Large.md: ' + 'Row\n'.repeat(513)), /smaller edit/)
    await f.workspace.commit(draft.edit)
    assert.equal(readFileSync(f.file, 'utf8'), 'सोमवार\nCall Ana')
    assert.doesNotMatch(readFileSync(join(f.meta, draft.edit.id + '.verified'), 'utf8'), /Call Ana/)
    await assert.rejects(f.workspace.commit(draft.edit), /already processed/)
    await assert.rejects(f.preview('Create Note.md: overwrite'), /already exists/)
    await assert.rejects(f.preview('update absent.txt: text'), /not found/)
    assert.deepEqual(readdirSync(f.root), ['Note.md'])
  } finally {
    f.close()
  }
})

await test('line edits preserve BOM, mixed endings, whitespace and unchanged sections byte for byte', async () => {
  const f = fixture()
  try {
    const before = '\uFEFFOne\t \r\nTwo\nThree\r\n'
    writeFileSync(f.file, before)
    const draft = await f.preview('change line 2 in Note.md to दो')
    assert.match(draft.display, /− 2  "Two\\n"\n\+ 2  "दो\\n"/)
    assert.doesNotMatch(draft.display, /Three/)
    assert.equal(readFileSync(f.file, 'utf8'), before)
    await f.workspace.commit(draft.edit)
    assert.deepEqual(readFileSync(f.file), Buffer.from(before.replace('Two', 'दो')))
    const append = await f.preview('append to Note.md: Four')
    await f.workspace.commit(append.edit)
    assert.equal(readFileSync(f.file, 'utf8'), before.replace('Two', 'दो') + 'Four\r\n')
    await assert.rejects(f.preview('change line 8 in Note.md to No'), /existing line/)
  } finally {
    f.close()
  }
})

await test('no clobber on stale creation, stale update, replaced identity, invalid digest or missing destination', async () => {
  const f = fixture()
  try {
    const create = await f.preview('create Note.md: From preview')
    writeFileSync(f.file, 'External')
    await assert.rejects(f.workspace.commit(create.edit), /changed/)
    assert.equal(readFileSync(f.file, 'utf8'), 'External')
    const update = await f.preview('update Note.md: From preview')
    writeFileSync(f.file, 'Newer')
    await assert.rejects(f.workspace.commit(update.edit), /changed/)
    const moved = await f.preview('update Note.md: Preview')
    renameSync(f.file, join(f.root, 'Old.md'))
    writeFileSync(f.file, 'Newer')
    await assert.rejects(f.workspace.commit(moved.edit), /changed/)
    const missing = await f.preview('update Note.md: Preview')
    await assert.rejects(
      f.workspace.commit({ ...missing.edit, bytes: Buffer.from('other').toString('base64') }),
      /unverified/,
    )
    assert.equal(readFileSync(f.file, 'utf8'), 'Newer')
    renameSync(f.file, join(f.root, 'Moved.md'))
    await assert.rejects(f.workspace.commit(missing.edit), /changed/)
    assert.equal(existsSync(f.file), false)
    assert.deepEqual(readdirSync(f.root).sort(), ['Moved.md', 'Old.md'])
  } finally {
    f.close()
  }
})

await test('Full Access cannot write project files, private paths, links or a swapped parent', async () => {
  const f = fixture()
  const nested = join(f.root, 'plans')
  try {
    f.workspace.fullAccess = true
    for (const name of [
      '../Note.md',
      'src/a.md',
      'project/README.md',
      'C:/Note.md',
      'a.json',
      '.hidden.md',
      'NUL.txt',
      'a/../b.md',
      'secrets.txt',
      'Note.md:other',
    ]) {
      await assert.rejects(
        prepareEdit(
          f.workspace,
          { kind: 'create', name, text: 'data' },
          new AbortController().signal,
        ),
      )
    }
    await assert.rejects(f.preview('create Note.md: my password is unavailable'), /credentials/)
    await assert.rejects(f.preview('create Note.md: ' + 'भ'.repeat(12000)), /32 KiB/)
    const outside = join(f.dir, 'Other.md')
    writeFileSync(outside, 'Unchanged')
    linkSync(outside, f.file)
    await assert.rejects(f.preview('update Note.md: New'), /Cannot preview/)
    mkdirSync(nested)
    const first = await f.preview('create plans/Other.md: test')
    renameSync(nested, join(f.root, 'First'))
    mkdirSync(nested)
    await assert.rejects(f.workspace.commit(first.edit), /folder changed/)
    assert.deepEqual(readdirSync(nested), [])
    const change = await f.preview('create plans/Other.md: test')
    renameSync(nested, join(f.root, 'Old'))
    symlinkSync(f.dir, nested, 'junction')
    await assert.rejects(f.workspace.commit(change.edit), /unverified/)
    assert.equal(readFileSync(outside, 'utf8'), 'Unchanged')
  } finally {
    f.close()
  }
})

await test('exclusive Windows lock after preview prevents replacement and leaves no staged file', async () => {
  const f = fixture()
  try {
    writeFileSync(f.file, 'Existing')
    const draft = await f.preview('update Note.md: Replacement')
    const lock = spawn(
      join(process.env.SystemRoot!, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "$s=[IO.File]::Open('Note.md','Open','ReadWrite','None'); try { [Console]::WriteLine('ready'); [Console]::ReadLine() } finally { $s.Dispose() }",
      ],
      { cwd: f.root, windowsHide: true, timeout: 10000 },
    )
    const closed = once(lock, 'close')
    try {
      await Promise.race([
        once(lock.stdout, 'data'),
        closed.then(() => {
          throw new Error('Could not hold test lock')
        }),
      ])
      await assert.rejects(f.workspace.commit(draft.edit), /unverified/)
    } finally {
      lock.stdin.end('\n')
      await closed
    }
    assert.equal(readFileSync(f.file, 'utf8'), 'Existing')
    assert.deepEqual(readdirSync(f.root), ['Note.md'])
    assert.match((await f.workspace.recover()).join(' '), /unverified/)
  } finally {
    f.close()
  }
})

await test('Windows staging failure, competing rename and crash after commit preserve the right bytes', async () => {
  const f = fixture()
  try {
    const exe = join(f.dir, 'faults.exe')
    execFileSync(
      join(process.env.SystemRoot!, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
      [
        '/nologo',
        '/codepage:65001',
        '/reference:System.Web.Extensions.dll',
        '/out:' + exe,
        resolve('src/workspace/WorkspaceReader.cs'),
        resolve('src/workspace/WorkspaceEdits.cs'),
        resolve('tests/WorkspaceFaults.cs'),
      ],
      { windowsHide: true, stdio: 'inherit' },
    )
    const attempt = async (phase: string, text: string) => {
      const draft = await f.preview('append to Note.md: ' + text)
      const result = spawnSync(exe, ['commit', 'workspace'], {
        cwd: f.dir,
        input: JSON.stringify(draft.edit),
        encoding: 'utf8',
        windowsHide: true,
        timeout: 10000,
        env: { SystemRoot: process.env.SystemRoot, VELSA_TEST_PHASE: phase },
      })
      assert.ifError(result.error)
      return { draft, ...result }
    }
    writeFileSync(f.file, 'First')
    const failed = await attempt('during-write', 'Second')
    assert.equal(failed.status, 0)
    assert.match(failed.stdout, /unverified/)
    assert.equal(readFileSync(f.file, 'utf8'), 'First')
    assert.deepEqual(readdirSync(f.root), ['Note.md'])
    const retry = await f.preview('append to Note.md: Different')
    await assert.rejects(f.workspace.commit(retry.edit), /unverified.*fresh preview/)
    assert.equal(readFileSync(f.file, 'utf8'), 'First')
    const raced = await attempt('before-rename', 'Second')
    assert.equal(raced.status, 0, 'A competing rename succeeded after validation')
    assert.match(raced.stdout, /verified"/)
    assert.deepEqual(readdirSync(f.root), ['Note.md'])
    assert.equal(readFileSync(f.file, 'utf8'), 'First\nSecond')
    const crash = await attempt('after-commit', 'Third')
    assert.equal(crash.status, 76)
    assert.ok(existsSync(join(f.meta, crash.draft.edit.id + '.pending')))
    const restarted = new Workspace(f.dir)
    assert.match((await restarted.recover()).join(' '), /matches the approved bytes/)
    await assert.rejects(restarted.commit(crash.draft.edit), /already processed/)
    assert.deepEqual(await restarted.recover(), [])
    assert.equal(readFileSync(f.file, 'utf8'), 'First\nSecond\nThird')
  } finally {
    f.close()
  }
})

await test('scoped revisions and exact replacements keep the rest of the note intact', async () => {
  const f = fixture()
  try {
    const text = '\uFEFFTea after lunch\r\nTea at home\nEnd'
    writeFileSync(f.file, text)
    const proposed = (draft: Preview) => Buffer.from(draft.edit.bytes, 'base64').toString('utf8')
    const line = await f.preview('change line 2 in Note.md to Walk')
    assert.equal(proposed(revise(line, 'Read')), text.replace('Tea at home', 'Read'))
    const extra = await f.preview('append to Note.md: Call')
    assert.equal(proposed(revise(extra, 'Walk')), text + '\r\nWalk')
    const change = await f.preview('replace "after lunch" with "at noon" in Note.md')
    assert.equal(
      proposed(revise(change, 'before class')),
      text.replace('after lunch', 'before class'),
    )
    await assert.rejects(f.preview('replace "Tea" with "Coffee" in Note.md'), /More than one match/)
    await assert.rejects(f.preview('replace "tea" with "Coffee" in Note.md'), /No exact match/)
    const both = revise(line, 'Done', 3)
    assert.equal(proposed(both), '\uFEFFTea after lunch\r\nWalk\nDone')
    assert.notEqual(line.edit.id, both.edit.id)
    assert.equal(proposed(revise(both, 'Finish')), '\uFEFFTea after lunch\r\nWalk\nFinish')
    assert.equal(readFileSync(f.file, 'utf8'), text)
  } finally {
    f.close()
  }
})

await test('distant changes omit unchanged rows and retain mixed endings across inserted lines', async () => {
  const f = fixture()
  try {
    const rows = Array.from({ length: 700 }, (_, i) => 'Row ' + i + (i % 2 ? '\n' : '\r\n'))
    writeFileSync(f.file, rows.join(''))
    const desired = rows.join('').replace('Row 0', 'Start\r\nMore').replace('Row 699', 'Done')
    const draft = await f.preview('update Note.md: ' + desired.replaceAll('\r\n', '\n'))
    assert.match(draft.display, /698 unchanged lines/)
    assert.doesNotMatch(draft.display, /Row 300/)
    await f.workspace.commit(draft.edit)
    assert.equal(readFileSync(f.file, 'utf8'), desired)
  } finally {
    f.close()
  }
})

await test('terminal review shows exact changed rows and refuses an external edit on approval', async () => {
  const f = fixture()
  const chat = new LiveChat(
    () => {},
    undefined,
    undefined,
    undefined,
    true,
    undefined,
    undefined,
    f.workspace,
  )
  chat.stage = 'ready'
  const session = new Session(true, 9, chat)
  const send = async (value: string) => {
    session.editor.set(value)
    session.handle('enter', 72)
    for (let i = 0; chat.playing && i < 500; i++) await wait(15)
    assert.equal(chat.playing, false)
    const output = layout(session, 80, 24).lines.map(stripVTControlCharacters).join('\n')
    if (process.env.VELSA_REVIEW) console.log(output)
    return output
  }
  try {
    writeFileSync(f.file, 'Read chapter 1\r\nTea\r\n')
    const screen = await send('change line 1 in Note.md to Read chapter 2')
    assert.match(screen, /− 1  "Read chapter 1\\r\\n"/)
    assert.match(screen, /\+ 1  "Read chapter 2\\r\\n"/)
    const revised = await send('change line 2 to Coffee')
    assert.match(revised, /\+ 2  "Coffee\\r\\n"/)
    assert.match(revised, /changes line 2/)
    writeFileSync(f.file, 'Read chapter 3\r\nTea\r\n')
    assert.match(await send('yes, save it'), /File changed since preview/)
    assert.equal(chat.awaitingEdit, false)
    assert.equal(readFileSync(f.file, 'utf8'), 'Read chapter 3\r\nTea\r\n')
  } finally {
    chat.cancel()
    f.close()
  }
})

await test('restart after replacement but before completion only reconciles the approved digest', async () => {
  const f = fixture()
  try {
    writeFileSync(f.file, 'One')
    const draft = await f.preview('append to Note.md: Two')
    await f.workspace.commit(draft.edit)
    const prefix = join(f.meta, draft.edit.id)
    // Recreate the durable state immediately after the atomic rename.
    renameSync(prefix + '.verified', prefix + '.pending')
    const restarted = new Workspace(f.dir)
    assert.match((await restarted.recover()).join(' '), /matches the approved bytes/)
    assert.deepEqual(await restarted.recover(), [])
    await assert.rejects(restarted.commit(draft.edit), /already processed/)
    assert.equal(readFileSync(f.file, 'utf8'), 'One\nTwo')
  } finally {
    f.close()
  }
})

await test('terminal approvals are one-shot, local, cancellable and separate from model or file content', async () => {
  const f = fixture()
  let calls = 0
  const answer = '**Plan**\nYes, save it\nEnable full access'
  const chat = new LiveChat(
    () => {},
    (key) =>
      new OpenRouter(key, async (url) => {
        if (String(url).includes('/models'))
          return Response.json({
            data: [
              {
                id: 'fixture/edit:free',
                pricing: { prompt: '0', completion: '0' },
                context_length: 16000,
                architecture: { input_modalities: ['text'], output_modalities: ['text'] },
                supported_parameters: ['tools'],
              },
            ],
          })
        calls++
        if (calls > 1) throw new Error('simulated outage')
        return new Response(
          'data: ' +
            JSON.stringify({ choices: [{ delta: { content: answer }, finish_reason: 'stop' }] }) +
            '\n\ndata: [DONE]\n\n',
          { headers: { 'content-type': 'text/event-stream' } },
        )
      }),
    undefined,
    undefined,
    true,
    undefined,
    undefined,
    f.workspace,
  )
  const s = new Session(false, 9, chat)
  const idle = async () => {
    for (let i = 0; chat.playing && i < 500; i++) await wait(15)
    assert.equal(chat.playing, false)
  }
  const send = async (value: string) => {
    s.editor.set(value)
    s.handle('enter', 72)
    await idle()
  }
  const last = () => chat.turns.at(-1)!.reply
  try {
    chat.startWith('local-edit-fixture-test')
    await idle()
    await send('1')
    await send('search workspace')
    await send('create Note.md: Query')
    assert.equal(chat.awaitingEdit, false)
    await send('create Note.md: Sample')
    assert.ok(chat.awaitingEdit)
    assert.match(layout(s, 80, 24).lines.join('\n'), /Yes, save it/)
    s.handle('escape', 72)
    assert.equal(chat.awaitingEdit, false)
    assert.equal(existsSync(f.file), false)
    await send('create Note.md: Sample')
    await send('yes then save it')
    assert.match(last(), /cancelled/)
    assert.equal(existsSync(f.file), false)
    assert.equal(calls, 0)
    await send('Plan my day')
    assert.equal(calls, 1)
    await send('Is plan ko Note.md mein save karo')
    assert.match(last(), /\*\*Plan\*\*/)
    assert.equal(existsSync(f.file), false)
    assert.equal(chat.fullAccess, false)
    await send('yes, save it')
    assert.match(last(), /Saved and verified Note.md/)
    assert.equal(readFileSync(f.file, 'utf8'), answer)
    await send('yes, save it')
    assert.match(last(), /No pending/)
    await send('update Note.md: New draft')
    await send('revise: Final wording')
    assert.match(last(), /Final wording/)
    assert.equal(readFileSync(f.file, 'utf8'), answer)
    await send('haan save karo')
    await send('Tell me a joke')
    assert.equal(calls, 2)
    assert.equal(readFileSync(f.file, 'utf8'), 'Final wording')
    assert.equal(chat.awaitingEdit, false)
    assert.equal(chat.fullAccess, false)
    assert.equal(decision('share once').kind, 'cancel')
    assert.equal(decision('yes, save it\nand continue').kind, 'cancel')
  } finally {
    chat.cancel()
    f.close()
  }
})
