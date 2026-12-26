import { atlasTargetLabels, islandConditionLabel } from '../data/atlas-targets'
import type { GraphEdgeData, GraphNodeData, NodeGroup } from '../types/entities'

export const TRIAL_STATES = ['Planned or under way', 'Completed', 'Stopped or suspended', 'Status unknown'] as const

/** Registry status grouped for display; the recorded status stays in the record. */
export function trialState(node: GraphNodeData): typeof TRIAL_STATES[number] {
  const status = node.entity.type === 'trial' ? node.entity.status : undefined
  if (status === 'recruiting' || status === 'active' || status === 'not-yet-recruiting') return TRIAL_STATES[0]
  if (status === 'completed') return TRIAL_STATES[1]
  if (status === 'terminated' || status === 'suspended') return TRIAL_STATES[2]
  return TRIAL_STATES[3]
}

const REGULATORY_BANDS: Record<string, string> = { approved: 'Approved', investigational: 'Investigational', discontinued: 'Discontinued', unknown: 'Status unverified' }
export const BAND_ORDER = [...Object.values(REGULATORY_BANDS), ...TRIAL_STATES]

/** Trials are ordered by registry status and products by regulatory status; other entries have no bands. */
export function statusBand(node: GraphNodeData): string {
  if (node.entity.type === 'trial') return trialState(node)
  return node.entity.type === 'therapy' ? REGULATORY_BANDS[node.entity.regulatoryStatus] ?? REGULATORY_BANDS.unknown : ''
}

/** Entity types in the fixed clockwise order used by every view. */
export const SECTOR_ORDER: NodeGroup[] = ['condition', 'device', 'pharmaceutical', 'procedure', 'digital', 'trial', 'company']
export const SECTOR_TITLE: Record<NodeGroup, string> = {
  condition: 'Conditions', device: 'Devices', pharmaceutical: 'Drugs', procedure: 'Procedures', digital: 'Digital', trial: 'Trials', company: 'Companies',
}

export interface AtlasModel {
  nodesById: Map<string, GraphNodeData>
  /** Every recorded link of an entry, by the entry at its other end. */
  links: Map<string, Map<string, GraphEdgeData>>
  /** Conditions recorded for an entry; for a company, those of its products. */
  conditionsOf: Map<string, string[]>
  /** The condition whose island holds the entry on the whole map. */
  homeOf: Map<string, string>
  /** Most prominent first. Decides drawing order and which names appear first. */
  byImportance: string[]
}

export function buildAtlasModel(nodes: GraphNodeData[], edges: GraphEdgeData[]): AtlasModel {
  const nodesById = new Map(nodes.map(node => [node.id, node]))
  const links = new Map<string, Map<string, GraphEdgeData>>(nodes.map(node => [node.id, new Map()]))
  for (const edge of edges) {
    const from = links.get(edge.source), to = links.get(edge.target)
    if (!from || !to || edge.source === edge.target) continue
    // A pair can hold two records, such as treats and investigated for: the established one is drawn.
    if (!from.has(edge.target) || edge.relationship === 'treats') { from.set(edge.target, edge); to.set(edge.source, edge) }
  }
  const conditionsOf = new Map<string, string[]>()
  const isCondition = (id: string) => nodesById.get(id)?.group === 'condition'
  for (const node of nodes) {
    if (node.group === 'condition') { conditionsOf.set(node.id, [node.id]); continue }
    if (node.group === 'company') continue
    const recorded = node.entity.type === 'therapy' ? node.entity.treats : node.entity.type === 'trial' ? node.entity.conditions : []
    conditionsOf.set(node.id, [...new Set([...recorded, ...links.get(node.id)!.keys()])].filter(isCondition))
  }
  const homeOf = new Map<string, string>()
  for (const node of nodes) {
    if (node.group !== 'company') { homeOf.set(node.id, conditionsOf.get(node.id)![0] ?? ''); continue }
    const counts = new Map<string, number>()
    for (const [id, edge] of links.get(node.id)!) if (edge.relationship === 'made_by') for (const condition of conditionsOf.get(id) ?? []) counts.set(condition, (counts.get(condition) ?? 0) + 1)
    const ranked = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id]) => id)
    conditionsOf.set(node.id, ranked)
    homeOf.set(node.id, ranked[0] ?? '')
  }
  const weight = (node: GraphNodeData) => (node.group === 'condition' ? 1000 : 0) + node.pulse * 6 + Math.min(node.degree, 60) - (node.isDraft ? 4 : 0)
  const byImportance = [...nodes].sort((a, b) => weight(b) - weight(a) || (a.id < b.id ? -1 : 1)).map(node => node.id)
  return { nodesById, links, conditionsOf, homeOf, byImportance }
}

export const COMPANIES_BEHIND = 'Companies behind the products'
export const conditionShort = (node: GraphNodeData) => (node.entity.type === 'condition' && node.entity.abbreviation) || node.label
export const nodeName = (node: GraphNodeData) => node.group === 'condition' ? islandConditionLabel(node) : node.label

/** Exact recorded targets, with the study and scoped-target marks. */
export function targetNote(model: AtlasModel, node: GraphNodeData): string {
  return atlasTargetLabels(node, model.nodesById, [...model.links.get(node.id)!.values()]).label.split('\n')[1] ?? ''
}

/** Companies behind the products recorded for a condition. They have no link of their own to it. */
export function companiesBehind(model: AtlasModel, conditionId: string, visibleIds?: Set<string>): string[] {
  const direct = model.links.get(conditionId)
  if (!direct || model.nodesById.get(conditionId)?.group !== 'condition') return []
  const companies = new Set<string>()
  for (const product of direct.keys()) {
    if (visibleIds && !visibleIds.has(product)) continue
    for (const [id, edge] of model.links.get(product)!) if (edge.relationship === 'made_by' && edge.source === product && !direct.has(id)) companies.add(id)
  }
  return [...companies]
}

const PROCEDURE_LINK = '#3a9294', CORPORATE_LINK = '#b68a37'
const CORPORATE = new Set(['invested_in', 'acquired', 'option_to_acquire', 'portfolio_includes', 'terminated_acquisition'])

/** Dashed marks draft evidence. Dotted marks investigation, corporate context and links that go through another entry. */
export function linkStyle(edge: GraphEdgeData | undefined, line: string): { color: string; dash: number[] } {
  const corporate = Boolean(edge && CORPORATE.has(edge.relationship))
  return {
    color: corporate ? CORPORATE_LINK : edge?.relationship === 'used_in' ? PROCEDURE_LINK : line,
    dash: !edge || corporate || edge.relationship === 'investigated_for' ? [2, 4] : edge.isDraft ? [6, 4] : [],
  }
}
