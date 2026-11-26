export interface Choice {
  readonly providerID: string
  readonly id: string
  readonly name: string
}

/** What the desk is told about the subagent tool's model, in place of the engine's "look it up" it can't do. */
export const MODEL_PARAMETER =
  'Only when the trader names a model for the agents: their own words for it, such as "haiku" or "sonnet 5". Never write a provider or an ID they did not say. Otherwise leave it out, and the agent runs on this chat\'s model unless the settings give it another.'

/**
 * A model named in plain words for a helper agent ("haiku", "claude-agent sonnet#high"), as the exact
 * "provider/model" the engine takes. It stays on the chat's own provider unless the words begin with another
 * one: a helper must not move to a different bill on a guess. When the words don't settle on one model, the
 * answer is the ones to choose from.
 */
export function matchModel(asked: string, models: readonly Choice[], own?: string): { model: string } | { choices: string[] } {
  const [wanted = "", variant] = asked.trim().split("#")
  const ref = (m: Choice) => `${m.providerID}/${m.id}`
  const found = (m: Choice) => ({ model: variant ? `${ref(m)}#${variant}` : ref(m) })
  const exact = models.find((m) => ref(m) === wanted)
  if (exact) return found(exact)
  const plain = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `
  const words = plain(wanted).split(" ").filter(Boolean)
  const about = (m: Choice) => plain(`${ref(m)} ${m.name}`)
  // The words in the order given first, so "haiku 5.5" is not also "haiku 4.5"; then in any order.
  const inOrder = words.length ? models.filter((m) => about(m).includes(plain(wanted))) : []
  const named = inOrder.length || !words.length ? inOrder : models.filter((m) => words.every((word) => about(m).includes(` ${word}`)))
  const here = named.filter((m) => m.providerID === own)
  const fits = here.length ? here : named.filter((m) => !own || plain(wanted).startsWith(plain(m.providerID)))
  const same = fits.filter((m) => plain(m.id) === plain(wanted))
  const only = same.length === 1 ? same[0] : fits.length === 1 ? fits[0] : undefined
  if (only) return found(only)
  const offered = fits.length ? fits : [...models.filter((m) => m.providerID === own).slice(0, 8), ...named.slice(0, 4)]
  return { choices: offered.map(ref).slice(0, 12) }
}
