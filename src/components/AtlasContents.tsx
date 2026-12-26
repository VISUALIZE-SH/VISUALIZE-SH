import { useEffect, useRef } from 'react'
import { sectionsOf } from '../atlas/layout'
import { COMPANIES_BEHIND, nodeName, type AtlasModel } from '../atlas/model'
import { conditionOrder } from '../graph/stableIslands'
import { GROUP_META } from '../graph/palette'

interface Props {
  model: AtlasModel
  visibleIds: Set<string>
  focusId: string | null
  neighborIds: string[]
  /** The companies listed are those behind the products, not links of the entry itself. */
  indirect: boolean
  onSelect: (id: string) => void
  onBack: () => void
  onHome: () => void
}

/** A filtered map this small is listed in full instead of by condition. */
const LIST_ALL_BELOW = 150

/**
 * The map as a list of buttons, for keyboards and screen readers. It appears
 * over the canvas while it has focus and offers the same entries.
 */
export default function AtlasContents({ model, visibleIds, focusId, neighborIds, indirect, onSelect, onBack, onHome }: Props) {
  const navRef = useRef<HTMLElement>(null)
  const chosenHere = useRef(false)
  // The chosen button is replaced by the entry's own list, so the keyboard continues there.
  useEffect(() => {
    if (chosenHere.current) navRef.current?.querySelector<HTMLElement>('h2, button')?.focus()
    chosenHere.current = false
  }, [focusId])
  const entry = (id: string) => {
    const node = model.nodesById.get(id)!, count = model.links.get(id)!.size
    return <li key={id}><button type="button" onClick={() => onSelect(id)}>{nodeName(node)}<small>{node.group === 'condition' ? `${count} connections` : GROUP_META[node.group].label}</small></button></li>
  }
  const sections = (ids: Iterable<string>) => sectionsOf(model, [...ids]).map(section => <section key={section.group}>
    <h3>{indirect && section.group === 'company' ? COMPANIES_BEHIND : section.title} ({section.nodes.length})</h3>
    <ul>{section.nodes.sort((a, b) => a.label.localeCompare(b.label, 'en')).map(node => entry(node.id))}</ul>
  </section>)
  const wholeMap = () => {
    if (visibleIds.size <= LIST_ALL_BELOW) return sections(visibleIds)
    const nodes = [...model.nodesById.values()], used = new Set<string>(), loose: string[] = []
    for (const id of visibleIds) {
      const conditions = model.conditionsOf.get(id) ?? []
      for (const condition of conditions) used.add(condition)
      if (!conditions.length) loose.push(id)
    }
    return <>
      <h2 tabIndex={-1}>Conditions</h2>
      <ul>{conditionOrder(nodes.filter(node => used.has(node.id))).map(node => entry(node.id))}</ul>
      {loose.length > 0 && <><h3>No linked condition</h3><ul>{loose.map(entry)}</ul></>}
    </>
  }
  const focus = focusId ? model.nodesById.get(focusId) : undefined
  return <nav ref={navRef} className="atlas-contents" aria-label="Atlas contents" onClickCapture={() => { chosenHere.current = true }}>
    {focus
      ? <>
        <h2 tabIndex={-1}>{nodeName(focus)}</h2>
        <p><button type="button" onClick={onBack}>Back</button><button type="button" onClick={onHome}>Whole map</button></p>
        {sections(neighborIds)}
      </>
      : wholeMap()}
  </nav>
}
