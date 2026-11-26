import { bank } from "./bank"
import { capacity } from "./capacity"
import { commodity } from "./commodity"
import { general } from "./general"
import { insurer } from "./insurer"
import { pipeline } from "./pipeline"
import { recurring } from "./recurring"
import { regulated } from "./regulated"
import { reit } from "./reit"
import { units } from "./units"
import type { PackDefinition } from "./types"

/** Every pack, by id. General is first: it is the pack a company gets when nothing else applies. */
export const PACKS: Record<string, PackDefinition> = { general, capacity, bank, insurer, reit, regulated, recurring, units, commodity, pipeline }
export const PACK_LIST = Object.values(PACKS)
export const PACK_IDS = Object.keys(PACKS)
export const PACK_LABEL: Record<string, string> = Object.fromEntries(PACK_LIST.map((pack) => [pack.id, pack.label]))

/** Every pack's own reported lines, so the statements read them all. */
export function packLines() {
  return Object.assign({}, ...PACK_LIST.map((pack) => pack.lines))
}

export function definitionOf(id: string): PackDefinition {
  return PACKS[id] ?? general
}
