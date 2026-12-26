import { useEffect, useMemo, useRef, useState } from 'react'
import { AtlasEngine } from '../atlas/engine'
import { COMPANIES_BEHIND, companiesBehind, nodeName, SECTOR_ORDER, SECTOR_TITLE, type AtlasModel } from '../atlas/model'
import type { LayoutName } from '../graph/layouts'
import { GROUP_META } from '../graph/palette'
import type { NodeGroup } from '../types/entities'
import AtlasContents from './AtlasContents'

interface Props {
  model: AtlasModel
  visibleIds: Set<string>
  focusId: string | null
  /** Entries opened on the way to this one, oldest first, ending with the focus. */
  trail: string[]
  layoutName: LayoutName
  accessibilityMode: boolean
  darkMode: boolean
  fitRequest: number
  resetRequest: number
  onSelect: (id: string) => void
  onBack: () => void
  onHome: () => void
  onMoved: (count: number) => void
  /** Called when the whole map has been drawn for the first time. */
  onDrawn: () => void
}
type Emphasis = { group?: NodeGroup; shared?: boolean } | null

export default function AtlasMap(props: Props) {
  const { model, visibleIds, focusId, trail, layoutName, accessibilityMode, darkMode, fitRequest, resetRequest, onSelect, onBack, onHome } = props
  const boxRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<AtlasEngine | null>(null)
  const latest = useRef(props)
  latest.current = props
  const [chosen, setEmphasis] = useState<Emphasis>(null)
  const [withCompanies, setWithCompanies] = useState(false)
  useEffect(() => setEmphasis(null), [focusId, layoutName])
  // Showing the companies is a choice for one condition, not a standing setting.
  useEffect(() => setWithCompanies(false), [focusId])

  const { direct, behind, neighborIds, indirectIds } = useMemo(() => {
    const links = focusId ? [...model.links.get(focusId)?.keys() ?? []] : []
    const direct = links.filter(id => visibleIds.has(id))
    const behind = focusId ? companiesBehind(model, focusId, visibleIds).filter(id => visibleIds.has(id)) : []
    return { direct, behind, neighborIds: withCompanies ? [...direct, ...behind] : direct, indirectIds: new Set(withCompanies ? behind : []) }
  }, [model, focusId, visibleIds, withCompanies])
  const chips = useMemo(() => {
    const total = new Map<NodeGroup, number>(), shown = new Map<NodeGroup, number>()
    if (focusId) for (const id of model.links.get(focusId)?.keys() ?? []) { const group = model.nodesById.get(id)!.group; total.set(group, (total.get(group) ?? 0) + 1) }
    for (const id of direct) { const group = model.nodesById.get(id)!.group; shown.set(group, (shown.get(group) ?? 0) + 1) }
    return SECTOR_ORDER.filter(group => total.has(group)).map(group => ({ group, total: total.get(group)!, shown: shown.get(group) ?? 0 }))
  }, [model, focusId, direct])
  const sharedCount = useMemo(() => focusId && model.nodesById.get(focusId)?.group === 'condition'
    ? direct.filter(id => model.conditionsOf.get(id)!.some(condition => condition !== focusId)).length : 0, [model, focusId, direct])

  // A type that a filter has emptied can no longer be picked out.
  const emphasis = chosen && (chosen.shared ? sharedCount : chips.find(chip => chip.group === chosen.group)?.shown) ? chosen : null

  useEffect(() => {
    const engine = new AtlasEngine(boxRef.current!, {
      onSelect: id => latest.current.onSelect(id), onBack: () => latest.current.onBack(),
      onDrawn: () => latest.current.onDrawn(), onMoved: count => latest.current.onMoved(count),
    })
    engineRef.current = engine
    if (import.meta.env.DEV) (window as unknown as { __atlas?: AtlasEngine }).__atlas = engine
    return () => { engine.destroy(); engineRef.current = null }
  }, [])
  useEffect(() => {
    engineRef.current?.show({ model, layout: layoutName, visibleIds, focusId, neighborIds, indirectIds, emphasis, dark: darkMode, largeText: accessibilityMode })
  }, [model, layoutName, visibleIds, focusId, neighborIds, indirectIds, emphasis, darkMode, accessibilityMode])
  useEffect(() => { if (fitRequest) engineRef.current?.fit(true, true) }, [fitRequest])
  useEffect(() => { if (resetRequest) engineRef.current?.resetMoved() }, [resetRequest])

  useEffect(() => {
    if (!focusId) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[role="dialog"]') || /^(INPUT|SELECT|TEXTAREA)$/.test((event.target as HTMLElement).tagName)) return
      latest.current.onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focusId])

  const focus = focusId ? model.nodesById.get(focusId) : undefined
  const press = (next: NonNullable<Emphasis>) => setEmphasis(current => current?.group === next.group && current?.shared === next.shared ? null : next)
  const undated = layoutName === 'timeline' && focus && neighborIds.length > 60 && neighborIds.some(id => ['condition', 'company'].includes(model.nodesById.get(id)!.group))
  return <>
    <AtlasContents model={model} visibleIds={visibleIds} focusId={focusId} neighborIds={neighborIds} indirect={indirectIds.size > 0} onSelect={onSelect} onBack={onBack} onHome={onHome} />
    {focus && <div className="atlas-focus-bar">
      <nav aria-label="Path on the map"><ol>
        <li><button type="button" onClick={onHome}>Whole map</button></li>
        {trail.slice(-4).map(id => <li key={id}>{id === focusId ? <strong aria-current="true">{nodeName(focus)}</strong> : <button type="button" onClick={() => onSelect(id)}>{nodeName(model.nodesById.get(id)!)}</button>}</li>)}
      </ol></nav>
      <div className="atlas-focus-chips" role="group" aria-label="Connections in view">
        {chips.map(({ group, total, shown }) => <button key={group} type="button" aria-pressed={emphasis?.group === group} disabled={!shown} onClick={() => press({ group })} title={`Pick out ${SECTOR_TITLE[group].toLowerCase()}`}>
          <i style={{ background: GROUP_META[group].color }} />{SECTOR_TITLE[group]} <b>{shown === total ? total : `${shown} of ${total}`}</b>
        </button>)}
        {sharedCount > 0 && <button type="button" aria-pressed={Boolean(emphasis?.shared)} onClick={() => press({ shared: true })} title="Pick out entries that are also recorded for another condition">Also in other conditions <b>{sharedCount}</b></button>}
        {behind.length > 0 && <button type="button" className="indirect" aria-pressed={withCompanies} onClick={() => setWithCompanies(value => !value)} title="Companies are linked to the products, not to the condition itself">{withCompanies ? '−' : '+'} {COMPANIES_BEHIND} <b>{behind.length}</b></button>}
      </div>
      {undated && <small>Conditions and companies have no date, so Timeline leaves them out here.</small>}
    </div>}
    <div ref={boxRef} className="graph-canvas" role="img" aria-label="Interactive structural heart map. The Atlas contents list before it opens the same entries by keyboard." />
    <p className="visually-hidden" role="status">{focus ? `${nodeName(focus)}: ${chips.map(chip => `${chip.shown} ${SECTOR_TITLE[chip.group].toLowerCase()}`).join(', ') || 'no connections in view'}` : ''}</p>
    <div className="atlas-zoom" role="group" aria-label="Zoom">
      <button type="button" onClick={() => engineRef.current?.zoomBy(1.5)} aria-label="Zoom in">+</button>
      <button type="button" onClick={() => engineRef.current?.zoomBy(1 / 1.5)} aria-label="Zoom out">−</button>
    </div>
    {!visibleIds.size && <p className="graph-empty" role="status">No entries match these filters.</p>}
  </>
}
