// Run in a real terminal. All activity is synthetic and stays in memory.
import { writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { example } from '../src/demo.js'
import { Keys } from '../src/terminal/keys.js'
import { dimensions, layout } from '../src/terminal/layout.js'
import { orbFps } from '../src/terminal/orb.js'
import { Session } from '../src/terminal/session.js'
import { enterScreen, leaveScreen, Output, Painter } from '../src/terminal/writer.js'

const { stdout } = process
const script = fileURLToPath(import.meta.url)
const fps = process.argv.includes('--24fps') ? 24 : orbFps
const graphics = !!process.env.WT_SESSION || process.argv.includes('--sixel')

function percentile(samples: number[], p: number) {
  const sorted = [...samples].sort((a, b) => a - b)
  return sorted[Math.ceil(sorted.length * p) - 1]!.toFixed(1)
}

// Include process startup, module loading, first layout and write completion.
// This measures the app's end of the TTY, not pixels reaching the monitor.
function startup() {
  const times: number[] = []
  for (let i = 0; i < 6; i++) {
    const start = process.hrtime.bigint()
    const child = spawnSync(
      process.execPath,
      [script, '--launch', ...(graphics ? ['--sixel'] : [])],
      {
        stdio: ['ignore', 'inherit', 'pipe'],
        encoding: 'utf8',
        timeout: 6000,
      },
    )
    if (child.status !== 0) throw new Error(child.stderr || 'Launch benchmark failed')
    times.push(Number(BigInt(child.stderr.trim()) - start) / 1e6)
  }
  return { firstMs: times[0]!.toFixed(1), warmMedianMs: percentile(times.slice(1), 0.5) }
}

async function typing() {
  const samples: number[] = []
  const state = new Session(true)
  const keys = new Keys()
  const painter = new Painter(graphics, fps)
  let waiting: number[] = []
  let bytes = 0
  const frameTimes: number[] = []
  const out = new Output(
    (packet, done) => {
      bytes += Buffer.byteLength(packet)
      const image = packet.includes('\x1bP7;1q')
      const stamps = waiting
      waiting = []
      stdout.write(packet, () => {
        const end = performance.now()
        if (image) frameTimes.push(end)
        for (const stamp of stamps) samples.push(end - stamp)
        done()
      })
    },
    (resize) => painter.draw(layout(state, stdout.columns, stdout.rows), state.mode, resize),
    () => painter.animate(),
  )
  const resize = () => out.update(true)
  stdout.on('resize', resize)
  state.demo.start(example('workspace'))
  out.update(true)
  const stream = setInterval(() => {
    if (!state.demo.playing) {
      state.mode = state.mode === 'auto' ? 'emma' : 'auto'
      state.demo.start(example(state.mode === 'auto' ? 'workspace' : 'schedule'))
    } else state.demo.tick()
    out.update()
  }, 40)
  const animation = setInterval(() => out.tick(), 1000 / fps)
  const input = ['कल', ' की', ' योजना', ' बताओ', '  /  ', 'Hello', ' sir', '!', '\x7f', '\x15']
  let sent = 0
  const type = setInterval(() => {
    waiting.push(performance.now())
    for (const key of keys.read(input[sent % input.length]!))
      state.handle(key, dimensions(stdout.columns).inputWidth)
    sent++
    out.update()
  }, 75)
  await delay(30000)
  clearInterval(type)
  clearInterval(animation)
  clearInterval(stream)
  stdout.off('resize', resize)
  await delay(100)
  out.close()
  if (!samples.length || sent !== samples.length) throw new Error('Incomplete terminal writes')
  const gaps = frameTimes.slice(1).map((time, i) => time - frameTimes[i]!)
  return {
    samples: sent,
    frames: frameTimes.length,
    frameGapP95Ms: gaps.length ? percentile(gaps, 0.95) : undefined,
    bytesPerSecond: Math.round(bytes / 30),
    p95Ms: percentile(samples, 0.95),
    maxMs: percentile(samples, 1),
  }
}

if (!stdout.isTTY) {
  console.error('Run the benchmark in an interactive terminal.')
  process.exitCode = 1
} else if (process.argv.includes('--launch')) {
  const state = new Session(true)
  const painter = new Painter(graphics, fps)
  const screen = layout(state, stdout.columns, stdout.rows)
  stdout.write(painter.draw(screen, state.mode), () =>
    process.stderr.write(String(process.hrtime.bigint())),
  )
} else {
  stdout.write(enterScreen)
  process.once('SIGINT', () => stdout.write(leaveScreen, () => process.exit(130)))
  try {
    const boot = startup()
    const response = await typing()
    stdout.write(leaveScreen)
    const report = JSON.stringify({
      graphics,
      fps,
      cols: stdout.columns,
      rows: stdout.rows,
      ...boot,
      ...response,
    })
    if (process.argv.includes('--report')) {
      writeFileSync(new URL('bench-' + fps + '.json', import.meta.url), report + '\n')
    }
    console.log(report)
  } catch (error) {
    stdout.write(leaveScreen)
    throw error
  }
}
