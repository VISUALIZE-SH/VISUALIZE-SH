import type { EdgeRelationship, Entity, GraphData, GraphEdgeData, GraphMeta, GraphNodeData, NodeGroup } from '../types/entities'

/**
 * The small first download of the Atlas: only what the map, its filters and the
 * name search need. Descriptions, sources, materials, relationship evidence and
 * News stay in graph.json, which loads right after and replaces it.
 */
export interface AtlasIndex {
  meta: GraphMeta
  /** Condition ids, referenced by position. */
  conditions: string[]
  /** [id, label, group, degree, flags, pulse, date, category, status, condition positions, abbreviation] */
  nodes: AtlasIndexNode[]
  /** [source position, target position, relationship position, flags] */
  edges: [number, number, number, number?][]
  relationships: EdgeRelationship[]
}
type AtlasIndexNode = [string, string, NodeGroup, number, number, number, string, string, string, number[], string]

const DRAFT = 1, HALTED = 2, RETIRED = 4
const EDGE_DRAFT = 1, EDGE_EVIDENCE = 2

export function toAtlasIndex(graph: GraphData): AtlasIndex {
  const nodes = graph.elements.nodes.map(({ data }) => data)
  const conditions = nodes.filter(node => node.group === 'condition').map(node => node.id)
  const position = new Map(nodes.map((node, index) => [node.id, index]))
  const relationships = [...new Set(graph.elements.edges.map(({ data }) => data.relationship))]
  return {
    meta: graph.meta,
    conditions,
    nodes: nodes.map(node => {
      const { entity } = node
      const recorded = entity.type === 'therapy' ? entity.treats : entity.type === 'trial' ? entity.conditions : []
      return [
        node.id, node.label, node.group, node.degree,
        (node.isDraft ? DRAFT : 0) | (node.isHalted ? HALTED : 0) | (node.isRetired ? RETIRED : 0),
        node.pulse, node.timelineDate ?? '', node.category ?? '',
        entity.type === 'therapy' ? entity.regulatoryStatus : entity.type === 'trial' ? entity.status ?? '' : '',
        recorded.map(id => conditions.indexOf(id)).filter(index => index >= 0),
        entity.type === 'condition' ? entity.abbreviation ?? '' : '',
      ]
    }),
    edges: graph.elements.edges.map(({ data }) => {
      const flags = (data.isDraft ? EDGE_DRAFT : 0) | (data.evidence ? EDGE_EVIDENCE : 0)
      const ends = [position.get(data.source)!, position.get(data.target)!, relationships.indexOf(data.relationship)] as const
      return flags ? [...ends, flags] : [...ends]
    }),
    relationships,
  }
}

/** Graph with abridged records. Never show these as an entry's details; wait for graph.json. */
export function fromAtlasIndex(index: AtlasIndex): GraphData {
  const nodes = index.nodes.map(([id, label, group, degree, flags, pulse, date, category, status, recorded, abbreviation]): GraphNodeData => {
    const conditions = recorded.map(position => index.conditions[position])
    const base = { id, name: label, curation: { status: flags & DRAFT ? 'draft' : 'curated', lastUpdated: '' } }
    const entity = group === 'condition' ? { ...base, type: 'condition', category, abbreviation: abbreviation || undefined }
      : group === 'company' ? { ...base, type: 'company' }
        : group === 'trial' ? { ...base, type: 'trial', status: status || undefined, conditions, therapies: [], resultStatus: 'not-assessed' }
          : { ...base, type: 'therapy', therapyType: group, treats: conditions, regulatoryStatus: status }
    return {
      id, label, group, category: category || undefined, degree, pulse, timelineDate: date || undefined,
      isDraft: Boolean(flags & DRAFT), isHalted: Boolean(flags & HALTED), isRetired: Boolean(flags & RETIRED), entity: entity as Entity,
    }
  })
  const edges = index.edges.map(([from, to, kind, flags = 0]): GraphEdgeData => {
    const source = nodes[from].id, target = nodes[to].id, relationship = index.relationships[kind]
    return {
      id: `${source}__${relationship}__${target}`, source, target, relationship,
      ...(flags & EDGE_DRAFT ? { isDraft: true } : {}),
      // Labels only ask whether scoped evidence exists; the evidence itself comes with graph.json.
      ...(flags & EDGE_EVIDENCE ? { evidence: {} as GraphEdgeData['evidence'] } : {}),
    }
  })
  return { meta: index.meta, news: [], elements: { nodes: nodes.map(data => ({ data })), edges: edges.map(data => ({ data })) } }
}
