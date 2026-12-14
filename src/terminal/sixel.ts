// A Sixel band stores six pixels vertically in each printable character.
// Send one run-length encoded bit plane per colour used in that band.
export function sixel(size: number, pixels: Uint8Array, palette: readonly string[]): string {
  const registers = palette.map((color, index) => {
    const channel = (i: number) => Math.round((parseInt(color.slice(i, i + 2), 16) * 100) / 255)
    return '#' + index + ';2;' + [channel(0), channel(2), channel(4)].join(';')
  })
  const result = ['\x1bP7;1q"1;1;' + size + ';' + size, ...registers]
  const planes = new Uint8Array(size * palette.length)
  const end = new Uint16Array(palette.length)
  for (let y = 0; y < size; y += 6) {
    planes.fill(0)
    end.fill(0)
    for (let dy = 0; dy < 6 && y + dy < size; dy++) {
      for (let x = 0; x < size; x++) {
        const color = pixels[(y + dy) * size + x]!
        const offset = color * size + x
        planes[offset] = planes[offset]! | (1 << dy)
        if (end[color]! <= x) end[color] = x + 1
      }
    }
    if (y > 0) result.push('-')
    let first = true
    for (let color = 0; color < end.length; color++) {
      const limit = end[color]!
      if (limit === 0) continue
      result.push((first ? '#' : '$#') + color)
      first = false
      const base = color * size
      for (let x = 0; x < limit;) {
        const mask = planes[base + x]!
        const start = x++
        while (x < limit && planes[base + x] === mask) x++
        const count = x - start
        const char = String.fromCharCode(63 + mask)
        result.push(count > 3 ? '!' + count + char : char.repeat(count))
      }
    }
  }
  result.push('\x1b\\')
  return result.join('')
}
