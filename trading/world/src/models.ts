import type { Database } from "bun:sqlite"

/**
 * Company models: one row per version, never overwritten, so any change can be undone and every past
 * forecast can be scored. What the assumptions and outputs hold is the model's business (functions/model.ts);
 * here they are stored as JSON.
 */
export interface ModelVersion {
  version: number
  at: string
  author: "desk" | "trader" | "undo"
  summary: string
  assumptions: unknown
  outputs: unknown
  /** For an undo: the version whose assumptions it brought back (0 for the empty model). */
  restored?: number
}

interface Row {
  version: number
  at: number
  author: ModelVersion["author"]
  summary: string
  assumptions: string
  outputs: string
  restored: number | null
}

export class Models {
  constructor(
    private readonly db: Database,
    private readonly now: () => Date,
  ) {}

  /** Oldest first. */
  versions(ticker: string): ModelVersion[] {
    return this.db
      .query<Row, [string]>("select version, at, author, summary, assumptions, outputs, restored from model_version where ticker = ? order by version")
      .all(ticker)
      .map((row) => ({
        version: row.version,
        at: new Date(row.at).toISOString(),
        author: row.author,
        summary: row.summary,
        assumptions: JSON.parse(row.assumptions),
        outputs: JSON.parse(row.outputs),
        restored: row.restored ?? undefined,
      }))
  }

  /** Adds the next version. */
  save(ticker: string, version: Omit<ModelVersion, "version" | "at">): number {
    const next = (this.db.query<{ last: number | null }, [string]>("select max(version) as last from model_version where ticker = ?").get(ticker)?.last ?? 0) + 1
    this.db
      .query("insert into model_version (ticker, version, at, author, summary, assumptions, outputs, restored) values (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(ticker, next, this.now().getTime(), version.author, version.summary, JSON.stringify(version.assumptions), JSON.stringify(version.outputs), version.restored ?? null)
    return next
  }

  /** The chat a company's page talks in, so the desk knows which company it is about. */
  link(sessionID: string, ticker: string) {
    this.db.query("insert or replace into company_chat (session_id, ticker) values (?, ?)").run(sessionID, ticker)
  }

  companyOf(sessionID: string): string | undefined {
    return this.db.query<{ ticker: string }, [string]>("select ticker from company_chat where session_id = ?").get(sessionID)?.ticker
  }

  /** The pack the trader or desk chose for a company; undefined when none was chosen. */
  pack(ticker: string): ModelPack | undefined {
    return this.db.query<{ pack: ModelPack }, [string]>("select pack from company_pack where ticker = ?").get(ticker)?.pack
  }

  setPack(ticker: string, pack: ModelPack) {
    this.db.query("insert or replace into company_pack (ticker, pack) values (?, ?)").run(ticker, pack)
  }

  /** Reported segment revenue, one row per segment and quarter, in dollars. */
  facts(ticker: string): StoredFact[] {
    return this.db
      .query<StoredFactRow, [string]>("select segment, quarter, value, source from company_fact where ticker = ? order by quarter, segment")
      .all(ticker)
      .map((row) => ({ segment: row.segment, quarter: row.quarter, value: row.value, source: row.source }))
  }

  /** Saves facts, replacing any recorded for the same segment and quarter. */
  setFacts(ticker: string, facts: StoredFact[]) {
    const at = this.now().getTime()
    const upsert = this.db.query("insert or replace into company_fact (ticker, segment, quarter, value, source, at) values (?, ?, ?, ?, ?, ?)")
    this.db.transaction(() => facts.forEach((fact) => upsert.run(ticker, fact.segment, fact.quarter, fact.value, fact.source, at)))()
  }
}

/** A pack's id, such as "general" or "capacity": the packs are listed in functions/src/packs. */
export type ModelPack = string

export interface StoredFact {
  segment: string
  /** "2026-08" */
  quarter: string
  /** Dollars. */
  value: number
  /** The address of the filing or release it was read from. */
  source: string
}

interface StoredFactRow {
  segment: string
  quarter: string
  value: number
  source: string
}
