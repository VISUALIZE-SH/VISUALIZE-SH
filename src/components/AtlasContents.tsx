import { GROUP_META } from '../graph/palette'
import type { Cluster } from '../graph/clusters'
import { isSmallView, type AtlasModel } from '../graph/scene'
import type { LayoutName } from '../graph/layouts'

interface Props {
  model: AtlasModel
  layout: LayoutName
  visibleIds: Set<string>
  openClusters: string[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  onToggleCluster: (id: string) => void
}

/**
 * The map as a list of buttons, for keyboards and screen readers. It appears
 * over the canvas while it has focus and offers the same clusters and entries.
 */
export default function AtlasContents({ model, layout, visibleIds, openClusters, selectedId, onSelect, onToggleCluster }: Props) {
  const small = isSmallView(model, layout, visibleIds)
  const entry = (id: string) => {
    const node = model.nodesById.get(id)!
    return <li key={id}><button type="button" aria-pressed={selectedId === id} onClick={() => onSelect(id)}>{node.label}<small>{GROUP_META[node.group].label}</small></button></li>
  }
  const cluster = (item: Cluster) => {
    const members = item.members.filter(id => visibleIds.has(id))
    if (!members.length) return null
    const open = small || openClusters.includes(item.id)
    return <li key={item.id}>
      <button type="button" aria-expanded={open} disabled={small} onClick={() => onToggleCluster(item.id)}>{item.title}<small>{members.length} {members.length === 1 ? 'entry' : 'entries'}</small></button>
      {open && <ul>{item.children ? item.children.map(cluster) : members.map(entry)}</ul>}
    </li>
  }
  const { islands, bridges, timeline } = model.clusters
  return <nav className="atlas-contents" aria-label="Atlas contents">
    <ul>
      {layout === 'timeline'
        ? timeline.cells.map(cell => cluster(cell.cluster))
        : <>
          {islands.map(island => [island.conditionId && visibleIds.has(island.conditionId) ? entry(island.conditionId) : null, ...island.clusters.map(cluster)])}
          {bridges.map(bridge => cluster(bridge.cluster))}
        </>}
    </ul>
  </nav>
}
