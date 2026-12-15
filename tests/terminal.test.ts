import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stripVTControlCharacters as plain } from 'node:util'
import { spawnSync } from 'node:child_process'
import { Keys } from '../src/terminal/keys.js'
import { example } from '../src/demo.js'
import { layout } from '../src/terminal/layout.js'
import { Session } from '../src/terminal/session.js'
import { width } from '../src/terminal/text.js'
import { Painter, Output } from '../src/terminal/writer.js'
import { frameAt, orbPixels, palettes } from '../src/terminal/orb.js'
import { sixel } from '../src/terminal/sixel.js'

await test('mouse wheel scrolls the transcript without inserting mouse reports into drafts', () => {
  const keys = new Keys()
  const s = new Session(false)
  s.turns.push({ user: 'hello', reply: 'many lines\n'.repeat(80) })
  s.editor.set('draft')
  layout(s, 90, 30)
  assert.deepEqual(keys.read('\x1b[<64;'), [])
  for (const key of keys.read('8;12M\x1b[<64;8;12M\x1b[<0;9;15M')) s.handle(key, 70)
  assert.equal(s.scroll, 6)
  for (const key of keys.read('\x1b[<65;8;12M')) s.handle(key, 70)
  assert.equal(s.scroll, 3)
  assert.equal(s.editor.value, 'draft')
  s.handle('escape', 70)
  assert.equal(s.scroll, 0)
})

await test('greeting, stream, menu, resize and multiline draft stay within the viewport', () => {
  const s = new Session(true, 20)
  const sizes = [
    [80, 24],
    [120, 35],
    [36, 12],
    [54, 17],
    [96, 27],
  ] as const
  function check() {
    for (const [cols, rows] of sizes) {
      const v = layout(s, cols, rows)
      assert.equal(v.lines.length, rows)
      for (const line of v.lines) assert.ok(width(line) <= cols, plain(line))
      assert.ok(v.cursor.row < rows && v.cursor.col < cols)
      if (v.orb) {
        const { col, row, rows: height } = v.orb
        assert.ok(col >= 0 && col + height * 2 <= cols)
        assert.ok(row >= 0 && row + height < v.cursor.row)
      }
    }
  }
  check()
  assert.match(plain(layout(s, 80, 24).lines.join('')), /Good evening, sir/)
  s.editor.set('/')
  check()
  s.handle('enter', 65)
  assert.equal(s.demo.playing, true)
  s.editor.set('कल की योजना बताओ\nA'.repeat(6))
  check()
  while (s.demo.playing) s.demo.tick()
  s.editor.set('')
  s.handle('tab', 65)
  const work = plain(layout(s, 120, 35).lines.join('\n'))
  assert.match(work, /Send the invoice before noon/)
  s.handle({ text: 'yes' }, 65)
  s.handle('enter', 65)
  while (s.demo.playing) s.demo.tick()
  assert.equal(s.demo.turns.at(-1)?.work?.warning, true)
  s.stats = true
  check()
  const latest = layout(s, 80, 24)
  assert.match(plain(latest.lines.join('')), /Edit paused/)
  s.handle('pageUp', 65)
  s.handle('pageUp', 65)
  const older = layout(s, 80, 24)
  assert.match(plain(older.lines.join('')), /Plan my morning/)
  s.handle('pageDown', 65)
  s.handle('pageDown', 65)
  assert.deepEqual(layout(s, 80, 24), latest)
})

await test('a sixel redraw affects the orb only, and resizing clears obsolete pixels', () => {
  const s = new Session(true)
  const painter = new Painter(true)
  const v = layout(s, 80, 24)
  const image = painter.draw(v, 'auto')
  assert.match(image, /\x1bP7;1q/)
  assert.ok(image.includes('\x1b\\'))
  assert.equal(painter.draw(v, 'auto'), '')
  const motion = painter.animate(1000)
  assert.ok(motion.includes('\x1bP'))
  assert.equal(painter.animate(1001), '')
  assert.ok(!motion.includes('velsa') && !motion.includes('\x1b[2J'))
  assert.notEqual(motion, painter.draw(v, 'emma'))
  s.demo.start(example('schedule'))
  assert.ok(painter.draw(layout(s, 80, 24), 'emma').includes('\x1b[2J'))
  assert.ok(painter.draw(layout(s, 120, 35), 'emma', true).includes('\x1b[2J'))
  const fallback = new Painter(false).draw(v, 'auto')
  assert.ok(fallback.includes('▀') && !fallback.includes('\x1bP'))
})

await test('sixel bit planes reconstruct the original image across bands and repeated runs', () => {
  const size = 16
  const pixels = Uint8Array.from({ length: size * size }, (_, i) =>
    i % size > i / size ? 0 : (i % 3) + 1,
  )
  const packet = sixel(size, pixels, ['000000', 'ffffff', 'ff22bb', '8800aa'])
  const result = new Uint8Array(pixels.length).fill(255)
  let x = 0,
    y = 0,
    c = 0
  const body = packet.slice(packet.indexOf('#'), -2)
  for (const match of body.matchAll(/#(\d+)(?:;2;\d+;\d+;\d+)?|(?:!(\d+))?([?-~])|[-$]/g)) {
    if (match[1]) {
      c = Number(match[1])
      continue
    }
    if (match[0] === '$') {
      x = 0
      continue
    }
    if (match[0] === '-') {
      x = 0
      y += 6
      continue
    }
    const mask = match[3]!.charCodeAt(0) - 63
    for (let n = Number(match[2] ?? 1); n > 0; n--, x++)
      for (let dy = 0; dy < 6; dy++) {
        if (mask & (1 << dy)) result[(y + dy) * size + x] = c
      }
  }
  assert.deepEqual(result, pixels)
})

await test('backpressure coalesces renders without dropping a resize or replaying old frames', () => {
  const writes: string[] = []
  const pending: (() => void)[] = []
  let state = 'first'
  const out = new Output(
    (packet, done) => {
      writes.push(packet)
      pending.push(done)
    },
    (resize) => state + (resize ? ' resized' : ''),
    () => 'motion',
  )
  out.update()
  state = 'obsolete'
  out.update(true)
  out.tick()
  state = 'latest'
  out.update()
  assert.deepEqual(writes, ['first'])
  pending.shift()!()
  assert.deepEqual(writes, ['first', 'latest resized'])
  out.close()
  pending.shift()!()
  out.tick()
  assert.equal(writes.length, 2)
})

await test('redirection never emits terminal graphics or requests input', () => {
  const result = spawnSync(process.execPath, ['dist/src/cli.js', '--demo', '--sixel'], {
    encoding: 'utf8',
    timeout: 4000,
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /offline terminal demo/)
  assert.ok(!result.stdout.includes('\x1b'))
})

await test('a complete sample task and display settings work in plain language', () => {
  for (const [cols, rows] of [
    [80, 24],
    [120, 35],
  ] as const) {
    const s = new Session(true)
    function ask(text: string) {
      s.handle({ text }, 65)
      s.handle('enter', 65)
      while (s.demo.playing) s.demo.tick()
      return plain(layout(s, cols, rows).lines.join('\n'))
    }
    assert.match(ask('Could you plan my morning?'), /invoice/)
    assert.match(ask('Is plan ko today.md mein save karo'), /Edit paused/)
    assert.match(ask('show me the difference'), /10:30/)
    assert.match(ask('कल की योजना बनाओ'), /जी सर/)
    assert.match(ask('show the details'), /Send the invoice before noon/)
    ask('Emma chalu karo')
    assert.equal(s.mode, 'emma')
    ask('एनीमेशन रोक दो')
    assert.equal(s.motion, false)
    ask('resume animation')
    assert.equal(s.motion, true)
    assert.match(ask('show me the conflicts'), /today\.md changed/)
    assert.match(ask('check the project deadlines'), /18 plans reviewed/)
  }
})

await test('pixel orbs scale without smoothing and keep their silhouette through the full loop', () => {
  for (const mode of ['auto', 'emma'] as const) {
    for (const size of [60, 80, 100, 120, 180, 240, 300]) {
      const grid = size >= 120 ? 30 : 20
      const k = size / grid
      const base = orbPixels(grid, mode, 0)
      const scaled = orbPixels(size, mode, 0)
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          assert.equal(scaled[y * size + x], base[Math.floor(y / k) * grid + Math.floor(x / k)])
        }
    }
    for (const grid of [6, 8, 10, 12, 18, 20, 24, 30]) {
      const base = orbPixels(grid, mode, 0)
      assert.notDeepEqual(orbPixels(grid, mode, 45), base)
      for (const fps of [24, 30]) {
        assert.equal(frameAt(6000, fps), 0)
        assert.deepEqual(orbPixels(grid, mode, fps * 6, fps), base)
        for (let f = 0; f < fps * 6; f++) {
          const frame = orbPixels(grid, mode, f, fps)
          for (let i = 0; i < frame.length; i++) {
            assert.equal(frame[i] === 0, base[i] === 0)
            assert.ok(frame[i]! < palettes[mode].length)
          }
        }
      }
    }
  }
})

await test('compact chat orbs retain a sparkle and a thin wave throughout the animation', () => {
  for (const mode of ['auto', 'emma'] as const) {
    for (const [size, x, y] of [
      [6, 3, 1],
      [8, 4, 2],
      [10, 6, 2],
    ] as const) {
      for (let frame = 0; frame < 180; frame++) {
        const pixels = orbPixels(size, mode, frame)
        assert.equal(pixels[y * size + x], 10)
        const centerColumn = pixels.filter(
          (_, index) => index % size === size / 2 && index >= (size * size) / 2,
        )
        assert.equal(centerColumn.filter((ink) => ink === 10).length, 1)
      }
    }
  }
})

await test('text pixel animation only redraws the logo and respects pause and resume', () => {
  const s = new Session(true)
  const painter = new Painter(false)
  const view = layout(s, 80, 24)
  painter.draw(view, 'auto')
  painter.animate(1000)
  const next = painter.animate(1400)
  assert.match(next, /▀/)
  assert.doesNotMatch(next, /velsa|Good |\x1b\[2J/)
  painter.pause()
  assert.equal(painter.draw(view, 'auto'), '')
  assert.match(painter.animate(1900), /▀/)
})
