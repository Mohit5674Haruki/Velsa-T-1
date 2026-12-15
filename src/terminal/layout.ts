import type { Turn } from '../demo.js'
import { background } from './orb.js'
import type { Session } from './session.js'
import { fit, split, width, wrap } from './text.js'

export type OrbArea = { row: number; col: number; rows: number }
export type Screen = {
  lines: string[]
  cursor: { row: number; col: number }
  orb?: OrbArea
}

export function color(hex: string, bg = false) {
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return '\x1b[' + (bg ? 48 : 38) + ';2;' + rgb.join(';') + 'm'
}
const ink = color('ece9fa'),
  lilac = color('c8afff'),
  muted = color('a39eb8')
const border = color('695b87'),
  prompt = color('17161f', true),
  base = color(background, true)
const bright = '\x1b[1m',
  normal = '\x1b[22m',
  honey = color('ffc49e')
const pad = (text: string, size: number) => text + ' '.repeat(Math.max(0, size - width(text)))
const center = (text: string, size: number) =>
  ' '.repeat(Math.max(0, Math.floor((size - width(text)) / 2))) + text
function pair(left: string, right: string, size: number) {
  if (width(left) + width(right) + 2 > size) return left
  return pad(left, size - width(right)) + right
}

export function dimensions(cols: number) {
  const size = Math.min(104, cols - (cols >= 72 ? 8 : 4))
  return { size, left: Math.floor((cols - size) / 2), inputWidth: Math.max(2, size - 7) }
}

const added = color('95e6c1'),
  removed = color('ffaba8')

// Only rewrap text when a streamed reply or the terminal width changes.
// Keep work indicators outside this cache because they can change independently.
const textCache = new WeakMap<
  Turn,
  {
    cells: number
    user: string
    reply: string
    preview?: boolean
    heading: string[]
    body: string[]
  }
>()
function turnText(turn: Turn, cells: number) {
  const cached = textCache.get(turn)
  if (
    cached &&
    cached.cells === cells &&
    cached.user === turn.user &&
    cached.reply === turn.reply &&
    cached.preview === turn.preview
  )
    return cached
  const heading = wrap(turn.user, cells).map(
    (line) => prompt + lilac + '▏ ' + ink + pad(line, cells + 2) + base,
  )
  const body = turn.preview
    ? previewLines(turn.reply, cells)
    : wrap(turn.reply, cells).map((line) => '  ' + ink + line)
  const text = { cells, user: turn.user, reply: turn.reply, preview: turn.preview, heading, body }
  textCache.set(turn, text)
  return text
}

// Preserve every space at a quoted diff row's wrap boundary.
function previewLines(text: string, cells: number) {
  const rows: string[] = []
  for (const line of text.split('\n')) {
    const tint = line.startsWith('+ ') ? added : line.startsWith('− ') ? removed : undefined
    if (!tint) {
      for (const row of wrap(line, cells)) rows.push('  ' + ink + row)
      continue
    }
    let row = '',
      used = 0
    for (const ch of split(line)) {
      const w = width(ch)
      if (used + w > cells && row) {
        rows.push('  ' + tint + row)
        row = ''
        used = 0
      }
      row += ch
      used += w
    }
    rows.push('  ' + tint + row)
  }
  return rows
}

function conversation(turns: Turn[], size: number) {
  const lines: string[] = []
  const latest = turns.findLast((turn) => turn.work)?.work
  for (const turn of turns) {
    const { heading, body } = turnText(turn, size - 4)
    lines.push(...heading, '')
    const work = turn.work
    if (work) {
      const indicator = work.expanded ? '▾ ' : '▸ '
      const hint = work !== latest ? '' : work.expanded ? 'Tab to fold' : 'Tab to expand'
      lines.push(
        (work.warning ? honey : lilac) +
          pair(indicator + fit(work.summary, size - 2), muted + hint, size),
      )
      if (work.expanded) {
        for (const step of work.steps) {
          for (const line of wrap(step, size - 5)) lines.push(border + '  │ ' + muted + line)
        }
      }
      lines.push('')
    }
    lines.push(...body, '', '')
  }
  if (lines.length) lines.length -= 2
  return lines
}

function composer(view: Screen, state: Session, cols: number, rows: number) {
  const { left, size, inputWidth } = dimensions(cols)
  const hidden = state.live?.privateInput
  const { lines, caret } = hidden
    ? { lines: [''], caret: { row: 0, col: 0 } }
    : state.editor.layout(inputWidth)
  const used = Math.min(lines.length, Math.max(1, Math.min(5, rows - 13)))
  const start = Math.max(0, Math.min(caret.row - used + 1, lines.length - used))
  const statsRows = state.stats ? (state.live && rows >= 17 ? 2 : 1) : 0
  const top = rows - used - 4 - statsRows
  const margin = ' '.repeat(left)
  const rule = border + '─'.repeat(size - 2)
  view.lines[top] = margin + border + '╭' + rule + '╮'
  for (let i = 0; i < used; i++) {
    const hint =
      hidden || state.editor.value === ''
        ? muted +
          fit(
            hidden && state.editor.value
              ? 'Key entered · press Enter'
              : (state.live?.prompt ?? 'Ask Velsa to plan your morning'),
            inputWidth,
          )
        : ink + lines[start + i]!
    const arrow = i + start === 0 ? '❯ ' : '  '
    view.lines[top + 1 + i] =
      margin +
      border +
      '│' +
      prompt +
      lilac +
      ' ' +
      arrow +
      pad(hint, inputWidth + 2) +
      base +
      border +
      '│'
  }
  view.lines[top + used + 1] = margin + border + '╰' + rule + '╯'
  view.cursor = { row: top + 1 + caret.row - start, col: left + 4 + caret.col }
  const mode = state.mode === 'auto' ? 'Auto' : 'Emma'
  const connection =
    state.live?.provider === 'ChatGPT'
      ? state.live.model
        ? 'Using ChatGPT plan / ' + (state.live.replyModel ?? state.live.model).id
        : state.live.stage === 'choose'
          ? 'ChatGPT plan'
          : 'Connect ChatGPT'
      : state.live?.model
        ? 'OpenRouter / ' + state.live.model.id
        : state.live?.stage === 'choose'
          ? 'OpenRouter'
          : 'Connect OpenRouter'
  const live = state.live
  const billing = live?.usingPlan
    ? 'Plan'
    : live?.model && live.model.input + live.model.output === 0
      ? 'Free listing'
      : 'Paid'
  const caption = live?.local
    ? 'Velsa · Local'
    : live?.stage === 'ready' && !state.stats
      ? 'Velsa · ' + billing
      : connection
  const status =
    lilac +
    '● ' +
    (state.live
      ? fit(
          (state.live.autonomous ? 'Autonomous · ' : '') +
            (state.live.fullAccess ? 'Full Access · ' : '') +
            (state.live.emma
              ? 'Emma · '
              : state.live.emmaEnabled && !state.live.local && state.live.stage === 'ready'
                ? 'Emma paused · '
                : state.live.quick
                  ? 'Quick · '
                  : state.live.effort
                    ? state.live.effort + ' · '
                    : '') +
            caption,
          size - 6,
        )
      : mode + muted + '  ·  Offline demo')
  const shortcut = state.live?.committing
    ? 'Verifying save'
    : state.live?.awaitingEdit
      ? 'PgUp review · Esc cancel'
      : state.playing
        ? 'Esc stop'
        : state.scroll
          ? 'PgDn newer · Esc latest'
          : state.live && state.live.stage !== 'ready'
            ? state.live.stage === 'choose'
              ? '↑↓ choose   Enter select'
              : 'Enter to continue'
            : state.home && !state.menu
              ? 'Esc back to chat'
              : state.menu
                ? '↑↓ choose   Enter run   Esc close'
                : size >= 52
                  ? state.live
                    ? state.live.canUseEmma
                      ? 'F2 Emma   / commands'
                      : '/ commands'
                    : 'F2 mode    / commands'
                  : '/ commands'
  const info = state.notice || shortcut
  const footer =
    width(status) + width(info) + 4 <= size
      ? pair(status, muted + info, size - 2)
      : state.notice
        ? muted + fit(info, size - 2)
        : status
  view.lines[top + used + 2] = margin + ' ' + footer
  if (state.stats) {
    const detail =
      'Demo  ·  ' + state.turns.length + ' turns  ·  No model connected  ·  No API usage'
    const rows = state.live?.statsLines ?? [detail]
    for (let i = 0; i < statsRows; i++)
      view.lines[top + used + 3 + i] = margin + ' ' + muted + fit(rows[i]!, size - 2)
  }
  return top
}

function drawMenu(view: Screen, state: Session, top: number, cols: number) {
  const menu = state.menu!
  const { left, size } = dimensions(cols)
  const count = Math.min(6, top - 4)
  const start = Math.max(0, Math.min(state.selection - 2, menu.length - count))
  const margin = ' '.repeat(left)
  const first = top - Math.max(1, count) - 1
  view.lines[first - 1] =
    margin +
    muted +
    pair('  Commands', menu.length ? state.selection + 1 + ' / ' + menu.length + '  ' : '', size)
  if (!menu.length) view.lines[first] = margin + muted + '  No matches'
  menu.slice(start, start + count).forEach(([name, label], i) => {
    const active = start + i === state.selection
    const fill = active ? color('2b233d', true) : base
    const prefix = active ? '❯ ' : '  '
    const description = fit(label, size - 17)
    view.lines[first + i] =
      margin +
      fill +
      lilac +
      prefix +
      pad('/' + name, 14) +
      (active ? ink : muted) +
      pad(description, size - 16) +
      base
  })
  return first - 1
}

// All screen positions are zero based. Reserve the image rectangle exclusively
// for the orb. Only the terminal writer translates coordinates to ANSI.
export function layout(state: Session, cols: number, rows: number): Screen {
  const view: Screen = { lines: Array<string>(rows).fill(''), cursor: { row: 0, col: 0 } }
  if (cols < 36 || rows < 12) {
    if (rows > 0) view.lines[0] = lilac + fit('Velsa · resize to 36 × 12', Math.max(0, cols - 1))
    return view
  }
  const { left, size } = dimensions(cols)
  const top = composer(view, state, cols, rows)
  const bottom = state.menu ? drawMenu(view, state, top, cols) : top
  const margin = ' '.repeat(left)
  const title = lilac + bright + 'velsa' + normal
  const location =
    muted +
    (state.live
      ? state.live.playing
        ? 'Working'
        : state.live.stage === 'ready'
          ? (state.live.memory?.label ?? 'Chat')
          : 'Setup'
      : '~/workspace')
  const idle = state.home || !state.turns.length
  const compactRows = idle ? 0 : bottom >= 25 ? 5 : bottom >= 16 ? 4 : bottom >= 10 ? 3 : 0
  const indent = compactRows ? compactRows * 2 + 2 : 0
  view.lines[compactRows ? 1 + Math.floor(compactRows / 2) : 1] =
    margin + ' '.repeat(indent) + pair(title, location, size - indent)
  if (idle) {
    const height =
      bottom >= 27
        ? 15
        : bottom >= 18
          ? 12
          : bottom >= 15
            ? 9
            : bottom >= 12
              ? 6
              : bottom >= 9
                ? 3
                : 0
    const orbRow = Math.max(2, Math.floor((bottom - height - 2) / 2))
    if (height) view.orb = { row: orbRow, col: Math.floor(cols / 2) - height, rows: height }
    if (bottom >= 6) {
      const row = height ? orbRow + height + 1 : Math.floor(bottom / 2)
      view.lines[row] = ink + bright + center(fit(state.greeting, cols - 2), cols) + normal
      if (state.live?.memory && row + 1 < bottom) {
        const notice = state.live.memory.paused
          ? 'Memory paused · say “resume memory” to enable'
          : state.live.memory.fallback
            ? 'Session only · local storage unavailable'
            : state.live.local
              ? 'Local notes and memory · /help'
              : 'Relevant memories may go to the active model · /memory'
        view.lines[row + 1] = muted + center(fit(notice, cols - 2), cols)
      }
    }
    return view
  }
  if (compactRows) view.orb = { row: 1, col: left, rows: compactRows }
  const first = compactRows ? compactRows + 2 : 3
  const space = Math.max(0, bottom - first - 1)
  const transcript = conversation(state.turns, size)
  state.pageSize = Math.max(1, space - 1)
  const previousMax = state.maxScroll
  state.maxScroll = Math.max(0, transcript.length - space)
  if (state.scroll && state.playing && state.maxScroll > previousMax)
    state.scroll += state.maxScroll - previousMax
  state.scroll = Math.min(state.scroll, state.maxScroll)
  const from = state.maxScroll - state.scroll
  for (let i = 0; i < space && from + i < transcript.length; i++) {
    view.lines[first + i] = margin + transcript[from + i]
  }
  return view
}
