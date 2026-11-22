/** Shared number and time formatting, so widgets and agent text agree exactly. */

/** A prediction-market price in cents, the way traders read it: 0.982 → "98.2¢". */
export const price = (value: number | undefined) => (value === undefined ? "—" : `${(value * 100).toFixed(1)}¢`)

export const cents = (value: number | undefined) => (value === undefined ? "—" : `${(value * 100).toFixed(1)}¢`)

export const usd = (value: number | undefined) =>
  value === undefined
    ? "—"
    : `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const signedUsd = (value: number | undefined) => (value === undefined ? "—" : `${value >= 0 ? "+" : ""}${usd(value)}`)

export const shares = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 })

/** Probability-point change, e.g. +6.0 pts. */
export const points = (value: number) => `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)} pts`

/** "14:02 UTC" today, otherwise "Nov 21 14:02 UTC". */
export function asOf(value: Date | string, now = new Date()) {
  const date = typeof value === "string" ? new Date(value) : value
  const time = `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} UTC`
  const sameDay = date.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)
  return sameDay ? time : `${date.toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} ${time}`
}
