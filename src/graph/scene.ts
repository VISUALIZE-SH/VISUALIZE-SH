import type { EdgeRelationship, GraphEdgeData, GraphNodeData, NodeGroup } from '../types/entities'
import { atlasTargetLabels, edgesBySource, islandConditionLabel } from '../data/atlas-targets'
import { buildAtlasClusters, type AtlasClusters, type Cluster } from './clusters'
import { conditionOrder } from './stableIslands'
import type { LayoutName } from './layouts'

/** Up to this many entries, every cluster opens by itself and all links are drawn. */
export const SMALL_VIEW_MAX = 120

export type SceneNodeKind = 'hub' | 'entity' | 'cluster' | 'panel' | 'close' | 'axis'

/** One drawn element. Every size is in map units and set here, so drawing never measures text. */
export interface SceneNode {
  id: string
  kind: SceneNodeKind
  x: number
  y: number
  w: number
  h: number
  label: string
  font: number
  /** Widest line the label may use. */
  wrap: number
  group?: NodeGroup
  /** Entries inside a cluster or an open panel that pass the filters. */
  count?: number
  isDraft?: boolean
  isHalted?: boolean
  isRetired?: boolean
  shared?: boolean
  /** Share of each entity type inside a mixed cluster, as percentages. */
  mix?: Partial<Record<NodeGroup, number>>
}

export interface SceneEdge {
  id: string
  source: string
  target: string
  kind: 'link' | 'relation' | 'bundle'
  relationship?: EdgeRelationship
  isDraft?: boolean
  label?: string
}

export interface Scene {
  nodes: SceneNode[]
  edges: SceneEdge[]
  /** Row names of the Timeline and where they go: the middle of the row, or its top when entries fill it. */
  lanes: { id: string; label: string; group: NodeGroup; y: number }[]
  /** Clusters that are open in this view, including those opened automatically. */
  open: Set<string>
  /** True when the view is small enough to show every entry. */
  small: boolean
}

export interface SceneOptions {
  layout: LayoutName
  visibleIds: Set<string>
  openIds: Iterable<string>
  selectedId?: string | null
  showDrafts?: boolean
  accessibilityMode?: boolean
}

interface Circle { id: string; x: number; y: number; r: number }

export interface AtlasModel {
  clusters: AtlasClusters
  nodesById: Map<string, GraphNodeData>
  edges: GraphEdgeData[]
  edgesByNode: Map<string, GraphEdgeData[]>
  edgesBySource: Map<string, GraphEdgeData[]>
  /** Closed overview: hubs, clusters and bridges at their fixed places. */
  overview: Circle[]
  hubs: Set<string>
}

const HUB_RADIUS = 76
const GAP = 9
const ISLAND_GAP = 20
const SETTLE_STEPS = 420
const TAU = Math.PI * 2

/** Circle sized by the number of entries, large enough for a two-word name. */
export const clusterRadius = (count: number) => 46 + 2.9 * Math.sqrt(count)

/** Place circles around a center, each at the nearest free spot. `fixed` circles never move. */
function packAround(circles: { id: string; r: number }[], fixed: Circle[] = []): Circle[] {
  const placed = [...fixed]
  for (const [index, { id, r }] of circles.entries()) {
    if (!placed.length) { placed.push({ id, r, x: 0, y: 0 }); continue }
    let spot: Circle | undefined
    for (let distance = placed[0].r + r + GAP; !spot; distance += 7) {
      for (let step = 0; step < 48; step++) {
        const angle = -Math.PI / 2 + index * 1.1 + step * TAU / 48
        const candidate = { id, r, x: Math.cos(angle) * distance, y: Math.sin(angle) * distance * 0.94 }
        if (placed.every(other => Math.hypot(candidate.x - other.x, candidate.y - other.y) >= r + other.r + GAP)) { spot = candidate; break }
      }
    }
    placed.push(spot)
  }
  return placed
}

/** Smallest circle around the origin of the packed group, after centering it. */
function centered(circles: Circle[]): { circles: Circle[]; r: number } {
  const x = (Math.min(...circles.map(c => c.x - c.r)) + Math.max(...circles.map(c => c.x + c.r))) / 2
  const y = (Math.min(...circles.map(c => c.y - c.r)) + Math.max(...circles.map(c => c.y + c.r))) / 2
  const moved = circles.map(c => ({ ...c, x: c.x - x, y: c.y - y }))
  return { circles: moved, r: Math.max(...moved.map(c => Math.hypot(c.x, c.y) + c.r)) }
}

/**
 * Fixed overview. Related conditions start next to each other, then islands
 * settle together as rigid groups; bridge clusters are drawn to the middle of
 * their conditions. The map of all entries never depends on filters. A small
 * view passes the sizes of its open panels; clusters of radius 0 are left out.
 */
function buildOverview(clusters: AtlasClusters, conditions: GraphNodeData[], radiusOf = (cluster: Cluster) => clusterRadius(cluster.members.length)): Circle[] {
  const order = conditionOrder(conditions)
  const rank = new Map(order.map((node, index) => [node.id, index]))
  const islands = [...clusters.islands].sort((a, b) => (rank.get(a.conditionId ?? '') ?? 999) - (rank.get(b.conditionId ?? '') ?? 999)).flatMap((island, index) => {
    const hub = island.conditionId && rank.has(island.conditionId) ? [{ id: island.conditionId, x: 0, y: 0, r: HUB_RADIUS }] : []
    const own = island.clusters.map(c => ({ id: c.id, r: radiusOf(c) })).filter(c => c.r)
    if (!hub.length && !own.length) return []
    const packed = centered(packAround(own, hub))
    return [{ id: island.conditionId ?? `island:${index}`, parts: packed.circles, r: packed.r, x: 0, y: 0 }]
  })
  const rowCount = Math.max(1, Math.round(Math.sqrt(islands.length / 1.9)))
  const perRow = Math.ceil(islands.length / rowCount)
  let y = 0
  for (let row = 0; row < rowCount; row++) {
    const items = islands.slice(row * perRow, (row + 1) * perRow)
    if (!items.length) break
    const height = Math.max(...items.map(item => item.r))
    const width = items.reduce((sum, item) => sum + 2 * item.r + ISLAND_GAP, 0)
    let x = -width / 2
    y += height
    for (const item of items) { item.x = (row % 2 ? -1 : 1) * (x + item.r); item.y = y; x += 2 * item.r + ISLAND_GAP }
    y += height + ISLAND_GAP
  }
  for (const item of islands) item.y -= y / 2

  type Body = Circle & { parts: Circle[]; between?: Circle[] }
  const byId = new Map<string, Body>(islands.map(item => [item.id, item]))
  const bridges: Body[] = clusters.bridges.flatMap(({ conditionIds, cluster }, index) => {
    const r = radiusOf(cluster)
    if (!r) return []
    const between = conditionIds.flatMap(id => byId.get(id) ?? [])
    const at = between.length ? { x: mean(between.map(b => b.x)), y: mean(between.map(b => b.y)) } : { x: index * 10, y: index * 7 }
    return [{ id: cluster.id, r, ...at, between, parts: [{ id: cluster.id, x: 0, y: 0, r }] }]
  })
  const bodies: Body[] = [...islands, ...bridges]
  for (let step = 0; step < SETTLE_STEPS; step++) {
    // The last steps only separate what still touches.
    if (step < SETTLE_STEPS - 120) {
      for (const body of bodies) { body.x *= 0.986; body.y *= 0.976 }
      for (const bridge of bridges) {
        if (!bridge.between!.length) continue
        const x = mean(bridge.between!.map(b => b.x)), y = mean(bridge.between!.map(b => b.y))
        bridge.x += (x - bridge.x) * 0.2
        bridge.y += (y - bridge.y) * 0.2
        for (const end of bridge.between!) { end.x += (x - end.x) * 0.012; end.y += (y - end.y) * 0.012 }
      }
    }
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j]
      if (Math.hypot(b.x - a.x, b.y - a.y) >= a.r + b.r + ISLAND_GAP) continue
      const share = a.r * a.r / (a.r * a.r + b.r * b.r)
      for (const p of a.parts) for (const q of b.parts) {
        const dx = b.x + q.x - a.x - p.x || 0.01, dy = b.y + q.y - a.y - p.y || 0.01
        const distance = Math.hypot(dx, dy)
        const overlap = p.r + q.r + ISLAND_GAP - distance
        if (overlap <= 0) continue
        a.x -= dx / distance * overlap * (1 - share); a.y -= dy / distance * overlap * (1 - share)
        b.x += dx / distance * overlap * share; b.y += dy / distance * overlap * share
      }
    }
  }
  const placed = islands.flatMap(item => item.parts.map(part => ({ ...part, x: part.x + item.x, y: part.y + item.y })))
  // Bridges end at the free spot closest to where they settled.
  for (const { id, x, y, r } of bridges) {
    const free = (spot: Circle) => placed.every(other => Math.hypot(spot.x - other.x, spot.y - other.y) >= r + other.r + GAP)
    let spot: Circle = { id, x, y, r }
    for (let distance = 8; !free(spot); distance += 8) {
      for (let step = 0; step < 36 && !free(spot); step++) spot = { id, r, x: x + Math.cos(step * TAU / 36) * distance, y: y + Math.sin(step * TAU / 36) * distance }
    }
    placed.push(spot)
  }
  return placed
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

/** Model of the whole map, or with `focus` of one condition and the entries recorded against it. */
export function buildAtlasModel(allNodes: GraphNodeData[], edges: GraphEdgeData[], focus?: { conditionId: string; ids: Set<string> }): AtlasModel {
  const nodes = focus ? allNodes.filter(node => focus.ids.has(node.id)) : allNodes
  const clusters = buildAtlasClusters(nodes, edges, focus?.conditionId)
  const edgesByNode = new Map<string, GraphEdgeData[]>()
  for (const edge of edges) for (const id of [edge.source, edge.target]) {
    const own = edgesByNode.get(id)
    if (own) own.push(edge)
    else edgesByNode.set(id, [edge])
  }
  const conditions = nodes.filter(node => node.group === 'condition')
  return {
    clusters, edges, edgesByNode, edgesBySource: edgesBySource(edges),
    nodesById: new Map(allNodes.map(node => [node.id, node])),
    overview: buildOverview(clusters, conditions),
    hubs: new Set(conditions.map(node => node.id)),
  }
}

/** Clusters to open, outermost first, so an entry becomes visible. */
export function clusterPath(model: AtlasModel, layout: LayoutName, id: string): string[] {
  return (layout === 'timeline' ? model.clusters.timelinePath : model.clusters.islandPath).get(id) ?? []
}

/** Whether every entry that passes the filters is drawn without closed clusters. */
export function isSmallView(model: AtlasModel, layout: LayoutName, visible: Set<string>): boolean {
  const paths = layout === 'timeline' ? model.clusters.timelinePath : model.clusters.islandPath
  let entries = 0
  for (const id of visible) if (paths.has(id) && ++entries > SMALL_VIEW_MAX) return false
  return true
}

/** Most entries drawn at once by opened clusters. */
export const OPEN_ENTRY_MAX = 300

/** Open clusters so that all of `path` is open, closing the oldest ones when too many entries would be drawn. */
export function openClusters(model: AtlasModel, open: string[], path: string[]): string[] {
  if (path.every(id => open.includes(id))) return open
  let next = [...open.filter(id => !path.includes(id)), ...path]
  const size = (id: string) => { const cluster = model.clusters.clusterById.get(id); return cluster && !cluster.children ? cluster.members.length : 0 }
  const total = () => next.reduce((sum, id) => sum + size(id), 0)
  while (total() > OPEN_ENTRY_MAX) {
    const oldest = next.find(id => size(id) && !path.includes(id))
    if (!oldest) break
    next = next.filter(id => id !== oldest)
  }
  return next
}

/** Open or close one cluster; closing also closes the clusters inside it. */
export function toggleCluster(model: AtlasModel, open: string[], id: string): string[] {
  return open.includes(id) ? open.filter(other => other !== id && !other.startsWith(`${id}/`)) : openClusters(model, open, [id])
}

// ---------------------------------------------------------------------------
// Entry footprints
// ---------------------------------------------------------------------------
const CELL_WIDTH = 200
const LABEL_WIDTH = 176
const MAX_LINES = 4
const LINE_HEIGHT = 1.18
const PANEL_PAD = 26

/** Label width in ems, rounded up for the map's sans-serif face and its fallbacks. */
function textEms(text: string): number {
  let width = 0
  for (const char of text) width += /[A-ZWM@%&—]/.test(char) ? 0.68 : /[ilj.,:;'|!()[\] ]/.test(char) ? 0.3 : /[mw]/.test(char) ? 0.84 : 0.55
  return width
}

/** Break a label into lines that fit, shortening one that needs more than `MAX_LINES`. */
export function wrapLabel(label: string, font: number, width = LABEL_WIDTH, maxLines = MAX_LINES): string[] {
  const limit = width / font
  const lines: string[] = []
  for (const paragraph of label.split('\n')) {
    let line = ''
    for (let word of paragraph.split(/\s+/)) {
      while (textEms(word) > limit) { // a single word wider than the label
        let cut = word.length - 1
        while (cut > 1 && textEms(word.slice(0, cut)) > limit) cut--
        if (line) { lines.push(line); line = '' }
        lines.push(word.slice(0, cut))
        word = word.slice(cut)
      }
      const next = line ? `${line} ${word}` : word
      if (textEms(next) > limit) { lines.push(line); line = word } else line = next
    }
    if (line) lines.push(line)
  }
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s,;:(–-]+$/, '').slice(0, -1)}…`
  return kept
}

/** Largest size at which whole words fit; hub and cluster names are never broken or shortened. */
function fitLabel(label: string, sizes: { from: number; to: number }, width: number, maxLines: number): { font: number; lines: string[] } {
  for (let font = sizes.from; ; font--) {
    const lines: string[] = []
    for (const word of label.split(/\s+/)) {
      const last = lines[lines.length - 1]
      if (last && textEms(`${last} ${word}`) * font <= width) lines[lines.length - 1] = `${last} ${word}`
      else lines.push(word)
    }
    if (font <= sizes.to || (lines.length <= maxLines && lines.every(line => textEms(line) * font <= width))) return { font, lines }
  }
}

interface Item extends Omit<SceneNode, 'x' | 'y'> { textHeight: number }

/** Entries grow with their number of recorded connections. */
const entitySize = (degree: number) => Math.round(24 + 5 * Math.sqrt(Math.min(degree, 16)))

function entityItem(model: AtlasModel, id: string, scale: number, showDrafts: boolean): Item {
  const node = model.nodesById.get(id)!
  const own = (model.edgesBySource.get(id) ?? []).filter(edge => showDrafts || !edge.isDraft)
  const { label, shared } = atlasTargetLabels(node, model.nodesById, own)
  const font = (17 + node.pulse * 0.5) * scale
  const [name, ...targets] = label.split('\n')
  const lines = [...wrapLabel(name, font, LABEL_WIDTH * scale), ...targets.flatMap(line => wrapLabel(line, font, LABEL_WIDTH * scale, 2))]
  return {
    id, kind: 'entity', w: entitySize(node.degree), h: entitySize(node.degree), label: lines.join('\n'), font, wrap: LABEL_WIDTH * scale * 1.15, group: node.group,
    isDraft: node.isDraft, isHalted: node.isHalted, isRetired: node.isRetired, shared,
    textHeight: lines.length * font * LINE_HEIGHT + 8,
  }
}

interface Block { w: number; h: number; nodes: SceneNode[]; /** Radius of a round block; others are measured to their corners. */ r?: number }

/** Entries in even rows (or, for the Timeline, in columns that keep date order), centered on the origin. */
function entryGrid(items: Item[], scale: number, byColumn = false, maxRows = 0): Block {
  const cellWidth = CELL_WIDTH * scale
  const cellHeight = 96 * scale
  const rows = byColumn
    ? Math.min(maxRows, Math.max(1, Math.ceil(Math.sqrt(items.length * cellWidth / cellHeight / 1.4))))
    : Math.max(1, Math.round(Math.sqrt(items.length * cellWidth / cellHeight / 1.9)))
  const columns = Math.ceil(items.length / rows)
  const at = (index: number) => byColumn ? { row: index % rows, column: Math.floor(index / rows) } : { row: Math.floor(index / columns), column: index % columns }
  const heights: number[] = []
  items.forEach((item, index) => { const { row } = at(index); heights[row] = Math.max(heights[row] ?? 0, item.h + item.textHeight + 20) })
  const height = heights.reduce((sum, value) => sum + value, 0)
  const width = columns * cellWidth
  const nodes = items.map((item, index) => {
    const { row, column } = at(index)
    const top = heights.slice(0, row).reduce((sum, value) => sum + value, 0)
    const { textHeight: _, ...node } = item
    return { ...node, x: -width / 2 + (column + 0.5) * cellWidth, y: -height / 2 + top + item.h / 2 + 8 }
  })
  return { w: width, h: height, nodes }
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------
interface Context {
  model: AtlasModel
  visible: Set<string>
  open: Set<string>
  scale: number
  showDrafts: boolean
  small: boolean
}

const shown = (cluster: Cluster, visible: Set<string>) => cluster.members.filter(id => visible.has(id))

function bubble(cluster: Cluster, count: number, scale: number, r = clusterRadius(cluster.members.length)): SceneNode {
  const { font, lines } = fitLabel(cluster.label, { from: scale > 1 ? 32 : 28, to: 20 }, r * 1.98, r > 60 ? 3 : 2)
  return { id: cluster.id, kind: 'cluster', x: 0, y: 0, w: r * 2, h: r * 2, label: [String(count), ...lines].join('\n'), font, wrap: r * 3, group: cluster.group, count }
}

const CLOSE_SIZE = 46

/** Panel behind the contents of an open cluster, with its name above them. */
function panel(cluster: Cluster, count: number, block: Block, { scale, small }: Context): Block {
  const font = 24 * scale
  const title = wrapLabel(`${cluster.title} (${count})`, font, Math.max(block.w - CLOSE_SIZE * 2, 240), 3)
  const head = title.length * font * LINE_HEIGHT + 14
  const w = Math.max(block.w, 330) + PANEL_PAD * 2, h = block.h + head + PANEL_PAD * 2
  const frame: SceneNode = { id: `p:${cluster.id}`, kind: 'panel', x: 0, y: 0, w, h, label: title.join('\n'), font, wrap: w, group: cluster.group, count }
  // A small view keeps every cluster open, so it has nothing to close.
  const close: SceneNode[] = small ? [] : [{ id: `x:${cluster.id}`, kind: 'close', x: w / 2 - CLOSE_SIZE * 0.7, y: -h / 2 + CLOSE_SIZE * 0.7, w: CLOSE_SIZE, h: CLOSE_SIZE, label: '✕', font: 28, wrap: 60 }]
  return { w, h, nodes: [frame, ...close, ...block.nodes.map(node => ({ ...node, y: node.y + head / 2 }))] }
}

/** What a cluster draws right now: a closed circle, or when open its only visible entry or a panel. */
function clusterBlock(context: Context, cluster: Cluster): Block | undefined {
  const { model, visible, open, scale, showDrafts } = context
  const ids = shown(cluster, visible)
  if (!ids.length) return undefined
  if (!open.has(cluster.id)) {
    const node = bubble(cluster, ids.length, scale)
    if (!cluster.group) {
      const mix: SceneNode['mix'] = {}
      for (const id of ids) { const group = model.nodesById.get(id)!.group; mix[group] = (mix[group] ?? 0) + 1 }
      for (const group of Object.keys(mix) as NodeGroup[]) mix[group] = Math.floor(mix[group]! * 1000 / ids.length) / 10
      node.mix = mix
    }
    return { w: node.w, h: node.h, r: node.w / 2, nodes: [node] }
  }
  if (ids.length === 1) return entryGrid([entityItem(model, ids[0], scale, showDrafts)], scale)
  // After filtering, a large cluster may fit in one panel without its inner clusters.
  if (!cluster.children || ids.length <= SMALL_LEAF) return panel(cluster, ids.length, entryGrid(ids.map(id => entityItem(model, id, scale, showDrafts)), scale), context)
  const children = cluster.children.filter(child => shown(child, visible).length)
  const slots = packAround(children.map(child => ({ id: child.id, r: clusterRadius(child.members.length) + 6 })))
  const blocks = new Map(children.map(child => [child.id, clusterBlock(context, child)!]))
  return panel(cluster, ids.length, boxed(spread(slots, blocks)), context)
}
const SMALL_LEAF = 60

function boxed(nodes: SceneNode[]): Block {
  const x1 = Math.min(...nodes.map(n => n.x - n.w / 2)), x2 = Math.max(...nodes.map(n => n.x + n.w / 2))
  const y1 = Math.min(...nodes.map(n => n.y - n.h / 2)), y2 = Math.max(...nodes.map(n => n.y + n.h / 2))
  return { w: x2 - x1, h: y2 - y1, nodes: nodes.map(n => ({ ...n, x: n.x - (x1 + x2) / 2, y: n.y - (y1 + y2) / 2 })) }
}

/**
 * Put each block at its circle. A block larger than its circle stays there and
 * moves everything else straight outward by the difference, so nothing that was
 * apart comes closer, and closing the cluster restores every place exactly.
 */
function spread(circles: Circle[], blocks: Map<string, Block>): SceneNode[] {
  const positions = new Map(circles.map(circle => [circle.id, { x: circle.x, y: circle.y }]))
  const growth = circles.flatMap(circle => {
    const block = blocks.get(circle.id)
    const extra = block ? blockRadius(block) - circle.r : 0
    return extra > 0.01 ? [{ id: circle.id, extra }] : []
  }).sort((a, b) => a.id < b.id ? -1 : 1)
  for (const { id, extra } of growth) {
    const center = { ...positions.get(id)! }
    for (const [other, point] of positions) {
      if (other === id) continue
      const dx = point.x - center.x, dy = point.y - center.y
      const distance = Math.hypot(dx, dy) || 1
      point.x += dx / distance * extra
      point.y += dy / distance * extra
    }
  }
  return circles.flatMap(circle => {
    const at = positions.get(circle.id)!
    return (blocks.get(circle.id)?.nodes ?? []).map(node => ({ ...node, x: node.x + at.x, y: node.y + at.y }))
  })
}

const blockRadius = (block: Block) => block.r ?? Math.hypot(block.w, block.h) / 2

function islandsScene(context: Context): SceneNode[] {
  const { model, visible, scale, small } = context
  const blocks = new Map<string, Block>()
  let circles = model.overview
  if (small) {
    // A small result is packed on its own, so it stays readable on one screen.
    const hubs = [...model.hubs].filter(id => visible.has(id)).map(id => model.nodesById.get(id)!)
    circles = buildOverview(model.clusters, hubs, cluster => {
      const block = clusterBlock(context, cluster)
      if (block) blocks.set(cluster.id, block)
      return block ? blockRadius(block) : 0
    })
  }
  for (const circle of circles) {
    if (blocks.has(circle.id)) continue
    if (model.hubs.has(circle.id)) {
      if (!visible.has(circle.id)) continue
      const node = model.nodesById.get(circle.id)!
      const { font, lines } = fitLabel(islandConditionLabel(node).replace(/\s*\([^)]*\)$/, ''), { from: scale > 1 ? 34 : 31, to: 21 }, HUB_RADIUS * 2.02, 4)
      blocks.set(circle.id, { w: HUB_RADIUS * 2, h: HUB_RADIUS * 2, r: HUB_RADIUS, nodes: [{
        id: circle.id, kind: 'hub', x: 0, y: 0, w: HUB_RADIUS * 2, h: HUB_RADIUS * 2, label: lines.join('\n'), font, wrap: HUB_RADIUS * 3,
        group: 'condition', isDraft: node.isDraft,
      }] })
      continue
    }
    const block = clusterBlock(context, model.clusters.clusterById.get(circle.id)!)
    if (block) blocks.set(circle.id, block)
  }
  return spread(circles, blocks)
}

const COLUMN_WIDTH = 104
const ROW_HEIGHT = 178
const TIMELINE_ROWS = 9

function timelineScene(context: Context): { nodes: SceneNode[]; lanes: Scene['lanes'] } {
  const { model, visible, open, scale, showDrafts, small } = context
  const { columns, lanes, cells } = model.clusters.timeline
  // A small result keeps only the years and rows it uses.
  const widths = columns.map((): number => small ? 0 : COLUMN_WIDTH), heights = lanes.map((): number => small ? 0 : ROW_HEIGHT)
  const blocks = cells.flatMap(cell => {
    const ids = shown(cell.cluster, visible)
    if (!ids.length) return []
    let block: Block
    if (open.has(cell.cluster.id)) {
      const grid = entryGrid(ids.map(id => entityItem(model, id, scale, showDrafts)), scale, true, TIMELINE_ROWS)
      block = ids.length === 1 ? grid : panel(cell.cluster, ids.length, grid, context)
    } else {
      const r = Math.min(49, 19 + 2.7 * Math.sqrt(ids.length))
      block = { w: r * 2, h: r * 2, nodes: [{ id: cell.cluster.id, kind: 'cluster', x: 0, y: 0, w: r * 2, h: r * 2, label: String(ids.length), font: scale > 1 ? 33 : 28, wrap: 140, group: cell.cluster.group, count: ids.length }] }
    }
    widths[cell.column] = Math.max(widths[cell.column], block.w + 24)
    heights[cell.lane] = Math.max(heights[cell.lane], block.h + 24)
    return [{ ...cell, block }]
  })
  const starts = (sizes: number[]) => { let sum = 0; return sizes.map(size => { sum += size; return sum - size / 2 }) }
  const xs = starts(widths), ys = starts(heights)
  const bottom = heights.reduce((sum, value) => sum + value, 0)
  const nodes = blocks.flatMap(({ column, lane, block }) => block.nodes.map(node => ({ ...node, x: node.x + xs[column], y: node.y + ys[lane] })))
  if (!nodes.length) return { nodes, lanes: [] }
  const axis = columns.flatMap((name, index): SceneNode[] => !widths[index] ? [] : [{
    id: `axis:${name}`, kind: 'axis', x: xs[index], y: bottom + 34, w: widths[index] - 10, h: 5, label: name.replace(' ', '\n'), font: scale > 1 ? 34 : 30, wrap: 110,
  }])
  return { nodes: [...axis, ...nodes], lanes: lanes.map((lane, index) => ({ ...lane, y: small ? ys[index] - heights[index] / 2 + 8 : ys[index] })).filter((_, index) => heights[index]) }
}

/**
 * Everything the Atlas draws for one state. Pure: the same model and options
 * give the same scene, whatever was opened or filtered before.
 */
export function buildScene(model: AtlasModel, options: SceneOptions): Scene {
  const { layout, visibleIds: visible, selectedId, showDrafts = true, accessibilityMode = false } = options
  const paths = layout === 'timeline' ? model.clusters.timelinePath : model.clusters.islandPath
  const small = isSmallView(model, layout, visible)
  const open = new Set(options.openIds)
  if (small) for (const id of visible) for (const cluster of paths.get(id) ?? []) open.add(cluster)
  const context: Context = { model, visible, open, scale: accessibilityMode ? 1.4 : 1, showDrafts, small }
  const { nodes, lanes } = layout === 'timeline' ? timelineScene(context) : { nodes: islandsScene(context), lanes: [] }

  const drawn = new Set(nodes.map(node => node.id))
  const edges: SceneEdge[] = []
  const linked = new Set<string>()
  // Membership lines from each hub to its own clusters and to the bridges it shares.
  if (layout === 'islands') {
    const link = (hub: string, cluster: Cluster) => {
      const target = drawn.has(cluster.id) ? cluster.id : drawn.has(`p:${cluster.id}`) ? `p:${cluster.id}` : undefined
      if (target && drawn.has(hub)) {
        edges.push({ id: `l:${hub}:${cluster.id}`, source: hub, target, kind: 'link' })
        if (hub === selectedId) linked.add(cluster.id)
      }
    }
    for (const island of model.clusters.islands) if (island.conditionId) for (const cluster of island.clusters) link(island.conditionId, cluster)
    for (const bridge of model.clusters.bridges) for (const id of bridge.conditionIds) link(id, bridge.cluster)
  }
  const relation = (edge: GraphEdgeData): SceneEdge => ({ id: edge.id, source: edge.source, target: edge.target, kind: 'relation', relationship: edge.relationship, isDraft: Boolean(edge.isDraft) })
  const recorded = (edge: GraphEdgeData) => (showDrafts || !edge.isDraft) && visible.has(edge.source) && visible.has(edge.target)
  if (small) {
    for (const edge of model.edges) if (recorded(edge) && drawn.has(edge.source) && drawn.has(edge.target)) edges.push(relation(edge))
  } else if (selectedId && drawn.has(selectedId)) {
    // Neighbors inside a closed cluster are counted on one line to that cluster.
    const bundles = new Map<string, Set<string>>()
    for (const edge of model.edgesByNode.get(selectedId) ?? []) {
      if (!recorded(edge)) continue
      const other = edge.source === selectedId ? edge.target : edge.source
      if (drawn.has(other)) { edges.push(relation(edge)); continue }
      const cluster = (paths.get(other) ?? []).find(id => drawn.has(id))
      if (!cluster || linked.has(cluster)) continue // a hub's own clusters already have a line and a count
      const own = bundles.get(cluster)
      if (own) own.add(other)
      else bundles.set(cluster, new Set([other]))
    }
    for (const [cluster, others] of bundles) edges.push({ id: `b:${selectedId}:${cluster}`, source: selectedId, target: cluster, kind: 'bundle', label: String(others.size) })
  }
  return { nodes, edges, lanes, open, small }
}

export interface Bounds { x1: number; y1: number; x2: number; y2: number }

/** Extent of the drawn elements, with room for the labels below entries and years. */
export function sceneBounds(nodes: SceneNode[]): Bounds {
  const bounds: Bounds = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }
  for (const node of nodes) {
    const below = node.kind === 'entity' || node.kind === 'axis'
    const halfWidth = node.kind === 'entity' ? Math.max(node.w, node.wrap) / 2 : node.w / 2
    bounds.x1 = Math.min(bounds.x1, node.x - halfWidth)
    bounds.x2 = Math.max(bounds.x2, node.x + halfWidth)
    bounds.y1 = Math.min(bounds.y1, node.y - node.h / 2)
    bounds.y2 = Math.max(bounds.y2, node.y + node.h / 2 + (below ? node.label.split('\n').length * node.font * LINE_HEIGHT + 8 : 0))
  }
  return bounds
}
