import type { GraphNodeData, Therapy } from '../types/entities'
import type { IntelligenceData } from '../types/intelligence'
import { therapyIllustrationFor } from './device-illustrations'

/** Graph-only snapshots retain their authored scope; they are never synthetic versions. */
export function therapySnapshots(data: IntelligenceData, nodes: GraphNodeData[], query = '', nodesById = new Map(nodes.map(node => [node.id, node]))) {
  const needle = query.trim().toLowerCase()
  // Entries with an exact version, or in a family that has one, are in the tables above.
  const versionFamilies = new Set(data.versions.map(version => version.familyId))
  const covered = new Set([
    ...data.versions.flatMap(version => version.graphEntityId ?? []),
    ...data.families.filter(family => versionFamilies.has(family.id)).flatMap(family => family.entityIds),
  ])
  return nodes.flatMap(node => {
    if (node.entity.type !== 'therapy' || covered.has(node.id)) return []
    const therapy: Therapy = node.entity
    const illustration = therapyIllustrationFor(node.id)
    const maker = therapy.company ? nodesById.get(therapy.company)?.label ?? '' : ''
    const text = [therapy.name, maker, therapy.therapyType, therapy.subtype, illustration?.configuration].join(' ').toLowerCase()
    return needle && !text.includes(needle) ? [] : [{ therapy, illustration, maker }]
  }).sort((a, b) => a.therapy.name.localeCompare(b.therapy.name))
}
