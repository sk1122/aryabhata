/**
 * World model: instruments, quotes, positions, fills, events, theses, claims,
 * forecasts (append-only), evidence and resolutions, stored in world.db (SQLite),
 * separate from the engine's own database. Venue data is refreshed on read when
 * older than its freshness limit.
 *
 * Step 2 of the build order fills this in.
 */
export const FRESHNESS_MS = {
  quote: 30_000,
  position: 120_000,
  instrument: 3_600_000,
} as const
