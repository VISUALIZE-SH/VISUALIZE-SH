import type { GraphEdgeData, GraphNodeData } from '../types/entities'

// Adjacent entries form clinical neighborhoods; this is a presentation order,
// not an asserted disease hierarchy. Unknown categories receive a sorted slot.
const NEIGHBORHOODS = [
  'Atrial fibrillation / stroke prevention', 'Septal & congenital defect',
  'Pulmonary valve disease', 'Tricuspid valve disease', 'Mitral valve disease',
  'Prosthetic valve complication', 'Aortic valve disease', 'Coronary microvascular',
  'Heart failure', 'Cardiomyopathy', 'Infiltrative cardiomyopathy', 'Hypertension',
]
const THERAPIES = new Set(['device', 'pharmaceutical', 'digital', 'procedure'])
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

/** Conditions ordered so clinical neighbors start next to each other on the map. */
export function conditionOrder(conditions: GraphNodeData[]): GraphNodeData[] {
  const rank = (node: GraphNodeData) => { const index = NEIGHBORHOODS.indexOf(node.category ?? ''); return index < 0 ? NEIGHBORHOODS.length : index }
  return [...conditions].sort((a, b) => rank(a) - rank(b) || compare(a.category ?? '', b.category ?? '') || compare(a.id, b.id))
}

/** Exact recorded therapy membership only. No traversal through other entities. */
export function directConditionTargets(nodes: GraphNodeData[], edges: GraphEdgeData[]): Map<string, string[]> {
  const groups = new Map(nodes.map((node) => [node.id, node.group]))
  const targets = new Map<string, Set<string>>()
  for (const node of [...nodes].sort((a, b) => compare(a.id, b.id))) targets.set(node.id, new Set())
  for (const edge of edges) {
    if ((edge.relationship === 'treats' || edge.relationship === 'investigated_for') &&
      THERAPIES.has(groups.get(edge.source) ?? '') && groups.get(edge.target) === 'condition') {
      targets.get(edge.source)?.add(edge.target)
    }
  }
  return new Map([...targets].map(([id, values]) => [id, [...values].sort(compare)]))
}

export function directTargetIds(nodeId: string, edges: GraphEdgeData[], nodes: GraphNodeData[]): string[] {
  return directConditionTargets(nodes, edges).get(nodeId) ?? []
}
