import { sectionsOf } from '../atlas/layout'
import { nodeName, type AtlasModel } from '../atlas/model'
import { conditionOrder } from '../graph/stableIslands'
import { GROUP_META } from '../graph/palette'

interface Props {
  model: AtlasModel
  visibleIds: Set<string>
  focusId: string | null
  neighborIds: string[]
  onSelect: (id: string) => void
  onBack: () => void
  onHome: () => void
}

/**
 * The map as a list of buttons, for keyboards and screen readers. It appears
 * over the canvas while it has focus and offers the same entries.
 */
export default function AtlasContents({ model, visibleIds, focusId, neighborIds, onSelect, onBack, onHome }: Props) {
  const entry = (id: string) => {
    const node = model.nodesById.get(id)!, count = model.links.get(id)!.size
    return <li key={id}><button type="button" onClick={() => onSelect(id)}>{nodeName(node)}<small>{node.group === 'condition' ? `${count} connections` : GROUP_META[node.group].label}</small></button></li>
  }
  const focus = focusId ? model.nodesById.get(focusId) : undefined
  const nodes = [...model.nodesById.values()]
  return <nav className="atlas-contents" aria-label="Atlas contents">
    {focus
      ? <>
        <p><button type="button" onClick={onBack}>Back</button><button type="button" onClick={onHome}>Whole map</button></p>
        <h2>{nodeName(focus)}</h2>
        {sectionsOf(model, neighborIds).map(section => <section key={section.group}>
          <h3>{section.title} ({section.nodes.length})</h3>
          <ul>{section.nodes.sort((a, b) => a.label.localeCompare(b.label, 'en')).map(node => entry(node.id))}</ul>
        </section>)}
      </>
      : <>
        <ul>{conditionOrder(nodes.filter(node => node.group === 'condition')).filter(node => visibleIds.has(node.id)).map(node => entry(node.id))}</ul>
        <ul>{nodes.filter(node => !model.homeOf.get(node.id) && visibleIds.has(node.id)).map(node => entry(node.id))}</ul>
      </>}
  </nav>
}
