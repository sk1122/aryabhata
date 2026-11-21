/**
 * Per-turn context for the desk agent, rebuilt each turn and added after the
 * fixed system prompt so the prompt cache stays warm.
 * Blocks and token budgets: book 500, changes 800, focus 800, record 200.
 * Step 5 of the build order fills this in.
 */
export const BUDGETS = { book: 500, changes: 800, focus: 800, record: 200 } as const
