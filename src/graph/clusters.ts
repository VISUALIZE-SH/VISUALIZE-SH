import type { GraphEdgeData, GraphNodeData, NodeGroup } from '../types/entities'
import { directConditionTargets } from './stableIslands'
import { OTHER_CLASS, therapyClass } from './therapyClass'

/** A cluster opens directly into its entries up to this size; larger ones open into smaller clusters. */
export const CLUSTER_LEAF_MAX = 48
/** A set of shared conditions gets its own bridge cluster from this many entries. */
export const BRIDGE_MIN = 6
/** Device or drug classes smaller than this join the "Other" cluster of their island. */
const CLASS_MIN = 3

export interface Cluster {
  id: string
  label: string
  /** Full name for the open panel and the text list. */
  title: string
  /** Entity type shown by color; mixed bridge clusters have none. */
  group?: NodeGroup
  members: string[]
  children?: Cluster[]
}

export interface Island {
  /** The condition hub, or undefined for entries without a recorded condition. */
  conditionId?: string
  clusters: Cluster[]
}

/** Entries shared by the same conditions, drawn between their hubs. */
export interface Bridge {
  conditionIds: string[]
  cluster: Cluster
}

export interface TimelineCell { cluster: Cluster; column: number; lane: number }

export interface AtlasClusters {
  islands: Island[]
  bridges: Bridge[]
  timeline: { columns: string[]; lanes: { id: string; label: string; group: NodeGroup }[]; cells: TimelineCell[]; undated: number }
  /** Cluster ids from the outside in that contain an entry, per layout. */
  islandPath: Map<string, string[]>
  timelinePath: Map<string, string[]>
  clusterById: Map<string, Cluster>
}

const CONTEXT_ORDER: { group: NodeGroup; label: string }[] = [
  { group: 'device', label: 'Devices' }, { group: 'pharmaceutical', label: 'Drugs' },
  { group: 'procedure', label: 'Procedures' }, { group: 'digital', label: 'Digital' },
  { group: 'trial', label: 'Trials' }, { group: 'company', label: 'Companies' },
]
const GROUP_TITLE = new Map(CONTEXT_ORDER.map(item => [item.group, item.label]))
const CORPORATE = new Set(['invested_in', 'acquired', 'option_to_acquire', 'portfolio_includes', 'terminated_acquisition'])
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const byLabel = (a: GraphNodeData, b: GraphNodeData) => a.label.localeCompare(b.label, 'en') || compare(a.id, b.id)
const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const TRIAL_STATES = ['Planned or under way', 'Completed', 'Stopped or suspended', 'Status unknown'] as const

/** Registry status grouped for display; the recorded status stays in the record. */
export function trialState(node: GraphNodeData): typeof TRIAL_STATES[number] {
  const status = node.entity.type === 'trial' ? node.entity.status : undefined
  if (status === 'recruiting' || status === 'active' || status === 'not-yet-recruiting') return TRIAL_STATES[0]
  if (status === 'completed') return TRIAL_STATES[1]
  if (status === 'terminated' || status === 'suspended') return TRIAL_STATES[2]
  return TRIAL_STATES[3]
}

const REGULATORY_LABEL: Record<string, string> = { approved: 'Approved', investigational: 'Investigational', discontinued: 'Discontinued', unknown: 'Current status unverified' }

type Part = { label: string; nodes: GraphNodeData[] }

function groupParts(nodes: GraphNodeData[], label: (node: GraphNodeData) => string, order?: readonly string[]): Part[] {
  const parts = new Map<string, GraphNodeData[]>()
  for (const node of nodes) {
    const key = label(node)
    const part = parts.get(key)
    if (part) part.push(node)
    else parts.set(key, [node])
  }
  const rank = (value: string) => order ? order.indexOf(value) : 0
  return [...parts].map(([key, members]) => ({ label: key, nodes: members }))
    .sort((a, b) => rank(a.label) - rank(b.label) || b.nodes.length - a.nodes.length || compare(a.label, b.label))
}

function classParts(nodes: GraphNodeData[]): Part[] {
  const other = OTHER_CLASS[nodes[0].group]
  const parts = groupParts(nodes, node => therapyClass(node)!)
  const small = parts.filter(part => part.label === other || part.nodes.length < CLASS_MIN)
  const rest = small.flatMap(part => part.nodes)
  return [...parts.filter(part => !small.includes(part)), ...(rest.length ? [{ label: other, nodes: rest }] : [])]
}

/** Consecutive start years, as many as fit in one cluster. */
function periodParts(nodes: GraphNodeData[]): Part[] {
  const dated = nodes.filter(node => node.timelineDate)
  const undated = nodes.filter(node => !node.timelineDate)
  const years = groupParts(dated, node => node.timelineDate!.slice(0, 4)).sort((a, b) => compare(a.label, b.label))
  const parts: Part[] = []
  let first = ''
  for (const year of years) {
    const last = parts[parts.length - 1]
    if (last && last.nodes.length + year.nodes.length <= CLUSTER_LEAF_MAX) {
      last.nodes = [...last.nodes, ...year.nodes]
      last.label = `Started ${first}–${year.label}`
    } else {
      first = year.label
      parts.push({ label: `Started ${year.label}`, nodes: year.nodes })
    }
  }
  if (undated.length) parts.push({ label: 'Start date not recorded', nodes: undated })
  return parts
}

function alphabetParts(nodes: GraphNodeData[]): Part[] {
  const sorted = [...nodes].sort(byLabel)
  const count = Math.ceil(sorted.length / CLUSTER_LEAF_MAX)
  const size = Math.ceil(sorted.length / count)
  const initial = (node: GraphNodeData) => (node.label.match(/[\p{L}\p{N}]/u)?.[0] ?? '#').toUpperCase()
  return Array.from({ length: count }, (_, index) => {
    const part = sorted.slice(index * size, (index + 1) * size)
    return { label: `${initial(part[0])}–${initial(part[part.length - 1])}`, nodes: part }
  })
}

function splitters(group: NodeGroup | undefined): ((nodes: GraphNodeData[]) => Part[])[] {
  if (!group) return [nodes => groupParts(nodes, node => GROUP_TITLE.get(node.group)!, CONTEXT_ORDER.map(item => item.label))]
  if (group === 'trial') return [nodes => groupParts(nodes, trialState, TRIAL_STATES), periodParts, alphabetParts]
  const status = (nodes: GraphNodeData[]) => groupParts(nodes, node => REGULATORY_LABEL[node.entity.type === 'therapy' ? node.entity.regulatoryStatus : 'unknown'], Object.values(REGULATORY_LABEL))
  if (group === 'device' || group === 'pharmaceutical') return [classParts, status, alphabetParts]
  if (group === 'company') return [alphabetParts]
  return [status, alphabetParts]
}

const GROUP_OF_TITLE = new Map(CONTEXT_ORDER.map(item => [item.label, item.group]))

function makeCluster(id: string, label: string, title: string, group: NodeGroup | undefined, nodes: GraphNodeData[], steps = splitters(group)): Cluster {
  const ordered = [...nodes].sort((a, b) => b.pulse - a.pulse || byLabel(a, b))
  const cluster: Cluster = { id, label, title, group, members: ordered.map(node => node.id) }
  if (nodes.length <= CLUSTER_LEAF_MAX) return cluster
  for (const [index, split] of steps.entries()) {
    const parts = split(nodes)
    if (parts.length < 2) continue // a level with one child adds a click and no information
    cluster.children = parts.map((part, position) => {
      const own = group ?? GROUP_OF_TITLE.get(part.label)
      return makeCluster(`${id}/${slug(part.label)}${parts.findIndex(other => slug(other.label) === slug(part.label)) < position ? `-${position}` : ''}`, part.label, `${title} · ${part.label}`, own, part.nodes, group ? steps.slice(index + 1) : splitters(own))
    })
    break
  }
  return cluster
}

/** The condition most of a company's recorded products target; one corporate hop when it has none. */
function companyHomes(nodes: GraphNodeData[], edges: GraphEdgeData[], direct: Map<string, string[]>): Map<string, string> {
  const companies = new Set(nodes.filter(node => node.group === 'company').map(node => node.id))
  const weights = new Map([...companies].map(id => [id, new Map<string, number>()]))
  const add = (company: string, conditions: Iterable<string>, amount = 1) => {
    const own = weights.get(company)
    if (own) for (const id of conditions) own.set(id, (own.get(id) ?? 0) + amount)
  }
  for (const edge of edges) if (edge.relationship === 'made_by') add(edge.target, direct.get(edge.source) ?? [])
  const base = new Map([...weights].map(([id, own]) => [id, [...own]]))
  for (const edge of edges) {
    if (!CORPORATE.has(edge.relationship)) continue
    for (const [own, other] of [[edge.source, edge.target], [edge.target, edge.source]]) {
      if (!base.get(own)?.length) add(own, (base.get(other) ?? direct.get(other)?.map(id => [id, 1] as const) ?? []).map(([id]) => id))
    }
  }
  const homes = new Map<string, string>()
  for (const [id, own] of weights) {
    const best = [...own].sort((a, b) => b[1] - a[1] || compare(a[0], b[0]))[0]
    if (best) homes.set(id, best[0])
  }
  return homes
}

/** Conditions a non-company entry is recorded against, in the order the record lists them. */
function recordedConditions(node: GraphNodeData, direct: Map<string, string[]>, conditions: Set<string>): string[] {
  const authored = node.entity.type === 'therapy' ? node.entity.treats : node.entity.type === 'trial' ? node.entity.conditions : []
  return [...new Set([...authored, ...(direct.get(node.id) ?? [])])].filter(id => conditions.has(id))
}

const TIMELINE_LANES: { id: string; label: string; group: NodeGroup; has: (node: GraphNodeData) => boolean }[] = [
  { id: 'device', label: 'Devices', group: 'device', has: node => node.group === 'device' },
  { id: 'pharmaceutical', label: 'Drugs', group: 'pharmaceutical', has: node => node.group === 'pharmaceutical' },
  { id: 'digital', label: 'Digital and procedures', group: 'digital', has: node => node.group === 'digital' || node.group === 'procedure' },
  ...TRIAL_STATES.map((state): { id: string; label: string; group: NodeGroup; has: (node: GraphNodeData) => boolean } => ({
    id: slug(state), label: `Trials: ${state.toLowerCase()}`, group: 'trial', has: node => node.group === 'trial' && trialState(node) === state,
  })),
]
/** Years before the first one with this many entries share a column. */
const TIMELINE_BUSY_YEAR = 20

function buildTimeline(nodes: GraphNodeData[]): AtlasClusters['timeline'] {
  const entries = nodes.filter(node => TIMELINE_LANES.some(lane => lane.has(node)))
  const dated = entries.filter(node => node.timelineDate).sort((a, b) => compare(a.timelineDate!, b.timelineDate!) || byLabel(a, b))
  const years = new Map<string, number>()
  for (const node of dated) { const year = node.timelineDate!.slice(0, 4); years.set(year, (years.get(year) ?? 0) + 1) }
  const all = [...years.keys()].sort()
  const busy = all.find(year => years.get(year)! >= TIMELINE_BUSY_YEAR)
  const early = busy && all[0] < busy ? `Before ${busy}` : undefined
  const columns = [...(early ? [early] : []), ...all.filter(year => !busy || year >= busy)]
  const cells: TimelineCell[] = []
  for (const [column, name] of columns.entries()) for (const [lane, spec] of TIMELINE_LANES.entries()) {
    const members = dated.filter(node => spec.has(node) && (name === early ? node.timelineDate!.slice(0, 4) < busy! : node.timelineDate!.startsWith(name)))
    if (!members.length) continue
    // One level only: an open cell keeps date order, so it reads from left to right.
    cells.push({ column, lane, cluster: { id: `t:${slug(name)}:${spec.id}`, label: '', title: `${spec.label} · ${name}`, group: spec.group, members: members.map(node => node.id) } })
  }
  return { columns, lanes: TIMELINE_LANES.map(({ id, label, group }) => ({ id, label, group })), cells, undated: entries.length - dated.length }
}

/**
 * Give every entry exactly one home, so cluster counts add up to the total.
 * Entries recorded against one condition live on its island. Entries shared by
 * the same conditions live on a bridge between them when there are enough of
 * them; otherwise with the first condition their record lists. With `focus`,
 * the reader has chosen one condition and all of its entries live on its island.
 */
export function buildAtlasClusters(nodes: GraphNodeData[], edges: GraphEdgeData[], focus = ''): AtlasClusters {
  const conditions = nodes.filter(node => node.group === 'condition')
  const conditionIds = new Set(conditions.map(node => node.id))
  const short = new Map(conditions.map(node => [node.id, node.entity.type === 'condition' && node.entity.abbreviation || node.label]))
  const direct = directConditionTargets(nodes, edges)
  const companies = companyHomes(nodes, edges, direct)

  const sets = new Map<string, GraphNodeData[]>()
  const homes = new Map<string, GraphNodeData[]>()
  const place = (key: string, node: GraphNodeData) => { const list = homes.get(key); if (list) list.push(node); else homes.set(key, [node]) }
  for (const node of nodes) {
    if (node.group === 'condition') continue
    if (node.group === 'company') { place(companies.get(node.id) ?? '', node); continue }
    const targets = focus ? [focus] : recordedConditions(node, direct, conditionIds)
    if (targets.length < 2) { place(targets[0] ?? '', node); continue }
    const key = [...targets].sort(compare).join('|')
    const list = sets.get(key)
    if (list) list.push(node)
    else sets.set(key, [node])
  }
  const bridges: Bridge[] = []
  for (const [key, members] of [...sets].sort(([a], [b]) => compare(a, b))) {
    if (members.length < BRIDGE_MIN) { for (const node of members) place(recordedConditions(node, direct, conditionIds)[0], node); continue }
    const ids = key.split('|')
    const names = ids.map(id => short.get(id)!)
    bridges.push({ conditionIds: ids, cluster: makeCluster(`c:${ids.map(id => id.replace(/^cond-/, '')).join('+')}`, names.join(' + '), `Shared: ${names.join(' + ')}`, undefined, members) })
  }
  const islands: Island[] = [...conditions.map(node => node.id), ''].flatMap(conditionId => {
    const members = homes.get(conditionId) ?? []
    if (!conditionId && !members.length) return []
    const key = conditionId ? conditionId.replace(/^cond-/, '') : 'unlinked'
    const name = conditionId ? short.get(conditionId)! : 'No recorded condition'
    // A small island needs one cluster only; its entries keep their own colors and shapes.
    if (conditionId && members.length <= CLUSTER_LEAF_MAX) {
      return [{ conditionId, clusters: members.length ? [makeCluster(`c:${key}/all`, 'entries', `${name} · All entries`, undefined, members)] : [] }]
    }
    return [{
      conditionId: conditionId || undefined,
      clusters: CONTEXT_ORDER.flatMap(({ group, label }) => {
        const own = members.filter(node => node.group === group)
        return own.length ? [makeCluster(`c:${key}/${group}`, conditionId ? label : 'unlinked', `${name} · ${label}`, group, own)] : []
      }),
    }]
  })

  const timeline = buildTimeline(nodes)
  const clusterById = new Map<string, Cluster>()
  const islandPath = new Map<string, string[]>()
  const timelinePath = new Map<string, string[]>()
  const index = (cluster: Cluster, parents: string[], paths: Map<string, string[]>) => {
    clusterById.set(cluster.id, cluster)
    const path = [...parents, cluster.id]
    if (cluster.children) for (const child of cluster.children) index(child, path, paths)
    else for (const id of cluster.members) paths.set(id, path)
  }
  for (const island of islands) for (const cluster of island.clusters) index(cluster, [], islandPath)
  for (const bridge of bridges) index(bridge.cluster, [], islandPath)
  for (const cell of timeline.cells) index(cell.cluster, [], timelinePath)
  return { islands, bridges, timeline, islandPath, timelinePath, clusterById }
}
