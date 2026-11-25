import type { Cell, DataTable } from "./data"

/**
 * A JSON or CSV address an agent found, kept as a table the analyst can load: the whole series goes to Python, never
 * retyped through a prompt. Only agents that read the web may call it; the analyst only ever sees the file.
 */
export async function readWebData(request: { url: string; item?: string }, env: { fetch?: Fetch; now?: Date } = {}): Promise<DataTable> {
  const response = await follow(request.url, env.fetch ?? fetch)
  if (!response.ok) throw new Error(`${new URL(request.url).host} answered ${response.status}`)
  const body = await response.text()
  if (body.length > MAX) throw new Error("that file is over 10 MB; find a narrower address")
  if (/^\s*<(!doctype|html)/i.test(body)) throw new Error("that is a web page, not data: give the address of the JSON or CSV behind it")
  const found = /^\s*[[{]/.test(body) ? fromJson(body, request.item) : fromCsv(body)
  if (!found.rows.length) throw new Error("there are no rows of data there")
  const cut = found.rows.some((row) => row.some((cell) => typeof cell === "string" && cell.length > TEXT))
  return {
    title: `Data from ${new URL(request.url).host}${found.at ? `, ${found.at}` : ""}`,
    source: request.url,
    columns: found.columns,
    // The analyst can run code, so it gets figures, dates and labels, never a page's prose.
    rows: found.rows.map((row) => row.map((cell) => (typeof cell === "string" ? cell.replace(/\s+/g, " ").slice(0, TEXT) : cell))),
    fetchedAt: env.now ?? new Date(),
    notes: [
      "Not a source we know: check what each column means, its units and its time zone, and whether the last row is final.",
      ...found.others.length ? [`Also there, by item: ${found.others.join(", ")}.`] : [],
      ...cut ? [`Text longer than ${TEXT} characters is cut.`] : [],
    ],
  }
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>
const MAX = 10_000_000
const TEXT = 60

interface Found {
  at: string
  columns: string[]
  rows: Cell[][]
}

/** Each redirect is checked as the first address was: a public page must not lead to a machine on this network. */
async function follow(url: string, fetch: Fetch, left = 5): Promise<Response> {
  const target = new URL(url)
  if (target.protocol !== "https:") throw new Error("give an https address")
  if (/^[\d.]+$|[[\]]|^localhost$|\.(localhost|local|internal|test)$/.test(target.hostname) || !target.hostname.includes(".")) throw new Error("only public addresses can be read")
  const response = await fetch(target.href, { redirect: "manual", signal: AbortSignal.timeout(30_000) })
  const next = response.headers.get("location")
  if (response.status < 300 || response.status >= 400 || !next) return response
  if (!left) throw new Error("that address redirects too many times")
  return follow(new URL(next, target).href, fetch, left - 1)
}

function fromJson(body: string, item?: string) {
  const tables = tablesIn(JSON.parse(body)).toSorted((a, b) => b.rows.length - a.rows.length)
  const picked = item ? tables.find((t) => t.at === item) : tables[0]
  if (!picked) throw new Error(item ? `nothing at ${item}; there is ${tables.map((t) => t.at || "(top)").join(", ") || "no table"}` : "there is no list of rows in that JSON")
  return { ...picked, others: tables.filter((t) => t !== picked && t.at).slice(0, 10).map((t) => `${t.at} (${t.rows.length} rows)`) }
}

/** Every list of records, list of rows and set of equal-length columns in the JSON, with where it is. */
function tablesIn(value: unknown, at = "", depth = 0): Found[] {
  if (depth > 6) return []
  if (Array.isArray(value)) {
    if (!value.length) return []
    if (value.every(isRecord)) {
      const flat = value.map((v) => flatten(v))
      const columns = [...new Set(flat.flatMap((f) => Object.keys(f)))]
      return [{ at, columns, rows: flat.map((f) => columns.map((c) => f[c] ?? null)) }]
    }
    if (value.every((v) => Array.isArray(v) && v.every(isCell))) {
      const rows = value as Cell[][]
      const width = rows.reduce((n, r) => Math.max(n, r.length), 0)
      return [{ at, columns: Array.from({ length: width }, (_, i) => `column_${i + 1}`), rows: rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? null)) }]
    }
    if (value.length > 1 && value.every(isCell)) return [{ at, columns: ["value"], rows: (value as Cell[]).map((v) => [v]) }]
    return value.flatMap((v, i) => tablesIn(v, `${at}[${i}]`, depth + 1))
  }
  if (!isRecord(value)) return []
  const entries = Object.entries(value)
  const lists = entries.filter((e): e is [string, Cell[]] => Array.isArray(e[1]) && e[1].length > 1 && e[1].every(isCell))
  const columns = lists.filter((e) => e[1].length === lists[0]![1].length)
  if (columns.length > 1) {
    const rest = entries.filter((e) => !columns.some((c) => c[0] === e[0]))
    return [{ at, columns: columns.map((c) => c[0]), rows: columns[0]![1].map((_, i) => columns.map((c) => c[1][i]!)) }, ...rest.flatMap(([k, v]) => tablesIn(v, at ? `${at}.${k}` : k, depth + 1))]
  }
  return entries.flatMap(([k, v]) => tablesIn(v, at ? `${at}.${k}` : k, depth + 1))
}

function flatten(value: Record<string, unknown>, prefix = ""): Record<string, Cell> {
  return Object.assign(
    {},
    ...Object.entries(value).map(([k, v]) => {
      if (isCell(v)) return { [prefix + k]: typeof v === "boolean" ? String(v) : v }
      return isRecord(v) ? flatten(v, `${prefix}${k}.`) : {}
    }),
  )
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const isCell = (v: unknown) => v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean"

function fromCsv(body: string) {
  const first = body.slice(0, body.indexOf("\n") + 1 || body.length)
  const mark = [",", "\t", ";"].toSorted((a, b) => first.split(b).length - first.split(a).length)[0]!
  const lines = splitCsv(body.replace(/^﻿/, ""), mark).filter((row) => row.some((cell) => cell !== ""))
  const columns = lines[0] ?? []
  if (columns.length < 2) throw new Error("that is neither JSON nor a CSV table")
  return {
    at: "",
    columns,
    rows: lines.slice(1).map((row) => columns.map((_, i): Cell => (row[i] === undefined || row[i] === "" ? null : row[i].trim() !== "" && String(Number(row[i])) === row[i].trim() ? Number(row[i]) : row[i]))),
    others: [] as string[],
  }
}

/** Quoted cells may hold the separator, line breaks and doubled quotes. */
function splitCsv(body: string, mark: string) {
  const cells = body.matchAll(new RegExp(`(?:"((?:[^"]|"")*)"|([^${mark}\\r\\n]*))(${mark}|\\r?\\n|$)`, "g"))
  const rows: string[][] = [[]]
  for (const cell of cells) {
    if (cell[0] === "" && cell.index === body.length) break
    rows.at(-1)!.push(cell[1] !== undefined ? cell[1].replaceAll('""', '"') : cell[2]!)
    if (cell[3] !== mark) rows.push([])
  }
  return rows
}
