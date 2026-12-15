import { windowsKeyStore, type KeyStore } from './core/key-store.js'
import { ChatGPT } from './providers/chatgpt.js'
import { hasPlanSession, temporaryLogin } from './providers/chatgpt-session.js'
import process from 'node:process'
import { openMemory } from './memory/memory.js'
import { LiveChat } from './core/live-chat.js'
import { Keys, type Key } from './terminal/keys.js'
import { dimensions, layout } from './terminal/layout.js'
import { orbFps } from './terminal/orb.js'
import { Session } from './terminal/session.js'
import { enterScreen, leaveScreen, Output, Painter } from './terminal/writer.js'

const usage = [
  'Velsa · Local notes, ChatGPT, OpenRouter and offline terminal demo',
  'Usage: velsa.cmd [--local | --chatgpt | --openrouter | --demo] [--session-only | --encrypt-memory] [--text | --sixel] [--still] [--24fps]',
  'Use --local for notes, memory and daily plans without signing in. Use --demo for scripted examples.',
  'Use --doctor to check this installation with disposable data, or --version to show the release.',
  'Open in a terminal. Ask in plain language. Ctrl+C stops a reply or exits.',
  'Use --chatgpt for browser sign-in or say "use ChatGPT". A saved ChatGPT login resumes on startup. Use --openrouter for OpenRouter. Windows can remember your key after a successful reply. Use --session-only to skip storage.',
].join('\n')

function run(
  graphics: boolean,
  motion: boolean,
  fps: number,
  demo: boolean,
  resume: boolean,
  store?: KeyStore,
  preferences?: KeyStore,
  memoryKeys?: KeyStore,
) {
  const { stdin, stdout } = process
  const memory = demo
    ? undefined
    : openMemory(args.includes('--session-only'), memoryKeys, args.includes('--encrypt-memory'))
  let review: NodeJS.Timeout | undefined
  let renderTimer: NodeJS.Timeout | undefined
  const live = demo
    ? undefined
    : new LiveChat(
        () => {
          renderTimer ??= setTimeout(() => {
            renderTimer = undefined
            display.update()
          }, 33)
        },
        undefined,
        store,
        args.includes('--session-only') ? () => new ChatGPT(temporaryLogin()) : undefined,
        args.includes('--session-only'),
        preferences,
        memory,
      )
  const session = new Session(motion, undefined, live)
  const keys = new Keys()
  session.graphics = graphics
  let painter = new Painter(graphics, fps)
  const columns = () => stdout.columns || 80
  const display = new Output(
    (data, done) => stdout.write(data, done),
    (resize) => {
      if (session.graphics !== painter.graphics) painter = new Painter(session.graphics, fps)
      return painter.draw(layout(session, columns(), stdout.rows || 24), session.mode, resize)
    },
    () => painter.animate(),
  )
  let escapeTimer: NodeJS.Timeout | undefined
  let animation: NodeJS.Timeout | undefined
  let stream: NodeJS.Timeout | undefined
  let active = true
  const wasRaw = stdin.isRaw
  function stop() {
    if (!active) return
    active = false
    live?.cancel()
    clearTimeout(review)
    memory?.close()
    display.close()
    clearTimeout(renderTimer)
    clearTimeout(escapeTimer)
    clearInterval(animation)
    clearInterval(stream)
    stdin.off('data', onInput)
    stdout.off('resize', onResize)
    stdin.pause()
    stdin.setRawMode(wasRaw)
    // On Windows a pending cooked read can otherwise hold the process open.
    stdin.unref()
    if (!stdout.destroyed) stdout.write(leaveScreen, () => process.exit(process.exitCode ?? 0))
  }
  function timers() {
    if (session.motion && !animation) animation = setInterval(() => display.tick(), 1000 / fps)
    if (!session.motion) {
      if (animation) painter.pause()
      clearInterval(animation)
      animation = undefined
    }
    if (session.demo.playing && !stream) {
      stream = setInterval(() => {
        session.demo.tick()
        display.update()
        if (!session.demo.playing) {
          clearInterval(stream)
          stream = undefined
        }
      }, 40)
    }
  }
  function handle(events: Key[]) {
    if (!active || !events.length) return
    for (const key of events) {
      if (session.handle(key, dimensions(columns()).inputWidth) === 'quit') {
        stop()
        return
      }
    }
    if (memory) {
      clearTimeout(review)
      review = setTimeout(() => memory.review(), 30000)
      review.unref()
    }
    display.update()
    timers()
  }
  function onInput(chunk: string) {
    clearTimeout(escapeTimer)
    handle(keys.read(chunk))
    if (keys.waiting) escapeTimer = setTimeout(() => handle(keys.finishEscape()), 60)
  }
  function onResize() {
    display.update(true)
  }

  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  process.once('SIGHUP', stop)
  process.once('uncaughtExceptionMonitor', stop)
  stdin.once('end', stop)
  stdout.once('error', stop)
  stdin.setRawMode(true)
  stdin.setEncoding('utf8')
  stdin.on('data', onInput)
  stdout.on('resize', onResize)
  stdout.write(enterScreen)
  if (live) void live.recoverEdits()
  if (args.includes('--local')) live?.startLocal(process.env.OPENROUTER_API_KEY)
  else
    live?.startWith(
      process.env.OPENROUTER_API_KEY,
      args.includes('--chatgpt'),
      resume,
      !args.includes('--openrouter'),
    )
  display.update(true)
  timers()
}

const args = process.argv.slice(2)
const options = new Set([
  '--local',
  '--chatgpt',
  '--openrouter',
  '--session-only',
  '--encrypt-memory',
  '--demo',
  '--still',
  '--text',
  '--sixel',
  '--24fps',
])
if (args.length === 1 && args[0] === '--doctor') {
  const { diagnose } = await import('./core/diagnose.js')
  if (!(await diagnose())) process.exitCode = 1
} else if (args.length === 1 && args[0] === '--version') {
  const { version } = await import('./core/diagnose.js')
  console.log('Velsa ' + version)
} else if (args.includes('--help') || args.includes('-h')) {
  console.log(usage)
} else if (
  ['--local', '--chatgpt', '--openrouter', '--demo'].filter((flag) => args.includes(flag)).length >
    1 ||
  (args.includes('--encrypt-memory') &&
    (args.includes('--session-only') || args.includes('--demo'))) ||
  args.some((arg) => !options.has(arg)) ||
  (args.includes('--text') && args.includes('--sixel'))
) {
  console.error(usage)
  process.exitCode = 2
} else if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stdin.setRawMode) {
  console.log(usage)
} else {
  const wt = !!process.env.WT_SESSION && !process.env.VSCODE_PID && !process.env.TMUX
  const graphics = args.includes('--sixel') || (!args.includes('--text') && wt)
  run(
    graphics,
    !args.includes('--still'),
    args.includes('--24fps') ? 24 : orbFps,
    args.includes('--demo'),
    !args.includes('--local') &&
      !args.includes('--demo') &&
      !args.includes('--openrouter') &&
      !args.includes('--session-only') &&
      (await hasPlanSession()),
    args.includes('--demo') || args.includes('--session-only')
      ? undefined
      : await windowsKeyStore(),
    args.includes('--demo') || args.includes('--session-only')
      ? undefined
      : await windowsKeyStore('Velsa.Terminal', 'model-choice'),
    args.includes('--demo') || args.includes('--session-only')
      ? undefined
      : await windowsKeyStore('Velsa.Memory', 'database-v2'),
  )
}
