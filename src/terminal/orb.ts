import { sixel } from './sixel.js'

export const background = '0c0c10'
export type Mode = 'auto' | 'emma'
export const orbFps = 30
const cycleMs = 6000
const framesPerCycle = (fps: number) => (cycleMs / 1000) * fps
export function frameAt(elapsedMs: number, fps = orbFps) {
  const frameCount = framesPerCycle(fps)
  return Math.floor(((elapsedMs % cycleMs) * frameCount) / cycleMs + 1e-7) % frameCount
}

// Palette indices run from the dark glass edge to the white crest.
export const palettes = {
  auto: [
    background,
    '352163',
    '49328a',
    '6248af',
    '7858d8',
    '936ff1',
    'b094ff',
    'c8acff',
    'ddd0ff',
    'e5eaff',
    'fffaff',
    '9abaff',
    'bdefff',
  ],
  emma: [
    background,
    '280e49',
    '3b106f',
    '521795',
    '7221c1',
    '9334ec',
    'ad54ff',
    'c975ff',
    'df9aff',
    'f6caff',
    'fff4ff',
    '8b78ff',
    'cdc0ff',
  ],
}

const { sin, cos, sqrt, PI, round, abs } = Math

// Each crest advances in whole sprite pixels. The disk itself stays still.
function sprite(n: number, mode: Mode, t: number) {
  const pixels = new Uint8Array(n * n)
  const radius = n / 2
  const compact = n <= 10
  const night = mode === 'emma'
  const phase = night ? 2 * t : t
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5 - radius) / radius
    const arc = sqrt(1 - x * x)
    const far = round(radius * (0.79 - 0.19 * x + 0.16 * sin(4 * x + t)))
    // On a few rows, keep the dip visible even when the wave changes direction.
    const crest = compact
      ? Math.max(
          i >= n - 2 ? radius - 1 : radius,
          round(
            radius *
              (1.03 -
                0.25 * x +
                0.21 * cos(3.6 * x + 0.8 * sin(phase)) +
                0.08 * sin(phase + 3 * x)),
          ),
        )
      : round(radius * (1.04 - 0.23 * x + 0.2 * sin(3.8 * x - phase) + 0.055 * cos(6 * x + t)))
    const front = round(radius * (1.36 - 0.14 * x + 0.16 * cos(4 * x + phase)))
    for (let j = 0; j < n; j++) {
      const y = (j + 0.5 - radius) / radius
      const dist = sqrt(x * x + y * y)
      if (dist > 1) continue
      const edge = (1 - dist) * radius
      const shine = -0.62 * x - 0.78 * y
      const glow = 1 - (x + 0.34) ** 2 - (y + 0.34) ** 2
      const d = j - crest
      let ink = 2 + Math.max(0, round(3 * glow + 0.4 * sin(t + x * 3))) - (night ? 1 : 0)
      if (compact) {
        if (d === -1) ink = 5
        if (d === 0) ink = 10
        if (d === 1) ink = sin(phase + 4 * x) > 0 ? 12 : 11
        if (d >= 2) ink = edge < 1.5 ? 2 : 5
      } else {
        if (j >= far) ink = j === far ? 7 : 5
        if (d >= 0) ink = d === 0 ? 10 : d === 1 ? 9 : d < radius * 0.32 ? 7 : 6
        else if (d === -1) ink = 8
        if (j >= front && d > 1) ink = j === front ? 12 : j === front + 1 ? 11 : 4 + round(arc)
        if (y > 0.55 && edge < radius * 0.32 && edge >= 1.5) ink = 3 + round((edge / radius) * 6)
      }
      // Cut a dark inner bevel and a bright stepped rim into the glass.
      if (edge < 1.65 && n >= 16 && abs(d) > 1) ink = shine > 0.5 ? 7 : 2
      if (edge < 0.78) ink = shine > 0.35 ? 9 : shine < -0.55 ? 5 : 6
      if (edge >= 0.78 && edge < 1.18 && n >= 20 && shine > 0.76) ink = 10
      if (n >= 16 && y < -0.36 && x < -0.1 && edge > 1.6 && edge < 2.8 && shine > 0.91) ink = 10
      pixels[j * n + i] = ink
    }
  }
  // A small four-point glint and pinpricks of light, all inside the outline.
  function glint(u: number, v: number, offset: number, large = false) {
    const cx = round((n - 1) * u),
      cy = round((n - 1) * v)
    const light = cos(phase + offset)
    const span = large && n >= 16 ? (light > 0.68 && n >= 26 ? 2 : 1) : 0
    for (let k = -span; k <= span; k++) {
      const shade =
        k === 0 ? (large || light > 0.25 ? 10 : light > -0.45 ? 8 : 6) : light > 0.15 ? 10 : 8
      pixels[cy * n + cx + k] = shade
      pixels[(cy + k) * n + cx] = shade
    }
  }
  if (compact) {
    const center = round(0.62 * (n - 1)) + n * round(0.23 * (n - 1))
    pixels[center] = 10
    if (n === 10) {
      const shade = 8 + round(cos(phase))
      for (const step of [-n, -1, 1, n]) pixels[center + step] = shade
    }
  }
  if (n >= 12) {
    glint(0.62, 0.23, 0, true)
    glint(0.42, 0.31, 2)
    glint(0.76, 0.34, 4)
    glint(0.32, 0.73, 1.1)
    if (n >= 26) glint(0.7, 0.67, 3.4, true)
  }
  return pixels
}

// Draw on a small grid first, then scale by an integer without smoothing.
// Text mode already has one pixel per half-cell.
export function orbPixels(size: number, mode: Mode, frame: number, fps = orbFps) {
  const grid = size >= 120 && size % 30 === 0 ? 30 : size >= 60 && size % 20 === 0 ? 20 : size
  const art = sprite(grid, mode, (frame * 2 * PI) / framesPerCycle(fps))
  if (grid === size) return art
  const scale = size / grid
  const pixels = new Uint8Array(size * size)
  for (let y = 0; y < grid; y++) {
    const start = y * scale * size
    for (let x = 0; x < grid; x++) {
      const left = start + x * scale
      pixels.fill(art[y * grid + x]!, left, left + scale)
    }
    for (let row = 1; row < scale; row++) pixels.copyWithin(start + row * size, start, start + size)
  }
  return pixels
}

// Windows Terminal uses a virtual 10 x 20 pixel cell for Sixel images.
export class OrbFrames {
  private readonly frames = new Map<string, string>()
  constructor(private readonly fps = orbFps) {}

  get(rows: number, mode: Mode, frame: number) {
    const key = rows + '-' + mode + '-' + frame
    const cached = this.frames.get(key)
    if (cached) return cached
    const size = rows * 20
    const data = sixel(size, orbPixels(size, mode, frame, this.fps), palettes[mode])
    if (this.frames.size >= framesPerCycle(this.fps) * 2)
      this.frames.delete(this.frames.keys().next().value!)
    this.frames.set(key, data)
    return data
  }
}
