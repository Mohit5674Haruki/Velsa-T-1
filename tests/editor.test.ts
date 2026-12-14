import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Keys } from '../src/terminal/keys.js'
import { Editor } from '../src/terminal/text.js'
import { Session } from '../src/terminal/session.js'

await test('a paste split inside both delimiters inserts one multiline draft, not commands', () => {
  const keys = new Keys()
  const session = new Session(false)
  for (const chunk of ['\x1b[2', '00~कल की योजना बताओ\r', '\n/exit\r\nHello\t👩🏽‍💻\x1b[20', '1~']) {
    for (const event of keys.read(chunk)) assert.notEqual(session.handle(event, 30), 'quit')
  }
  assert.equal(session.editor.value, 'कल की योजना बताओ\n/exit\nHello  👩🏽‍💻')
  assert.equal(session.demo.turns.length, 0)
  session.handle('backspace', 30)
  assert.equal(session.editor.value, 'कल की योजना बताओ\n/exit\nHello  ')
})

await test('Hindi syllables, combining marks and joined emoji each edit as one unit', () => {
  const editor = new Editor()
  for (const text of ['कि', 'क्षि', 'e\u0301', '👩🏽‍💻']) {
    editor.set('aZ')
    editor.edit('left', 20)
    for (const char of text) editor.edit({ text: char }, 20)
    assert.equal(editor.value, 'a' + text + 'Z')
    editor.edit('backspace', 20)
    assert.equal(editor.value, 'aZ')
    editor.set('a' + text + 'Z')
    editor.edit('left', 20)
    editor.edit('left', 20)
    editor.edit('delete', 20)
    assert.equal(editor.value, 'aZ')
  }
})

await test('wrapped lines retain the caret on resize and vertical motion respects a short line', () => {
  const editor = new Editor()
  editor.set('abc界\nx\n1234')
  assert.deepEqual(editor.layout(4).lines, ['abc', '界', 'x', '1234', ''])
  editor.edit('up', 10)
  assert.deepEqual(editor.layout(10).caret, { row: 1, col: 1 })
  editor.edit('up', 10)
  assert.deepEqual(editor.layout(10).caret, { row: 0, col: 3 })
  editor.edit({ text: '!' }, 10)
  assert.equal(editor.value, 'abc!界\nx\n1234')
  assert.deepEqual(editor.layout(4).caret, { row: 1, col: 0 })
})

await test('terminal key variants, partial sequences, and bare Escape are distinct', () => {
  const keys = new Keys()
  assert.deepEqual(keys.read('\x1b['), [])
  assert.deepEqual(keys.read('A\x1bOB\r\n\x1b[13;2u\x1b\r\n'), [
    'up',
    'down',
    'enter',
    'newline',
    'newline',
  ])
  assert.deepEqual(keys.read('\x1b'), [])
  assert.deepEqual(keys.finishEscape(), ['escape'])
  assert.deepEqual(keys.read('\x1b[200~hi\x1b[31m\x03\x1b[201~'), [{ text: 'hi[31m' }])
})

await test('the slash menu filters, wraps, dismisses, and selects without leaking input', () => {
  const s = new Session(false)
  s.handle({ text: '/e' }, 72)
  assert.equal(s.menu?.[0]?.[0], 'emma')
  s.handle('down', 72)
  assert.equal(s.handle('enter', 72), 'quit')
  assert.equal(s.editor.value, '')
  s.handle({ text: '/' }, 72)
  s.handle('up', 72)
  assert.equal(s.menu?.[s.selection]?.[0], 'exit')
  s.handle('escape', 72)
  assert.equal(s.menu, undefined)
  s.handle({ text: '/sche' }, 72)
  s.handle('enter', 72)
  assert.equal(s.mode, 'emma')
  assert.equal(s.demo.playing, true)
  s.handle('interrupt', 72)
  const partial = s.demo.turns.at(-1)?.reply
  assert.match(partial ?? '', /Stopped/)
  s.demo.tick()
  assert.equal(s.demo.turns.at(-1)?.reply, partial)
  assert.equal(s.handle('interrupt', 72), 'quit')
})

await test('mode shortcuts keep the draft and previous conversation intact', () => {
  const s = new Session(true)
  const keys = new Keys()
  s.editor.set('/workspace')
  s.handle('enter', 65)
  while (s.demo.playing) s.demo.tick()
  const before = s.demo.turns[0]?.reply
  s.editor.set('नमस्ते')
  for (const key of keys.read('\x1bOQ')) s.handle(key, 65)
  assert.equal(s.mode, 'emma')
  for (const key of keys.read('\x1b[12~')) s.handle(key, 65)
  assert.equal(s.mode, 'auto')
  assert.equal(s.editor.value, 'नमस्ते')
  s.editor.set('/orb')
  s.handle('enter', 65)
  assert.equal(s.graphics, true)
  assert.equal(s.demo.turns[0]?.reply, before)
})
