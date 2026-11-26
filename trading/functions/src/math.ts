import type { BookLevel } from "@aryabhata/venue-sdk"

/** The cost of filling `size` shares against one side of a book, best price first. */
export function fill(levels: BookLevel[], size: number) {
  const taken = levels.reduce(
    (acc, level) => {
      const take = Math.min(level.size, size - acc.filled)
      return take > 0 ? { filled: acc.filled + take, cost: acc.cost + take * level.price, worst: level.price } : acc
    },
    { filled: 0, cost: 0, worst: undefined as number | undefined },
  )
  return {
    filled: taken.filled,
    complete: taken.filled >= size,
    avgPrice: taken.filled > 0 ? taken.cost / taken.filled : undefined,
    worstPrice: taken.worst,
    costUsd: taken.cost,
  }
}

/** The shares resting on one side no further than `reach` from its best price, and what they cost in dollars. */
export function within(levels: BookLevel[], reach: number) {
  const best = levels[0]?.price ?? 0
  return levels
    .filter((level) => Math.abs(level.price - best) <= reach + 1e-9)
    .reduce((sum, level) => ({ shares: sum.shares + level.size, usd: sum.usd + level.size * level.price }), { shares: 0, usd: 0 })
}

/** Keeps at most `max` points, evenly spaced, always including the last. */
export function downsample<T>(points: T[], max: number) {
  if (points.length <= max) return points
  const step = (points.length - 1) / (max - 1)
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]!)
}

/**
 * Plots a series as a line of Braille dots: each character cell holds a 2x4 grid,
 * so a `width` x `height` cell chart has 2*width x 4*height dots. Returns one
 * string per row, top first. `min`/`max` default to the series range.
 */
export function brailleChart(values: number[], width: number, height: number, range?: { min: number; max: number }) {
  const dotsX = width * 2
  const dotsY = height * 4
  const grid = Array.from({ length: height }, () => new Array<number>(width).fill(0))
  if (values.length === 0) return grid.map((row) => row.map(() => " ").join(""))
  const min = range?.min ?? Math.min(...values)
  const max = range?.max ?? Math.max(...values)
  const span = max - min || 1
  const ys = Array.from({ length: dotsX }, (_, x) => {
    const value = values[Math.round((x / Math.max(dotsX - 1, 1)) * (values.length - 1))]!
    return Math.round(((max - value) / span) * (dotsY - 1))
  })
  // Connect consecutive points vertically so steep moves stay visible.
  ys.forEach((y, x) => {
    const previous = ys[x - 1] ?? y
    for (let dot = Math.min(previous, y); dot <= Math.max(previous, y); dot++) set(grid, x, dot)
  })
  return grid.map((row) => row.map((bits) => String.fromCodePoint(0x2800 + bits)).join(""))
}

/**
 * Like brailleChart, but every column is filled from the line down to the bottom,
 * so the chart reads as a solid area with no gaps between points.
 */
export function brailleArea(values: number[], width: number, height: number, range?: { min: number; max: number }) {
  const dotsX = width * 2
  const dotsY = height * 4
  const grid = Array.from({ length: height }, () => new Array<number>(width).fill(0))
  if (values.length === 0) return grid.map((row) => row.map(() => " ").join(""))
  const min = range?.min ?? Math.min(...values)
  const max = range?.max ?? Math.max(...values)
  const span = max - min || 1
  for (let x = 0; x < dotsX; x++) {
    const value = values[Math.round((x / Math.max(dotsX - 1, 1)) * (values.length - 1))]!
    // A flat series sits in the middle rather than on the floor.
    const top = max === min ? Math.floor(dotsY / 2) : Math.round(((max - value) / span) * (dotsY - 1))
    for (let y = top; y < dotsY; y++) set(grid, x, y)
  }
  return grid.map((row) => row.map((bits) => String.fromCodePoint(0x2800 + bits)).join(""))
}

/**
 * A solid area chart in block characters: one column per cell, eight levels per
 * cell from ▁ to █, so the fill reads as one shape with no dot texture.
 */
export function blockArea(values: number[], width: number, height: number, range?: { min: number; max: number }) {
  if (values.length === 0) return Array.from({ length: height }, () => " ".repeat(width))
  const min = range?.min ?? Math.min(...values)
  const max = range?.max ?? Math.max(...values)
  const span = max - min || 1
  const levels = Array.from({ length: width }, (_, x) => {
    const value = values[Math.round((x / Math.max(width - 1, 1)) * (values.length - 1))]!
    const fraction = max === min ? 0.5 : (value - min) / span
    return Math.max(1, Math.round(fraction * height * 8))
  })
  return Array.from({ length: height }, (_, row) => {
    const floor = (height - 1 - row) * 8
    return levels.map((level) => BLOCKS[Math.min(8, Math.max(0, level - floor))]).join("")
  })
}

const BLOCKS = [" ", "▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"]

/** `count` evenly spaced labels along a time axis, as text positions within `width` columns. */
export function timeTicks(times: Date[], width: number, count: number, format: (date: Date) => string) {
  if (times.length === 0 || width <= 0) return ""
  const line = new Array<string>(width).fill(" ")
  for (let i = 0; i < count; i++) {
    const fraction = count === 1 ? 0 : i / (count - 1)
    const label = format(times[Math.round(fraction * (times.length - 1))]!)
    const start = Math.min(Math.max(0, Math.round(fraction * width) - Math.round(fraction * label.length)), width - label.length)
    for (let c = 0; c < label.length && start + c < width; c++) line[start + c] = label[c]!
  }
  return line.join("")
}

// Braille dot bits by [column][row within the cell].
const DOTS = [
  [0x01, 0x02, 0x04, 0x40],
  [0x08, 0x10, 0x20, 0x80],
]

function set(grid: number[][], x: number, y: number) {
  const row = grid[Math.floor(y / 4)]
  if (!row) return
  row[Math.floor(x / 2)]! |= DOTS[x % 2]![y % 4]!
}
