import { useEffect, useMemo, useRef } from 'react'
import type Cytoscape from 'cytoscape'
import cytoscape from 'cytoscape'
import { buildStylesheet } from '../graph/cytoscapeStyles'
import { GROUP_META, GROUP_ORDER } from '../graph/palette'
import { buildScene, sceneBounds, type AtlasModel, type Bounds, type Scene, type SceneEdge, type SceneNode, type SceneNodeKind } from '../graph/scene'
import type { LayoutName } from '../graph/layouts'

interface Props {
  model: AtlasModel
  visibleIds: Set<string>
  showDrafts: boolean
  selectedId: string | null
  highlightedIds: Set<string>
  layoutName: LayoutName
  openClusters: string[]
  accessibilityMode: boolean
  darkMode: boolean
  /** Changes when the reader asks for the whole map. */
  fitRequest: number
  onSelect: (id: string | null) => void
  onToggleCluster: (id: string) => void
  /** Called when a scene is fully drawn. */
  onDrawn: () => void
}

/** Order of first appearance: hubs give the map its shape before anything else is drawn. */
const DRAW_ORDER: SceneNodeKind[] = ['hub', 'axis', 'cluster', 'panel', 'close', 'entity']
/** Time spent adding elements before the browser gets to paint. */
const FRAME_BUDGET_MS = 12
const BATCH = 14
const PADDING = 28
const LANE_NAMES_WIDTH = 214
/** Below these scales a fitted view is unreadable, so the map opens closer and pans. */
const READABLE_ZOOM: Record<LayoutName, number> = { islands: 0.34, timeline: 0.3 }
const CLOSE_UP_ZOOM: Record<LayoutName, number> = { islands: 0.5, timeline: 0.46 }

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Pannable: dragging a shape moves the map, since places are fixed. */
function nodeElement(node: SceneNode): Cytoscape.ElementDefinition {
  const { x, y, mix, ...data } = node
  // Nested clusters lie above the one that holds them.
  const depth = node.id.split('/').length
  const shares = mix ? Object.fromEntries(GROUP_ORDER.map((group, index) => [`mix${index}`, mix[group] ?? 0])) : undefined
  // The title sits inside the top edge of its panel.
  const titleOffset = node.kind === 'panel' ? node.label.split('\n').length * node.font * 1.14 + 18 : undefined
  return { group: 'nodes', data: { ...data, ...shares, mixed: Boolean(mix), ...(titleOffset ? { titleOffset, depth: 9 + depth } : {}) }, position: { x, y }, pannable: true }
}

const edgeElement = (edge: SceneEdge): Cytoscape.ElementDefinition => ({ group: 'edges', data: { ...edge } })
const sameData = (element: Cytoscape.SingularElementArgument, data: Record<string, unknown>) => Object.keys(data).every(key => element.data(key) === data[key])

export default function GraphCanvas(props: Props) {
  const { model, visibleIds, showDrafts, selectedId, highlightedIds, layoutName, openClusters, accessibilityMode, darkMode, fitRequest } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const lanesRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Cytoscape.Core | null>(null)
  const latest = useRef(props)
  latest.current = props
  const drawnRef = useRef<{ model: AtlasModel; scene: Scene; layoutName: LayoutName; visibleIds: Set<string>; openClusters: string[]; accessibilityMode: boolean } | null>(null)
  const runRef = useRef(0)

  const scene = useMemo(
    () => buildScene(model, { layout: layoutName, visibleIds, openIds: openClusters, selectedId, showDrafts, accessibilityMode }),
    [model, layoutName, visibleIds, openClusters, selectedId, showDrafts, accessibilityMode],
  )
  const sceneRef = useRef(scene)
  sceneRef.current = scene

  function placeLanes() {
    const cy = cyRef.current, box = lanesRef.current
    if (!cy || !box) return
    const zoom = cy.zoom(), top = cy.pan().y
    for (const [index, lane] of sceneRef.current.lanes.entries()) {
      const label = box.children[index] as HTMLElement | undefined
      if (label) label.style.transform = `translateY(${lane.y * zoom + top}px) translateY(-50%)`
    }
  }

  function moveTo(view: { zoom: number; pan: { x: number; y: number } }, animate: boolean) {
    const cy = cyRef.current!
    cy.stop()
    if (animate && !calm()) cy.animate(view, { duration: 280, easing: 'ease-out' })
    else cy.viewport(view)
  }

  /** Viewport that shows a box, at a scale between the two limits. */
  function viewOf(box: Bounds, limits: { min?: number; max?: number } = {}) {
    const cy = cyRef.current!
    // Row names of the Timeline sit over the left edge.
    const left = latest.current.layoutName === 'timeline' && cy.width() > 700 ? LANE_NAMES_WIDTH : PADDING
    const fit = Math.min((cy.width() - PADDING - left) / (box.x2 - box.x1), (cy.height() - PADDING * 2) / (box.y2 - box.y1))
    const zoom = Math.max(limits.min ?? 0, Math.min(limits.max ?? 1.4, fit))
    return { zoom, pan: { x: (cy.width() + left - PADDING) / 2 - (box.x1 + box.x2) / 2 * zoom, y: cy.height() / 2 - (box.y1 + box.y2) / 2 * zoom } }
  }

  function frame(readable: boolean, animate: boolean) {
    const cy = cyRef.current!
    const { nodes, small } = sceneRef.current
    const { selectedId, layoutName } = latest.current
    if (!nodes.length) return
    const bounds = sceneBounds(nodes)
    const whole = viewOf(bounds)
    cy.minZoom(Math.min(0.12, whole.zoom * 0.8))
    const selected = selectedId ? nodes.find(node => node.id === selectedId) : undefined
    if (!readable) return moveTo(whole, animate)
    if (selected && nodes.length > 1) return moveTo(viewOf(sceneBounds([selected]), { max: 0.85 }), animate)
    // Entry names are smaller than the numbers of a closed Timeline.
    if (whole.zoom >= (layoutName === 'timeline' && small ? 0.5 : READABLE_ZOOM[layoutName])) return moveTo(whole, animate)
    if (layoutName === 'timeline') {
      // Open on the most recent years, with the axis at the bottom edge when the rows are taller than the screen.
      const zoom = small ? 0.65 : Math.max(0.38, Math.min(CLOSE_UP_ZOOM.timeline, (cy.height() - PADDING * 2) / (bounds.y2 - bounds.y1)))
      const tall = (bounds.y2 - bounds.y1) * zoom > cy.height() - PADDING * 2
      return moveTo({ zoom, pan: { x: cy.width() - PADDING - bounds.x2 * zoom, y: tall ? cy.height() - PADDING - bounds.y2 * zoom : viewOf(bounds, { min: zoom, max: zoom }).pan.y } }, animate)
    }
    const zoom = CLOSE_UP_ZOOM.islands
    const hubs = nodes.filter(node => node.kind === 'hub')
    const largest = nodes.filter(node => node.kind === 'cluster').sort((a, b) => b.w - a.w)[0]
    // Start on the island with the largest cluster; the rest is a pan or a Fit away.
    const start = !small && largest ? [largest, ...hubs.filter(hub => Math.hypot(hub.x - largest.x, hub.y - largest.y) < 260)] : nodes
    moveTo(viewOf(sceneBounds(start), { min: zoom, max: zoom }), animate)
  }

  // Create an empty map once; the next effect draws the scene in steps.
  useEffect(() => {
    if (!containerRef.current) return
    const cy = cytoscape({
      container: containerRef.current,
      style: buildStylesheet({ darkMode: latest.current.darkMode }),
      layout: { name: 'preset', fit: false },
      minZoom: 0.12,
      maxZoom: 3,
      autoungrabify: true,
      boxSelectionEnabled: false,
    })
    cyRef.current = cy
    drawnRef.current = null
    if (import.meta.env.DEV) (window as unknown as { __cy?: Cytoscape.Core }).__cy = cy
    cy.on('viewport', placeLanes)
    cy.on('tap', event => {
      if (event.target === cy) { latest.current.onSelect(null); return }
      if (!event.target.isNode()) return
      const kind: SceneNodeKind = event.target.data('kind')
      if (kind === 'cluster') latest.current.onToggleCluster(event.target.id())
      else if (kind === 'close') latest.current.onToggleCluster(event.target.id().slice(2))
      else if (kind === 'panel') latest.current.onSelect(null)
      else latest.current.onSelect(event.target.id())
    })
    const pointer = (value: string) => () => { if (containerRef.current) containerRef.current.style.cursor = value }
    cy.on('mouseover', 'node[kind != "panel"]', pointer('pointer'))
    cy.on('mouseout', 'node[kind != "panel"]', pointer(''))
    const observer = new ResizeObserver(() => { cy.resize(); placeLanes() })
    observer.observe(containerRef.current)
    document.fonts?.ready.then(() => {
      if (cyRef.current === cy) cy.style(buildStylesheet({ darkMode: latest.current.darkMode, fontReady: true })).update()
    })
    return () => {
      runRef.current++
      observer.disconnect()
      cy.destroy()
      cyRef.current = null
    }
  }, [])

  // A theme change recolors in place; positions, filters and selection stay.
  useEffect(() => {
    cyRef.current?.style(buildStylesheet({ darkMode, fontReady: document.fonts?.status !== 'loading' })).update()
  }, [darkMode])

  // Bring the canvas from what is drawn to the new scene.
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const run = ++runRef.current
    const before = drawnRef.current
    drawnRef.current = { model, scene, layoutName, visibleIds, openClusters, accessibilityMode }
    const next = new Map(scene.nodes.map(node => [node.id, node]))
    const nextEdges = new Map(scene.edges.map(edge => [edge.id, edge]))
    const sameMap = before?.layoutName === layoutName && before.model === model
    cy.batch(() => {
      cy.edges().filter(edge => !nextEdges.has(edge.id())).remove()
      cy.nodes().filter(node => !next.has(node.id())).remove()
      cy.nodes().forEach(element => {
        const { data, position } = nodeElement(next.get(element.id())!)
        if (!sameData(element, data)) element.data(data)
        const from = element.position()
        element.stop(true)
        if (from.x === position!.x && from.y === position!.y) return
        if (sameMap && !calm()) element.animate({ position: position! }, { duration: 280, easing: 'ease-out' })
        else element.position(position!)
      })
      // The label of a kept bundle changes with the filters.
      cy.edges().forEach(element => {
        const { data } = edgeElement(nextEdges.get(element.id())!)
        if (!sameData(element, data)) element.data(data)
      })
    })
    placeLanes()

    if (!before || !sameMap || before.visibleIds !== visibleIds || before.accessibilityMode !== accessibilityMode) frame(true, false)
    else if (before.openClusters !== openClusters) {
      const opened = openClusters.filter(id => !before.openClusters.includes(id)).pop()
      const closed = before.openClusters.filter(id => !openClusters.includes(id))[0]
      const selected = latest.current.selectedId
      const target = opened ? next.get(`p:${opened}`) ?? next.get(opened) : undefined
      const revealed = selected && !before.scene.nodes.some(node => node.id === selected) ? next.get(selected) : undefined
      if (revealed) moveTo(viewOf(sceneBounds([revealed]), { max: 0.85 }), true)
      else if (target) moveTo(viewOf(sceneBounds([target]), { min: 0.3, max: 1.1 }), true)
      else if (!opened && closed) {
        const place = next.get(closed)
        if (place && openClusters.length) moveTo(viewOf(sceneBounds([place]), { max: 0.55 }), true)
        else frame(true, true)
      }
    }

    const queue = DRAW_ORDER.flatMap(kind => scene.nodes.filter(node => node.kind === kind && cy.getElementById(node.id).empty()))
    const edgeQueue = scene.edges.filter(edge => cy.getElementById(edge.id).empty())
    let index = 0, edgeIndex = 0
    const step = () => {
      if (run !== runRef.current || cyRef.current !== cy) return
      const start = performance.now()
      do {
        if (index < queue.length) {
          // One kind at a time, so each step of the map appears complete.
          const kind = queue[index].kind
          let end = index
          while (end < queue.length && end < index + (kind === 'hub' ? 40 : BATCH) && queue[end].kind === kind) end++
          cy.add(queue.slice(index, end).map(nodeElement))
          index = end
        } else if (edgeIndex < edgeQueue.length) {
          cy.add(edgeQueue.slice(edgeIndex, edgeIndex + BATCH * 3).map(edgeElement))
          edgeIndex += BATCH * 3
        }
      } while ((index < queue.length || edgeIndex < edgeQueue.length) && index > 0 && performance.now() - start < FRAME_BUDGET_MS && queue[index - 1]?.kind !== 'hub')
      applyFocus()
      if (index < queue.length || edgeIndex < edgeQueue.length) requestAnimationFrame(step)
      else latest.current.onDrawn()
    }
    step()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene])

  // Neighborhood highlight for a selected node, or a ring around topic matches.
  function applyFocus() {
    const cy = cyRef.current
    if (!cy) return
    const { selectedId, highlightedIds } = latest.current
    cy.batch(() => {
      cy.elements().removeClass('faded sel news-hit hl')
      const node = selectedId ? cy.getElementById(selectedId) : undefined
      if (node?.nonempty()) {
        const connections = node.connectedEdges()
        const hood = node.union(connections).union(connections.connectedNodes())
        cy.elements().not(hood).not('[kind = "panel"], [kind = "close"], [kind = "axis"]').addClass('faded')
        node.addClass('sel')
        connections.addClass('hl')
      } else {
        for (const id of highlightedIds) cy.getElementById(id).addClass('news-hit')
      }
    })
  }
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    applyFocus()
    const target = selectedId ? sceneRef.current.nodes.find(node => node.id === selectedId) : undefined
    if (!target) return
    cy.resize() // the detail panel can narrow the map
    const zoom = Math.max(cy.zoom(), 0.6)
    moveTo({ zoom, pan: { x: cy.width() / 2 - target.x * zoom, y: cy.height() / 2 - target.y * zoom } }, true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightedIds, selectedId])

  useEffect(() => { if (fitRequest && cyRef.current) frame(false, true) }, [fitRequest])

  return <>
    <div ref={containerRef} className="graph-canvas" role="img" aria-label="Interactive structural heart map. The Atlas contents list before it opens the same clusters and entries by keyboard." />
    {scene.lanes.length > 0 && <div ref={lanesRef} className="graph-lanes" aria-hidden="true">
      {scene.lanes.map(lane => <span key={lane.id}><i style={{ background: GROUP_META[lane.group].color }} />{lane.label}</span>)}
    </div>}
    {!scene.nodes.length && <p className="graph-empty" role="status">{layoutName === 'timeline' && visibleIds.size > 0 ? 'None of these entries has a recorded date.' : 'No entries match these filters.'}</p>}
  </>
}
