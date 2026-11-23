/**
 * Belief-update maths for the causal map, ported from sozu-backend's `@sozu/bayes-core`
 * (layers 0, 1, 2 and 4) and graph-core's path search. Everything is in log-odds; `sigmoid` and
 * `logit` are the only conversions. The constants are sozu's provisional values, kept the same so
 * the two systems stay comparable until they are calibrated.
 *
 * q(node) = sigmoid(prior + Σ contributions), where each contribution is one piece of information
 * (an evidence item, or the desk's judgement at a node) reaching the node directly or along a path.
 * Information reaching a node by several routes counts once, at its strongest route.
 */

export const PROB_EPSILON = 1e-9
/** Every two extra hops halve a propagated shock. */
export const HOPS_HALF_LIFE = 2
/** Paths whose decay falls below this are not searched. */
export const DEPTH_CUTOFF_EPSILON = 0.01
/** Ambient evidence fades over this window before a market resolves. */
export const HORIZON_WINDOW_DAYS = 30
/** Evidence loses half its weight every week. */
export const AGE_HALF_LIFE_DAYS = 7

export const clampProb = (p: number) => Math.min(1 - PROB_EPSILON, Math.max(PROB_EPSILON, p))
export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
export const logit = (p: number) => Math.log(clampProb(p) / (1 - clampProb(p)))

/** (2·pTrue − 1)·logLR: full strength when the report is surely accurate, nothing at a coin flip. */
export const softLogLR = (pTrue: number, logLr: number) => (2 * clampProb(pTrue) - 1) * logLr

export const ageDecay = (ageDays: number) => Math.exp((-Math.LN2 * Math.max(0, ageDays)) / AGE_HALF_LIFE_DAYS)

/** Background evidence matters less as resolution nears; evidence that decides the market does not fade. */
export function ttrDecay(resolutive: boolean, daysToResolution: number | undefined) {
  if (resolutive || daysToResolution === undefined) return 1
  return Math.min(1, Math.max(0, daysToResolution / HORIZON_WINDOW_DAYS))
}

export const depthDecay = (hops: number) => Math.exp((-Math.LN2 * (hops - 1)) / HOPS_HALF_LIFE)
export const maxUsefulDepth = () => Math.ceil(1 + HOPS_HALF_LIFE * Math.log2(1 / DEPTH_CUTOFF_EPSILON))

/** A shock times each edge weight along the path, damped by its length. Two negative edges make a positive path. */
export const propagated = (shock: number, weights: number[]) => shock * weights.reduce((product, w) => product * w, 1) * depthDecay(weights.length)

/** The strongest candidate by magnitude, so a strong suppressing route beats a weak promoting one. */
export const strongest = (candidates: number[]) => candidates.reduce((best, c) => (Math.abs(c) > Math.abs(best) ? c : best))

/**
 * Sums log-odds from many items with diminishing returns: within each direction the k-th strongest
 * counts 1/k. Reports found in one research sweep are rarely independent, so ten agreeing items add
 * up to about three, not ten. This stands in for sozu's unbuilt layer 3 (a cap scaled by source
 * diversity) until it can be calibrated.
 */
export function combine(values: number[]) {
  const side = (sign: 1 | -1) =>
    values
      .filter((v) => Math.sign(v) === sign)
      .toSorted((a, b) => Math.abs(b) - Math.abs(a))
      .reduce((sum, v, k) => sum + v / (k + 1), 0)
  return side(1) + side(-1)
}

export interface BeliefNode {
  id: string
  /** Log-odds before anything we know: the market's price, or a driver's base rate. */
  prior: number
}

export interface BeliefEdge {
  from: string
  to: string
  /** Signed, in [-1, 1]: how much of a log-odds move at `from` reaches `to`. */
  weight: number
}

export interface BeliefItem {
  /** Information counted once per node however many routes bring it: an article's address, or an id. */
  key: string
  node: string
  /** Log-odds this item moves its own node by. */
  value: number
  label: string
  /** A judgement (the desk's forecast) counts in full; evidence is combined with diminishing returns. */
  judgement?: boolean
}

export interface Contribution {
  key: string
  label: string
  value: number
  /** Node ids from where the item sits to this node; empty when it sits here. */
  via: string[]
  judgement?: boolean
}

export interface Belief {
  id: string
  prior: number
  q: number
  contributions: Contribution[]
}

/**
 * q for every node. Each item moves its own node directly and every node downstream along the
 * map's simple paths, damped per hop; at each node an item counts once, by its strongest route.
 */
export function beliefs(nodes: BeliefNode[], edges: BeliefEdge[], items: BeliefItem[]): Map<string, Belief> {
  const outgoing = Map.groupBy(edges, (edge) => edge.from)
  const depth = maxUsefulDepth()
  const reached = new Map<string, Map<string, Contribution[]>>()
  const reach = (node: string, contribution: Contribution) => {
    const byKey = reached.get(node) ?? new Map<string, Contribution[]>()
    byKey.set(contribution.key, [...(byKey.get(contribution.key) ?? []), contribution])
    reached.set(node, byKey)
  }

  for (const item of items) {
    reach(item.node, { key: item.key, label: item.label, value: item.value, via: [], judgement: item.judgement })
    const walk = (at: string, path: string[], weights: number[]) => {
      if (weights.length >= depth) return
      for (const edge of outgoing.get(at) ?? []) {
        if (path.includes(edge.to)) continue
        const next = [...weights, edge.weight]
        const value = propagated(item.value, next)
        if (Math.abs(value) < 1e-6) continue
        reach(edge.to, { key: item.key, label: item.label, value, via: path, judgement: item.judgement })
        walk(edge.to, [...path, edge.to], next)
      }
    }
    walk(item.node, [item.node], [])
  }

  return new Map(
    nodes.map((node) => {
      const contributions = [...(reached.get(node.id)?.values() ?? [])]
        .map((candidates) => candidates.reduce((best, c) => (Math.abs(c.value) > Math.abs(best.value) ? c : best)))
        .toSorted((a, b) => Math.abs(b.value) - Math.abs(a.value))
      const total =
        contributions.filter((c) => c.judgement).reduce((sum, c) => sum + c.value, 0) +
        combine(contributions.filter((c) => !c.judgement).map((c) => c.value))
      return [node.id, { id: node.id, prior: node.prior, q: sigmoid(node.prior + total), contributions }]
    }),
  )
}
