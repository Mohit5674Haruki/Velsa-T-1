import { color, type Screen, type OrbArea } from './layout.js'
import { background, frameAt, orbFps, OrbFrames, orbPixels, palettes, type Mode } from './orb.js'

const reset = '\x1b[0m'
const paper = color(background, true)
export const enterScreen = '\x1b[?1049h\x1b[?7l\x1b[?2004h\x1b[?1006h\x1b[?1000h'
export const leaveScreen = reset + '\x1b[?1000l\x1b[?1006l\x1b[?25h\x1b[?2004l\x1b[?7h\x1b[?1049l'
const at = (row: number, col: number) => '\x1b[' + (row + 1) + ';' + (col + 1) + 'H'

function sameArea(a?: OrbArea, b?: OrbArea) {
  return a?.col === b?.col && a?.row === b?.row && a?.rows === b?.rows
}

function textOrb(area: OrbArea, mode: Mode, frame: number, fps: number) {
  const size = area.rows * 2
  const pixels = orbPixels(size, mode, frame, fps)
  const palette = palettes[mode]
  let result = ''
  for (let y = 0; y < size; y += 2) {
    result += at(area.row + y / 2, area.col)
    for (let x = 0; x < size; x++) {
      const upper = palette[pixels[y * size + x]!]!
      const lower = palette[pixels[(y + 1) * size + x]!]!
      result += color(upper) + color(lower, true) + '▀'
    }
  }
  return result
}

export class Painter {
  private readonly cache: OrbFrames
  private previous?: Screen
  private previousMode?: Mode
  private frame = 0
  private startedAt: number | undefined
  constructor(
    readonly graphics: boolean,
    private readonly fps = orbFps,
  ) {
    this.cache = new OrbFrames(fps)
  }

  private image(view: Screen, mode: Mode) {
    const area = view.orb
    if (!area) return ''
    if (!this.graphics) return textOrb(area, mode, this.frame, this.fps)
    return at(area.row, area.col) + this.cache.get(area.rows, mode, this.frame)
  }

  private packet(body: string, view: Screen) {
    if (!body) return ''
    const { row, col } = view.cursor
    return '\x1b[?25l' + body + reset + at(row, col) + '\x1b[?25h'
  }

  animate(now = performance.now()) {
    if (!this.previous?.orb || !this.previousMode) return ''
    this.startedAt ??= now - ((this.frame + 1) * 1000) / this.fps
    const next = frameAt(now - this.startedAt, this.fps)
    if (this.frame === next) return ''
    this.frame = next
    return this.packet(this.image(this.previous, this.previousMode), this.previous)
  }

  pause() {
    this.startedAt = undefined
  }

  draw(view: Screen, mode: Mode, resize = false) {
    const prev = this.previous
    const refresh = resize || !prev || !sameArea(prev.orb, view.orb)
    let needImage = refresh || this.previousMode !== mode
    let body = refresh ? reset + paper + '\x1b[2J' : ''
    view.lines.forEach((line, i) => {
      if (!refresh && prev?.lines[i] === line) return
      body += at(i, 0) + reset + paper + '\x1b[2K' + line
      if (view.orb && i >= view.orb.row && i < view.orb.row + view.orb.rows) needImage = true
    })
    this.previous = view
    this.previousMode = mode
    if (needImage) body += this.image(view, mode)
    if (
      !body &&
      prev &&
      (prev.cursor.row !== view.cursor.row || prev.cursor.col !== view.cursor.col)
    ) {
      return at(view.cursor.row, view.cursor.col)
    }
    return this.packet(body, view)
  }
}

// Coalesce superseded updates while a terminal write is outstanding. Rendering
// a frame changes the diff baseline, so only compute packets we will send.
export class Output {
  private busy = false
  private dirty = false
  private resized = false
  private closed = false
  constructor(
    private write: (data: string, done: () => void) => void,
    private render: (resize: boolean) => string,
    private animate: () => string,
  ) {}
  update(resize = false) {
    this.dirty = true
    this.resized ||= resize
    this.flush()
  }
  tick() {
    if (!this.busy && !this.closed) this.send(this.animate())
  }
  close() {
    this.closed = true
  }
  private flush() {
    if (this.busy || this.closed || !this.dirty) return
    const packet = this.render(this.resized)
    this.resized = false
    this.dirty = false
    this.send(packet)
  }
  private send(packet: string) {
    if (!packet) return
    this.busy = true
    this.write(packet, () => {
      this.busy = false
      this.flush()
    })
  }
}
