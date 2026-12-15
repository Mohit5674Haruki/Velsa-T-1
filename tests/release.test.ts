import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { dailyPlan, dailyPlanRequest } from '../src/workspace/daily-plan.js'
import { openMemory } from '../src/memory/memory.js'
import { Session } from '../src/terminal/session.js'
import { LiveChat } from '../src/core/live-chat.js'

for (const connection of ['local', 'plan', 'router']) {
  await test('fresh launch and restart from another directory · ' + connection, () => {
    const temp = mkdtempSync(resolve('dist', 'rehearsal-'))
    try {
      const root = join(temp, 'Velsa test')
      const caller = join(temp, 'other')
      const bin = join(root, 'dist')
      const driver = join(bin, 'tests', 'release-stage.js')
      mkdirSync(join(bin, 'tests'), { recursive: true })
      cpSync(resolve('dist/src'), join(bin, 'src'), { recursive: true })
      copyFileSync(resolve('dist/workspace-reader.exe'), join(bin, 'workspace-reader.exe'))
      copyFileSync(resolve('dist/tests/release-stage.js'), driver)
      for (const folder of [caller, root]) mkdirSync(join(folder, 'workspace'), { recursive: true })
      const source = join(root, 'workspace', 'Tasks.md')
      const output = join(root, 'workspace', 'Today.md')
      const tasks =
        '# Tasks\r\n- Review design\r\n- Invoice due at noon\r\n- Book appointment\r\n- Organize photos\r\n- [x] Finished\r\n'
      writeFileSync(source, tasks)
      writeFileSync(join(caller, 'workspace', 'Tasks.md'), 'DECOY')
      const run = (phase: string) => {
        const result = spawnSync(process.execPath, [driver, connection, phase], {
          cwd: caller,
          windowsHide: true,
          encoding: 'utf8',
          timeout: 35000,
          env: { SystemRoot: process.env.SystemRoot },
        })
        assert.ifError(result.error)
        assert.equal(result.status, 0, result.stderr)
        assert.ok(result.stdout.includes(connection + ' ' + phase + ' complete'))
      }
      run('learn')
      assert.equal(existsSync(output), false)
      assert.equal(existsSync(join(root, 'synthetic.sqlite')), true)
      run('plan')
      assert.equal(readFileSync(source, 'utf8'), tasks)
      assert.deepEqual(
        readFileSync(output),
        Buffer.from(
          '## Priorities\n1. Invoice due at noon\n2. Review design at 2 pm\n3. Book appointment\n\n## Later\n- Organize photos',
        ),
      )
      assert.deepEqual(readdirSync(join(caller, 'workspace')), ['Tasks.md'])
      assert.equal(existsSync(join(caller, '.velsa')), false)
      const receipts = readdirSync(join(root, '.velsa')).filter((file) => file !== 'edits.lock')
      assert.equal(receipts.length, 1)
      assert.match(receipts[0]!, /\.verified$/)
    } finally {
      rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
    }
  })
}

await test('local planner keeps open tasks, respects pause and correction, and rejects ambiguous requests', () => {
  const memory = openMemory(true)
  try {
    const doc = {
      name: 'My Tasks.txt',
      text: '- Talk to Ana\n- [x] Done\n- [ ] Pack\n- ! Train\n- Call Uma',
    }
    assert.equal(dailyPlanRequest('Make a plan for today from "My Tasks.txt".', [doc]), true)
    assert.equal(dailyPlanRequest('Do not plan my day from "My Tasks.txt"', [doc]), false)
    assert.equal(dailyPlanRequest('Plan my day from "My Tasks.txt" but skip calls', [doc]), false)
    assert.equal(dailyPlanRequest('Plan my day from "My Tasks.txt"', [doc, doc]), false)
    assert.equal(
      dailyPlanRequest('Tasks.md से आज की योजना बनाओ', [{ ...doc, name: 'Tasks.md' }]),
      true,
    )
    assert.throws(() => dailyPlan({ ...doc, text: '- [x] Complete' }, 2), /No open tasks/)
    memory.prepare('Remember that I prefer three priorities in my daily plans')
    memory.prepare('I prefer two priorities in my daily plans')
    assert.equal(memory.dailyPriorities, 2)
    assert.match(memory.prepare('/memory').local!, /1 entry/)
    assert.equal(
      dailyPlan(doc, 2).text,
      '## Priorities\n1. ! Train\n2. Talk to Ana\n\n## Later\n- Pack\n- Call Uma',
    )
    memory.prepare('pause memory')
    assert.equal(memory.dailyPriorities, undefined)
    memory.prepare('resume memory')
    assert.equal(memory.dailyPriorities, 2)
    assert.match(memory.prepare('correct memory 1 to 12').local!, /1 to 9/)
    memory.prepare('forget memory 1')
    memory.prepare('Speak only Hindi')
    assert.match(memory.greeting('Hello'), /नमस्ते/)
    memory.prepare('Speak only Hinglish')
    assert.match(memory.greeting('Hello'), /Namaste/)
    memory.prepare('My favorite color is blue')
    assert.match(memory.prepare('What is my favourite colour?', true).local!, /blue/)
    assert.doesNotMatch(memory.prepare('What is my favorite food?', true).local!, /blue/)
    assert.equal(memory.prepare('What is my favourite colour?').local, undefined)
    assert.equal(memory.dailyPriorities, undefined)
  } finally {
    memory.close()
  }
})

await test('local onboarding, connection controls and unsupported chat never send a request', () => {
  let network = 0
  const chat = new LiveChat(
    () => {},
    () => {
      network++
      throw new Error('unexpected network')
    },
  )
  const s = new Session(false, 11, chat)
  const enter = (input: string) => {
    s.editor.set(input)
    s.handle('enter', 65)
    return chat.turns.at(-1)?.reply ?? ''
  }
  chat.startWith()
  assert.equal(chat.privateInput, true)
  enter('use local')
  assert.ok(chat.local)
  assert.equal(chat.privateInput, false)
  assert.match(enter('which model is active?'), /No model connected/)
  assert.match(enter('write a song'), /use ChatGPT/)
  assert.match(enter('/help'), /Plan my day/)
  enter('/chatgpt')
  assert.equal(chat.stage, 'plan')
  enter('/local')
  assert.ok(chat.local)
  enter('/openrouter')
  assert.equal(chat.privateInput, true)
  enter('/local')
  assert.ok(chat.local)
  assert.equal(network, 0)
})
