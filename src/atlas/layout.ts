import { conditionOrder } from '../graph/stableIslands'
import type { LayoutName } from '../graph/layouts'
import type { GraphNodeData, NodeGroup } from '../types/entities'
import { BAND_ORDER, nodeName, SECTOR_ORDER, SECTOR_TITLE, statusBand, TRIAL_STATES, trialState, type AtlasModel } from './model'

/**
 * Where everything goes. Pure functions: no canvas, no browser, no simulation.
 * One unit is one CSS pixel at zoom 1.
 */
export interface Place { id: string; x: number; y: number; r: number; /** Order of arrival, 0 to 1. */ wave: number }
export interface Caption { text: string; x: number; y: number; align: 'left' | 'right' | 'center'; size: number; bold?: boolean; group?: NodeGroup; /** Entry it names. */ id?: string; /** Line from the entry to its name. */ leader?: boolean; pill?: boolean }
export interface Wedge { group: NodeGroup; from: number; to: number; inner: number; outer: number }
export interface Island { id: string; label: string; x: number; y: number; r: number; hub: number; count: number }
export interface Axis { columns: { label: string; x: number; width: number }[]; lanes: { label: string; group: NodeGroup; y: number; height: number }[]; bottom: number }
export interface Box { x1: number; y1: number; x2: number; y2: number }
export interface Placement {
  places: Place[]
  captions: Caption[]
  wedges: Wedge[]
  islands: Island[]
  axis?: Axis
  /** Draw a line from the centre to every entry. */
  spokes: boolean
  bounds: Box
}

const TAU = Math.PI * 2
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const byName = (a: GraphNodeData, b: GraphNodeData) => a.label.localeCompare(b.label, 'en') || compare(a.id, b.id)
const byDate = (a: GraphNodeData, b: GraphNodeData) => compare(b.timelineDate ?? '', a.timelineDate ?? '') || byName(a, b)

/** Whole-map entry size: connections make an entry a little larger. */
export const entrySize = (node: GraphNodeData) => 3.6 + Math.min(2.6, Math.sqrt(node.degree) * 0.42)

function boxOf(points: { x: number; y: number; r?: number }[], margin = 0): Box {
  const box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }
  for (const { x, y, r = 0 } of points) {
    box.x1 = Math.min(box.x1, x - r); box.x2 = Math.max(box.x2, x + r)
    box.y1 = Math.min(box.y1, y - r); box.y2 = Math.max(box.y2, y + r)
  }
  return points.length ? { x1: box.x1 - margin, y1: box.y1 - margin, x2: box.x2 + margin, y2: box.y2 + margin } : { x1: -1, y1: -1, x2: 1, y2: 1 }
}

/** Rings of evenly spaced spots inside a wedge, from the inside out. */
function* wedgeSpots(from: number, to: number, start: number, pitch: number): Generator<{ angle: number; radius: number }, void> {
  for (let radius = start; ; radius += pitch) {
    const count = Math.max(1, Math.floor((to - from) * radius / pitch))
    for (let index = 0; index < count; index++) yield { angle: from + (to - from) * (index + 0.5) / count, radius }
  }
}

/** Angles in proportion to counts, with a floor so a single entry still has a visible sector. */
function sectorAngles(counts: number[], floor: number): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0)
  const raw = counts.map(count => Math.max(floor, count / total * TAU))
  const extra = raw.reduce((sum, angle) => sum + angle, 0) - TAU
  const spare = raw.reduce((sum, angle) => sum + Math.max(0, angle - floor), 0)
  return raw.map(angle => angle - (spare ? Math.max(0, angle - floor) / spare * extra : 0))
}

// ---------------------------------------------------------------- whole map

const MAP_PITCH = 11.5
const ISLAND_GAP = 20
/** A filtered map with this few entries has room for all of their names. */
export const SPACIOUS_MAX = 150

/** Every entry once, on the island of its first recorded condition. */
export function layoutIslands(model: AtlasModel, ids: Iterable<string>): Placement {
  const members = new Map<string, GraphNodeData[]>()
  for (const id of ids) {
    const node = model.nodesById.get(id)
    if (!node) continue
    const home = model.homeOf.get(id)!
    if (!members.has(home)) members.set(home, [])
    if (node.group !== 'condition') members.get(home)!.push(node)
  }
  const wide = 1.55
  const spacious = [...members.values()].reduce((sum, nodes) => sum + nodes.length, 0) <= SPACIOUS_MAX
  const pitch = spacious ? 44 : MAP_PITCH, inset = spacious ? 26 : 9
  const drafts = [...members].map(([home, nodes]) => {
    const condition = model.nodesById.get(home)
    const label = condition ? nodeName(condition) : 'No linked condition'
    const hub = 30 + Math.min(16, Math.sqrt(nodes.length) * 0.75)
    return { home, nodes, label, hub, r: spacious && nodes.length ? hub + inset + pitch * Math.ceil(Math.sqrt(((hub + inset) / pitch) ** 2 + nodes.length / Math.PI) - (hub + inset) / pitch) + 6 : Math.sqrt((hub + 6) ** 2 + nodes.length * MAP_PITCH ** 2 / Math.PI) + 10 }
  })
  const order = new Map(conditionOrder(drafts.flatMap(item => model.nodesById.get(item.home) ?? [])).map((node, index) => [node.id, index]))
  drafts.sort((a, b) => b.r - a.r || (order.get(a.home) ?? 99) - (order.get(b.home) ?? 99))
  // Islands that share entries sit close together.
  const shared = new Map<string, number>()
  for (const { nodes } of drafts) for (const node of nodes) {
    if (node.group === 'company') continue
    const conditions = model.conditionsOf.get(node.id)!
    for (const a of conditions) for (const b of conditions) if (a !== b) shared.set(`${a}|${b}`, (shared.get(`${a}|${b}`) ?? 0) + 1)
  }
  const islands: Island[] = []
  for (const item of drafts) {
    let best = { x: 0, y: 0, cost: Infinity }
    for (const other of islands) for (let step = 0; step < 40; step++) {
      const angle = step / 40 * TAU, distance = other.r + item.r + ISLAND_GAP
      const x = other.x + Math.cos(angle) * distance, y = other.y + Math.sin(angle) * distance
      let cost = Math.hypot(x / wide, y)
      for (const near of islands) {
        const gap = Math.hypot(near.x - x, near.y - y) - near.r - item.r
        if (gap < ISLAND_GAP - 0.01) { cost = Infinity; break }
        cost += gap * Math.min(0.5, (shared.get(`${item.home}|${near.id}`) ?? 0) / 40)
      }
      if (cost < best.cost) best = { x, y, cost }
    }
    islands.push({ id: item.home, label: item.label, x: best.x, y: best.y, r: item.r, hub: item.hub, count: model.links.get(item.home)?.size ?? item.nodes.length })
  }
  const places: Place[] = []
  drafts.forEach((item, index) => {
    const island = islands[index]
    const groups = SECTOR_ORDER.map(group => item.nodes.filter(node => node.group === group)).filter(nodes => nodes.length)
    if (!groups.length) return
    const angles = sectorAngles(groups.map(nodes => nodes.length), 0.2)
    let from = -Math.PI / 2
    groups.forEach((nodes, index) => {
      // Entries of this condition alone are inside; shared ones are at the edge.
      nodes.sort((a, b) => model.conditionsOf.get(a.id)!.length - model.conditionsOf.get(b.id)!.length || b.degree - a.degree || compare(a.id, b.id))
      const spots = wedgeSpots(from, from + angles[index], island.hub + inset, pitch)
      for (const node of nodes) {
        const spot = spots.next().value!
        places.push({ id: node.id, x: island.x + Math.cos(spot.angle) * spot.radius, y: island.y + Math.sin(spot.angle) * spot.radius, r: entrySize(node) * (spacious ? 1.6 : 1), wave: 0 })
      }
      from += angles[index]
    })
  })
  return { places, islands, captions: [], wedges: [], spokes: false, bounds: boxOf(islands, spacious ? 26 : 8) }
}

// ------------------------------------------------------- one entry in focus

export interface Section { group: NodeGroup; title: string; nodes: GraphNodeData[] }

/** Up to this many connections, every one is named. */
export const NAMED_MAX = 64
const ROW = 19.5
const NAME = 12.5
const ORBIT_PITCH = 13.5
const GUTTER = 218
const NAMES_PER_SIDE = 25

export function sectionsOf(model: AtlasModel, ids: Iterable<string>): Section[] {
  const nodes = [...ids].flatMap(id => model.nodesById.get(id) ?? [])
  return SECTOR_ORDER.map(group => ({ group, title: SECTOR_TITLE[group], nodes: nodes.filter(node => node.group === group) })).filter(section => section.nodes.length)
}

const bandRank = (node: GraphNodeData) => BAND_ORDER.indexOf(statusBand(node))
const inOrder = (group: NodeGroup) => (a: GraphNodeData, b: GraphNodeData) => bandRank(a) - bandRank(b) || (group === 'trial' ? byDate(a, b) : b.pulse - a.pulse || b.degree - a.degree || byName(a, b))
const heading = (section: Section, x: number, y: number, align: Caption['align'], more = false): Caption =>
  ({ text: `${section.title}${more ? ', continued' : ` ${section.nodes.length}`}`, x, y, align, size: 13, bold: true, group: section.group })

/** The entry in the middle and its recorded connections around it, sorted by type. */
export function layoutFocus(model: AtlasModel, focusId: string, neighborIds: string[], narrow = false): Placement {
  const sections = sectionsOf(model, neighborIds)
  for (const section of sections) section.nodes.sort(inOrder(section.group))
  if (neighborIds.length <= NAMED_MAX) return narrow ? namedColumn(focusId, sections) : namedFan(focusId, sections)
  return orbit(model, focusId, sections, narrow)
}

type Row = { section: Section; node?: GraphNodeData; more?: boolean }

/** One readable row per connection, on the two sides of the entry. */
function namedFan(focusId: string, sections: Section[]): Placement {
  const rows: Row[] = sections.flatMap(section => [{ section }, ...section.nodes.map(node => ({ section, node }))])
  let split = Math.ceil(rows.length / 2)
  // Keep a type together when that stays reasonably balanced.
  const starts = rows.flatMap((row, index) => index && !row.node ? [index] : [])
  const near = starts.sort((a, b) => Math.abs(a - split) - Math.abs(b - split))[0]
  if (near !== undefined && Math.max(near, rows.length - near) <= Math.max(split * 1.3, split + 3)) split = near
  const right = rows.slice(0, split), left = rows.slice(split)
  if (left[0]?.node) left.unshift({ section: left[0].section, more: true })
  const tall = Math.max(left.length, right.length) * ROW
  const radius = Math.max(150, tall / 2 / Math.sin(1.08))
  const places: Place[] = [{ id: focusId, x: 0, y: 0, r: 30, wave: 0 }], captions: Caption[] = []
  for (const [side, list] of [[1, right], [-1, left]] as const) {
    list.forEach((row, index) => {
      const y = (index - (list.length - 1) / 2) * ROW
      const x = side * Math.sqrt(Math.max(0, radius ** 2 - y ** 2))
      const align = side > 0 ? 'left' : 'right'
      if (!row.node) { captions.push(heading(row.section, x - side * 5, y + 1, align, row.more)); return }
      places.push({ id: row.node.id, x, y, r: 6.5, wave: index / list.length })
      captions.push({ text: nodeName(row.node), x: x + side * 13, y, align, size: NAME, id: row.node.id })
    })
  }
  const half = Math.max(80, tall / 2 + 14)
  return { places, captions, wedges: [], islands: [], spokes: true, bounds: { x1: left.length ? -radius - GUTTER : -60, x2: right.length ? radius + GUTTER : 60, y1: -half, y2: half } }
}

/** Phone version: the entry on top and one column of named connections under it. */
function namedColumn(focusId: string, sections: Section[]): Placement {
  const places: Place[] = [{ id: focusId, x: 0, y: 0, r: 26, wave: 0 }], captions: Caption[] = []
  let y = 62
  const total = sections.reduce((sum, section) => sum + section.nodes.length + 1, 0)
  let index = 0
  for (const section of sections) {
    captions.push(heading(section, -20, y, 'left')); y += 27; index++
    for (const node of section.nodes) {
      places.push({ id: node.id, x: -8, y, r: 7.5, wave: index++ / total })
      captions.push({ text: nodeName(node), x: 10, y, align: 'left', size: 14, id: node.id })
      y += 27
    }
    y += 8
  }
  return { places, captions, wedges: [], islands: [], spokes: true, bounds: { x1: -40, x2: 300, y1: -40, y2: y } }
}

/** Every connection as a dot: one sector per type, rings by status, and names for the most prominent. */
function orbit(model: AtlasModel, focusId: string, sections: Section[], narrow: boolean): Placement {
  const places: Place[] = [{ id: focusId, x: 0, y: 0, r: 46, wave: 0 }], captions: Caption[] = [], wedges: Wedge[] = []
  const angles = sectorAngles(sections.map(section => section.nodes.length), 0.17)
  const angleOf = new Map<string, number>()
  let from = -Math.PI / 2
  sections.forEach((section, index) => {
    const to = from + angles[index], pad = Math.min(0.03, angles[index] / 8)
    let radius = 74
    const bands = [...new Set(section.nodes.map(statusBand))]
    for (const band of bands) {
      const nodes = section.nodes.filter(node => statusBand(node) === band)
      const middle = (from + to) / 2, size = 11, text = `${band} ${nodes.length}`
      const room = (to - from) * (radius + 4) > text.length * 6 + 16 && band
      if (room) {
        radius = Math.max(radius, 78 + Math.abs(Math.cos(middle)) * 34)
        captions.push({ text, x: Math.cos(middle) * (radius + 4), y: Math.sin(middle) * (radius + 4), align: 'center', size, bold: true, pill: true })
        radius += 21
      }
      const spots = wedgeSpots(from + pad, to - pad, radius, ORBIT_PITCH)
      for (const node of nodes) {
        const spot = spots.next().value!
        radius = spot.radius
        angleOf.set(node.id, spot.angle)
        places.push({ id: node.id, x: Math.cos(spot.angle) * spot.radius, y: Math.sin(spot.angle) * spot.radius, r: 4.9, wave: 0 })
      }
      radius += ORBIT_PITCH + 3
    }
    wedges.push({ group: section.group, from, to, inner: 54, outer: radius - 5 })
    from = to
  })
  const outer = Math.max(...wedges.map(wedge => wedge.outer))
  places.forEach(place => { place.wave = Math.hypot(place.x, place.y) / outer })
  if (narrow) return { places, captions, wedges, islands: [], spokes: false, bounds: { x1: -outer - 6, x2: outer + 6, y1: -outer - 6, y2: outer + 6 } }

  // Names in two columns. Going round in angle order keeps their lines from crossing.
  const rank = new Map(model.byImportance.map((id, index) => [id, index]))
  const queues = sections.map(section => section.nodes.map(node => node.id).sort((a, b) => rank.get(a)! - rank.get(b)!))
  const sides: Record<'left' | 'right', string[]> = { left: [], right: [] }
  const used = (side: 'left' | 'right') => sides[side].length + new Set(sides[side].map(id => model.nodesById.get(id)!.group)).size
  const total = sections.reduce((sum, section) => sum + section.nodes.length, 0)
  const quota = sections.map(section => Math.max(3, Math.round(section.nodes.length / total * NAMES_PER_SIDE * 2)))
  queues.forEach((queue, index) => {
    let taken = 0
    for (const id of queue) {
      if (taken >= quota[index]) break
      const side = Math.cos(angleOf.get(id)!) >= 0 ? 'right' : 'left'
      if (used(side) >= NAMES_PER_SIDE) continue
      sides[side].push(id); taken++
    }
  })
  const turn = (id: string) => (angleOf.get(id)! + Math.PI / 2 + TAU) % TAU
  const named = new Set<Section>()
  for (const side of ['right', 'left'] as const) {
    const sign = side === 'right' ? 1 : -1, x = sign * (outer + 26)
    const ids = sides[side].sort((a, b) => sign * (turn(a) - turn(b)))
    const rows: Row[] = []
    ids.forEach(id => {
      const node = model.nodesById.get(id)!, section = sections.find(item => item.group === node.group)!
      if (rows[rows.length - 1]?.section !== section) rows.push({ section, more: named.has(section) })
      named.add(section)
      rows.push({ section, node })
    })
    rows.forEach((row, index) => {
      const y = (index - (rows.length - 1) / 2) * ROW
      if (row.node) captions.push({ text: nodeName(row.node), x, y, align: side === 'right' ? 'left' : 'right', size: NAME, id: row.node.id, leader: true })
      else captions.push(heading(row.section, x, y + 1, side === 'right' ? 'left' : 'right', row.more))
    })
  }
  const half = Math.max(outer, NAMES_PER_SIDE * ROW / 2) + 10
  return { places, captions, wedges, islands: [], spokes: false, bounds: { x1: -outer - GUTTER, x2: outer + GUTTER, y1: -half, y2: half } }
}

// ----------------------------------------------------------------- timeline

const LANES: { label: string; group: NodeGroup; has: (node: GraphNodeData) => boolean }[] = [
  { label: 'Conditions', group: 'condition', has: node => node.group === 'condition' },
  { label: 'Companies', group: 'company', has: node => node.group === 'company' },
  { label: 'Devices', group: 'device', has: node => node.group === 'device' },
  { label: 'Drugs', group: 'pharmaceutical', has: node => node.group === 'pharmaceutical' },
  { label: 'Procedures', group: 'procedure', has: node => node.group === 'procedure' },
  { label: 'Digital', group: 'digital', has: node => node.group === 'digital' },
  ...TRIAL_STATES.map(state => ({ label: `Trials: ${state.toLowerCase()}`, group: 'trial' as const, has: (node: GraphNodeData) => node.group === 'trial' && trialState(node) === state })),
]
const FIRST_YEAR = 2006
const LAST_YEAR = 2028
const COLUMN = 46
const DOTS_ACROSS = 5
const STACK_PITCH = 8.4
/** Up to this many dated connections, each gets its own named row. */
export const TIMELINE_ROWS_MAX = 60

const yearColumn = (node: GraphNodeData) => !node.timelineDate ? 0 : Math.max(1, Math.min(LAST_YEAR - FIRST_YEAR + 2, Number(node.timelineDate.slice(0, 4)) - FIRST_YEAR + 2))
const COLUMN_LABELS = ['No date', `Before ${FIRST_YEAR}`, ...Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, index) => String(FIRST_YEAR + index))]

function columnsFrom(noDateWidth: number, yearWidth = COLUMN): Axis['columns'] {
  let x = 0
  return COLUMN_LABELS.map((label, index) => {
    const width = index ? yearWidth : noDateWidth
    const column = { label, x, width }
    x += width + (index < 2 ? 14 : 0)
    return column
  })
}

/** Stacked dots per year: the height of a stack is the number of entries. */
export function layoutTimeline(model: AtlasModel, ids: Iterable<string>): Placement {
  // Conditions and companies have no date of their own.
  const nodes = [...ids].flatMap(id => model.nodesById.get(id) ?? []).filter(node => node.group !== 'condition' && node.group !== 'company')
  const lanes = LANES.map(lane => ({ ...lane, cells: COLUMN_LABELS.map((_, column) => nodes.filter(node => lane.has(node) && yearColumn(node) === column)) })).filter(lane => lane.cells.some(cell => cell.length))
  const rowsOf = lanes.map(lane => Math.max(4, ...lane.cells.slice(1).map(cell => Math.ceil(cell.length / DOTS_ACROSS))))
  const undatedAcross = Math.max(6, ...lanes.map((lane, index) => Math.ceil(lane.cells[0].length / Math.max(9, rowsOf[index]))))
  const columns = columnsFrom(undatedAcross * STACK_PITCH + 6)
  const places: Place[] = [], axisLanes: Axis['lanes'] = []
  let y = 0
  lanes.forEach((lane, index) => {
    const rows = Math.max(rowsOf[index], Math.ceil(lane.cells[0].length / undatedAcross))
    const height = rows * STACK_PITCH + 26
    y += height
    axisLanes.push({ label: lane.label, group: lane.group, y, height })
    lane.cells.forEach((cell, column) => {
      const across = column ? DOTS_ACROSS : undatedAcross
      cell.sort((a, b) => compare(a.timelineDate ?? '', b.timelineDate ?? '') || b.degree - a.degree || compare(a.id, b.id)).forEach((node, position) => {
        places.push({ id: node.id, x: columns[column].x + 6 + (position % across + 0.5) * STACK_PITCH - 3, y: y - 5 - (Math.floor(position / across) + 0.5) * STACK_PITCH, r: 3.6, wave: column / columns.length })
      })
    })
  })
  const last = columns[columns.length - 1]
  return { places, captions: [], wedges: [], islands: [], spokes: false, axis: { columns, lanes: axisLanes, bottom: y }, bounds: { x1: -8, y1: 0, x2: last.x + last.width + 8, y2: y + 26 } }
}

/** An entry in Timeline: its connections alone, one named row each when they fit. */
export function layoutTimelineFocus(model: AtlasModel, focusId: string, neighborIds: string[]): Placement {
  const focus = model.nodesById.get(focusId)!
  const ids = focus.group === 'condition' || focus.group === 'company' ? neighborIds : [focusId, ...neighborIds]
  if (ids.length > TIMELINE_ROWS_MAX) return layoutTimeline(model, ids)
  const columns = columnsFrom(70, 40), places: Place[] = [], captions: Caption[] = [], lanes: Axis['lanes'] = []
  const nodes = ids.flatMap(id => model.nodesById.get(id) ?? [])
  let y = 0
  for (const lane of LANES) {
    const members = nodes.filter(lane.has).sort((a, b) => compare(a.timelineDate ?? '', b.timelineDate ?? '') || byName(a, b))
    if (!members.length) continue
    const top = y
    y += 30
    for (const node of members) {
      const column = columns[yearColumn(node)], month = Number(node.timelineDate?.slice(5, 7) || 6)
      const x = column.x + (node.timelineDate ? 5 + (month - 0.5) / 12 * (column.width - 10) : 14)
      places.push({ id: node.id, x, y, r: node.id === focusId ? 9 : 6, wave: yearColumn(node) / columns.length })
      // Names of late years sit on the left so they stay on the map.
      const left = yearColumn(node) > columns.length - 8
      captions.push({ text: nodeName(node), x: x + (left ? -12 : 12), y, align: left ? 'right' : 'left', size: NAME, id: node.id, bold: node.id === focusId })
      y += ROW
    }
    y += 4
    lanes.push({ label: lane.label, group: lane.group, y, height: y - top })
  }
  const last = columns[columns.length - 1]
  return { places, captions, wedges: [], islands: [], spokes: false, axis: { columns, lanes, bottom: y }, bounds: { x1: -8, y1: 0, x2: last.x + last.width + 8, y2: y + 26 } }
}

export function layoutMap(model: AtlasModel, layout: LayoutName, ids: Iterable<string>): Placement {
  return layout === 'timeline' ? layoutTimeline(model, ids) : layoutIslands(model, ids)
}
