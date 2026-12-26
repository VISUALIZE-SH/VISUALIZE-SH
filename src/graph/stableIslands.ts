import type { GraphEdgeData, GraphNodeData } from '../types/entities'

export interface IslandPosition { x: number; y: number }
export interface IslandFootprint { width: number; height: number }

// Adjacent entries form clinical neighborhoods; this is a presentation order,
// not an asserted disease hierarchy. Unknown categories receive a sorted slot.
const NEIGHBORHOODS = [
  'Atrial fibrillation / stroke prevention', 'Septal & congenital defect',
  'Pulmonary valve disease', 'Tricuspid valve disease', 'Mitral valve disease',
  'Prosthetic valve complication', 'Aortic valve disease', 'Coronary microvascular',
  'Heart failure', 'Cardiomyopathy', 'Infiltrative cardiomyopathy', 'Hypertension',
]
const THERAPIES = new Set(['device', 'pharmaceutical', 'digital', 'procedure'])
const CORPORATE = new Set(['invested_in', 'acquired', 'option_to_acquire', 'portfolio_includes', 'terminated_acquisition'])
const TAU = Math.PI * 2
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const BRIDGE_END_MARGIN = 1 / 6
const CELL_WIDTH = 240
const CELL_HEIGHT = 80
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

function fraction(value: string): number {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619)
  return (hash >>> 0) / 0x100000000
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

type Weights = Map<string, number>
function add(target: Weights, ids: Iterable<string>, weight = 1): void {
  for (const id of ids) target.set(id, (target.get(id) ?? 0) + weight)
}

interface Body extends IslandPosition {
  id: string
  hx: number
  hy: number
  width: number
  height: number
  mobility: number
  pulse: number
  bridge?: { a: IslandPosition; b: IslandPosition; count: number }
}

/**
 * Compute once from the FULL graph, then reuse the returned positions when
 * filtering. No visibility state, random seeds, Cytoscape mutations, or timers.
 * Condition anchors depend on direct membership density, never label metrics.
 * Company/trial context is for positioning only and cannot add therapy targets.
 */
export function computeStableIslands(
  nodes: GraphNodeData[],
  edges: GraphEdgeData[],
  footprints?: Map<string, IslandFootprint>,
): Map<string, IslandPosition> {
  const sorted = [...nodes].sort((a, b) => compare(a.id, b.id))
  const byId = new Map(sorted.map((node) => [node.id, node]))
  const orderedEdges = [...edges].sort((a, b) => compare(a.id, b.id) || compare(a.source, b.source) || compare(a.target, b.target) || compare(a.relationship, b.relationship))
  const direct = directConditionTargets(sorted, orderedEdges)
  const density = new Map(sorted.filter((node) => node.group === 'condition').map((node) => [node.id, 0]))
  for (const ids of direct.values()) for (const id of ids) density.set(id, (density.get(id) ?? 0) + 1 / ids.length)

  const categories = [...new Set(sorted.filter((node) => node.group === 'condition').map((node) => node.category ?? 'Other'))]
  categories.sort((a, b) => {
    const ai = NEIGHBORHOODS.indexOf(a)
    const bi = NEIGHBORHOODS.indexOf(b)
    return (ai < 0 ? NEIGHBORHOODS.length : ai) - (bi < 0 ? NEIGHBORHOODS.length : bi) || compare(a, b)
  })
  const conditions = sorted.filter((node) => node.group === 'condition').sort((a, b) =>
    categories.indexOf(a.category ?? 'Other') - categories.indexOf(b.category ?? 'Other') || compare(a.id, b.id))
  const radius = new Map(conditions.map((node) => [node.id, 110 + 28 * Math.sqrt(density.get(node.id) ?? 0)]))
  const anchors = new Map<string, IslandPosition>()
  if (conditions.length <= 2) {
    const distance = conditions.reduce((sum, node) => sum + radius.get(node.id)!, 0) + 180
    for (const [index, node] of conditions.entries()) anchors.set(node.id,
      { x: conditions.length === 1 ? 0 : (index === 0 ? -1 : 1) * distance / 2, y: 0 })
  } else {
    // A loose serpentine fills the center instead of leaving a large empty
    // perimeter ring. Consecutive clinical categories stay neighbors even at
    // row turns; dense islands reserve wider cells and taller row clearances.
    const rowCount = Math.max(1, Math.round(Math.sqrt(conditions.length / 1.35)))
    const rows: GraphNodeData[][] = []
    let next = 0
    for (let row = 0; row < rowCount; row++) {
      const count = Math.ceil((conditions.length - next) / (rowCount - row))
      rows.push(conditions.slice(next, next + count))
      next += count
    }
    let y = 0
    let previousRadius = 0
    for (const [rowIndex, row] of rows.entries()) {
      const rowRadius = Math.max(...row.map((node) => radius.get(node.id)!))
      if (rowIndex) y += previousRadius + rowRadius + 110
      const width = row.reduce((sum, node) => sum + 2 * radius.get(node.id)! + 110, 0) - 110
      let x = -width / 2
      const direction = rowIndex % 2 ? -1 : 1
      const stagger = (fraction(`row:${rowIndex}`) - 0.5) * 130
      for (const node of row) {
        const r = radius.get(node.id)!
        anchors.set(node.id, {
          x: direction * (x + r) + stagger + (fraction(`${node.id}:x`) - 0.5) * 40,
          y: y + (fraction(`${node.id}:y`) - 0.5) * 80,
        })
        x += 2 * r + 110
      }
      previousRadius = rowRadius
    }
    const centerY = y / 2
    for (const position of anchors.values()) position.y -= centerY
  }

  // Context stays in a separate map. A manufacturer never feeds targets back to
  // its products; evaluated products never feed targets back to other products.
  const context = new Map(sorted.map((node) => [node.id, new Map<string, number>()]))
  for (const node of sorted) {
    add(context.get(node.id)!, direct.get(node.id) ?? [])
    if (node.group === 'condition') add(context.get(node.id)!, [node.id])
  }
  for (const edge of orderedEdges) {
    const source = byId.get(edge.source)
    const target = byId.get(edge.target)
    if (edge.relationship === 'made_by' && source && THERAPIES.has(source.group) && target?.group === 'company') {
      add(context.get(target.id)!, direct.get(source.id) ?? [])
    }
    if (source?.group === 'trial') {
      if (edge.relationship === 'studies' && target?.group === 'condition') add(context.get(source.id)!, [target.id])
      if (edge.relationship === 'evaluates' && target && THERAPIES.has(target.group)) add(context.get(source.id)!, direct.get(target.id) ?? [], 0.7)
    }
  }
  // One corporate hop, from an immutable snapshot, avoids order-dependent or
  // circular propagation through investment syndicates and portfolio networks.
  const baseContext = new Map([...context].map(([id, weights]) => [id, new Map(weights)]))
  for (const edge of orderedEdges) {
    if (!CORPORATE.has(edge.relationship)) continue
    for (const [ownId, otherId] of [[edge.source, edge.target], [edge.target, edge.source]]) {
      if (byId.get(ownId)?.group !== 'company') continue
      for (const [condition, weight] of baseContext.get(otherId) ?? []) add(context.get(ownId)!, [condition], weight * 0.4)
    }
  }

  const buckets = new Map<string, GraphNodeData[]>()
  for (const node of sorted) {
    if (!THERAPIES.has(node.group)) continue
    const ids = direct.get(node.id) ?? []
    if (ids.length) {
      const key = `${node.group === 'procedure' ? 'procedure' : 'therapy'}:${ids.join('|')}`
      const bucket = buckets.get(key) ?? []
      bucket.push(node)
      buckets.set(key, bucket)
    }
  }
  const homes = new Map<string, IslandPosition>(anchors)
  for (const bucket of buckets.values()) for (const [rank, node] of bucket.entries()) {
    const ids = direct.get(node.id)!
    const center = centroid(new Map(ids.map((id) => [id, 1])), anchors)
    const angle = rank * GOLDEN_ANGLE + fraction(node.id) * TAU
    if (ids.length === 1) {
      const islandRadius = radius.get(ids[0])!
      const distance = node.group === 'procedure'
        ? 68 + 28 * Math.sqrt(rank + 1)
        : islandRadius * (0.4 + 0.6 * Math.sqrt((rank + 0.6) / bucket.length))
      homes.set(node.id, { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance })
    } else if (ids.length === 2) {
      const a = anchors.get(ids[0])!
      const b = anchors.get(ids[1])!
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const ux = (b.x - a.x) / length
      const uy = (b.y - a.y) / length
      const along = (fraction(`${node.id}:along`) - 0.5) * Math.min(100, length * 0.12)
      const across = Math.max(-length * 0.45, Math.min(length * 0.45,
        (rank - (bucket.length - 1) / 2) * 78 + (fraction(node.id) - 0.5) * 24))
      homes.set(node.id, { x: center.x + ux * along - uy * across, y: center.y + uy * along + ux * across })
    } else {
      const distance = 52 * Math.sqrt(rank + 0.6)
      homes.set(node.id, { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance })
    }
  }

  let orphanIndex = 0
  const orphanY = conditions.length ? Math.max(...[...anchors.values()].map((p) => p.y)) + Math.max(...radius.values()) + 650 : 0
  for (const node of sorted) {
    if (homes.has(node.id)) continue
    const weights = context.get(node.id)!
    if (weights.size && (node.group === 'company' || node.group === 'trial')) {
      const center = centroid(weights, anchors)
      const angle = fraction(node.id) * TAU
      const islandRadius = [...weights.keys()].reduce((sum, id) => sum + (radius.get(id) ?? 140), 0) / weights.size
      const distance = weights.size === 1 ? islandRadius + 100 + fraction(`${node.id}:radius`) * 120 : 110 + fraction(`${node.id}:radius`) * 150
      homes.set(node.id, { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance })
    } else {
      const angle = orphanIndex * GOLDEN_ANGLE
      const distance = 90 * Math.sqrt(orphanIndex++)
      homes.set(node.id, { x: Math.cos(angle) * distance, y: orphanY + Math.sin(angle) * distance })
    }
  }

  const bodies: Body[] = sorted.map((node) => {
    const home = homes.get(node.id)!
    const footprint = footprints?.get(node.id)
    const width = finiteSize(footprint?.width, Math.max(60, Math.min(240, node.label.length * 6.2)))
    const height = finiteSize(footprint?.height, node.group === 'condition' ? 68 : 52)
    const targets = direct.get(node.id) ?? []
    return { id: node.id, ...home, hx: home.x, hy: home.y, width, height, pulse: node.pulse ?? 0,
      bridge: targets.length === 2 ? { a: anchors.get(targets[0])!, b: anchors.get(targets[1])!,
        count: [...direct.values()].filter(ids => ids.length === 2 && ids[0] === targets[0] && ids[1] === targets[1]).length } : undefined,
      mobility: node.group === 'condition' ? 0 : node.group === 'company' || node.group === 'trial' ? 1 : (direct.get(node.id)?.length ?? 0) > 1 ? 0.25 : 0.55 }
  })
  relaxFootprints(bodies)
  return new Map(bodies.map(({ id, x, y }) => [id, { x, y }]))
}

function centroid(weights: Weights, anchors: Map<string, IslandPosition>): IslandPosition {
  let x = 0, y = 0, total = 0
  for (const [id, weight] of [...weights].sort(([a], [b]) => compare(a, b))) {
    const anchor = anchors.get(id)
    if (!anchor) continue
    x += anchor.x * weight
    y += anchor.y * weight
    total += weight
  }
  return total ? { x: x / total, y: y / total } : { x: 0, y: 0 }
}

function finiteSize(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? Math.min(value, 10000) : fallback
}

/** Index of the first value at or above the limit in an ascending list; with `after`, strictly above it. */
function firstAtLeast(values: number[], limit: number, after = false): number {
  let low = 0, high = values.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (after ? values[mid] <= limit : values[mid] < limit) low = mid + 1
    else high = mid
  }
  return low
}

function isCovered(spans: { start: number; end: number }[], value: number): boolean {
  let low = 0, high = spans.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (spans[mid].end <= value) low = mid + 1
    else high = mid
  }
  return low < spans.length && value > spans[low].start
}

function relaxFootprints(bodies: Body[]): void {
  // Place shared therapies at their semantic bridge homes first, then other
  // therapies, then company/trial context. Context cannot push a therapy away
  // from its targets. Choose the nearest clear boundary candidate when a home
  // is occupied; fixed anchors never move. Organic variation is in the homes.
  const placed = bodies.filter((body) => !body.mobility)
  // Placed footprints by grid cell, so a clearance check reads only its neighbors.
  const cells = new Map<number, Body[]>()
  const columns = new Map<number, Body[]>()
  const rows = new Map<number, Body[]>()
  const append = (lines: Map<number, Body[]>, line: number, body: Body) => {
    const bodiesOnLine = lines.get(line)
    if (bodiesOnLine) bodiesOnLine.push(body)
    else lines.set(line, [body])
  }
  const column = (x: number) => Math.floor(x / CELL_WIDTH), row = (y: number) => Math.floor(y / CELL_HEIGHT)
  const key = (cx: number, cy: number) => cx * 1_000_003 + cy
  const index = (body: Body) => {
    const top = row(body.y - body.height / 2), bottom = row(body.y + body.height / 2)
    for (let cx = column(body.x - body.width / 2); cx <= column(body.x + body.width / 2); cx++) {
      append(columns, cx, body)
      for (let cy = top; cy <= bottom; cy++) append(cells, key(cx, cy), body)
    }
    for (let cy = top; cy <= bottom; cy++) append(rows, cy, body)
  }
  placed.forEach(index)
  // Reserve the tighter, less crowded bridges before packing dense shared
  // buckets. Otherwise a large HF bucket can consume another pair's corridor.
  const bridgePriority = (body: Body) => body.bridge
    ? body.bridge.count / (Math.hypot(body.bridge.b.x - body.bridge.a.x, body.bridge.b.y - body.bridge.a.y) || 1)
    : Infinity
  // Within a crowded bridge the most prominent therapies, whose labels are
  // largest, keep their homes.
  const mobile = bodies.filter((body) => body.mobility).sort((a, b) =>
    a.mobility - b.mobility || bridgePriority(a) - bridgePriority(b) || (a.bridge ? b.pulse - a.pulse : 0) || compare(a.id, b.id))
  for (const body of mobile) {
    body.x = body.hx
    body.y = body.hy
    const bridge = body.bridge
    const dx = bridge ? bridge.b.x - bridge.a.x : 0
    const dy = bridge ? bridge.b.y - bridge.a.y : 0
    const span = Math.hypot(dx, dy)
    const acrossSize = span ? (Math.abs(dy) * body.width + Math.abs(dx) * body.height) / span : body.height
    const acrossLimit = Math.max(span * 0.5,
      (bridge?.count ?? 0) * (acrossSize + 12) / 2)
    const inside = (point: IslandPosition, limit = acrossLimit) => {
      if (!bridge || !span) return true
      const x = point.x - bridge.a.x, y = point.y - bridge.a.y
      const along = (x * dx + y * dy) / (span * span)
      const across = Math.abs(x * dy - y * dx) / span
      return along >= BRIDGE_END_MARGIN && along <= 1 - BRIDGE_END_MARGIN && across <= limit
    }
    const blocks = (point: IslandPosition, other: Body) =>
      Math.abs(point.x - other.x) < (body.width + other.width) / 2 + 12 &&
      Math.abs(point.y - other.y) < (body.height + other.height) / 2 + 12
    const halfWidth = body.width / 2 + 12, halfHeight = body.height / 2 + 12
    let lastBlocker: Body | undefined
    const clearFootprints = (point: IslandPosition) => {
      if (lastBlocker && blocks(point, lastBlocker)) return false
      for (let cx = column(point.x - halfWidth); cx <= column(point.x + halfWidth); cx++) {
        for (let cy = row(point.y - halfHeight); cy <= row(point.y + halfHeight); cy++) {
          const cell = cells.get(key(cx, cy))
          if (cell) for (const other of cell) if (blocks(point, other)) { lastBlocker = other; return false }
        }
      }
      return true
    }
    /** Merged ranges (ends free) where the label would touch a placed footprint: along y for a fixed x, or along x for a fixed y. */
    const coveredSpans = (at: number, horizontal = false) => {
      const spans: { start: number; end: number }[] = []
      const seen = new Set<Body>()
      const lines = horizontal ? rows : columns
      const from = horizontal ? row(at - halfHeight) : column(at - halfWidth)
      const to = horizontal ? row(at + halfHeight) : column(at + halfWidth)
      for (let line = from; line <= to; line++) for (const other of lines.get(line) ?? []) {
        const reachX = (body.width + other.width) / 2 + 12, reachY = (body.height + other.height) / 2 + 12
        if (seen.has(other) || Math.abs(at - (horizontal ? other.y : other.x)) >= (horizontal ? reachY : reachX)) continue
        seen.add(other)
        spans.push(horizontal ? { start: other.x - reachX, end: other.x + reachX } : { start: other.y - reachY, end: other.y + reachY })
      }
      spans.sort((a, b) => a.start - b.start)
      const merged: { start: number; end: number }[] = []
      for (const span of spans) {
        const last = merged[merged.length - 1]
        if (last && span.start < last.end) last.end = Math.max(last.end, span.end)
        else merged.push(span)
      }
      return merged
    }
    // The nearest acceptable point to the home, ties broken by x then y.
    const nearest = (points: Iterable<IslandPosition>, accept: (point: IslandPosition) => boolean, start?: IslandPosition) => {
      let best = start
      let bestDistance = start ? Math.hypot(start.x - body.hx, start.y - body.hy) : Infinity
      for (const point of points) {
        const distance = Math.hypot(point.x - body.hx, point.y - body.hy)
        if (distance > bestDistance) continue
        const order = distance - bestDistance || (best ? point.x - best.x || point.y - best.y : -1)
        if (order < 0 && accept(point)) { best = point; bestDistance = distance }
      }
      return best
    }
    const clear = (point: IslandPosition) => inside(point) && clearFootprints(point)
    if (!clear(body)) {
      let free: IslandPosition | undefined
      const candidates: IslandPosition[] = [{ x: body.hx, y: body.hy }]
      if (bridge && span) for (const other of placed) {
        const dx = (body.width + other.width) / 2 + 12.2
        const dy = (body.height + other.height) / 2 + 12.2
        candidates.push(
          { x: other.x - dx, y: body.hy }, { x: other.x + dx, y: body.hy },
          { x: body.hx, y: other.y - dy }, { x: body.hx, y: other.y + dy },
        )
      }
      if (bridge && span) {
        // A bridge is a semantic region, not merely a soft initial home.
        // Axis-only exits can miss a nearby free corner and send a shared
        // therapy arbitrarily far away as other islands become denser.
        // Search the arrangement vertices of expanded label rectangles and
        // the bridge boundary, which also handles rotated condition pairs.
        const xs = [body.hx], ys = [body.hy]
        for (const other of placed) {
          const x = (body.width + other.width) / 2 + 12.2
          const y = (body.height + other.height) / 2 + 12.2
          xs.push(other.x - x, other.x + x)
          ys.push(other.y - y, other.y + y)
        }
        const corners = [BRIDGE_END_MARGIN, 1 - BRIDGE_END_MARGIN].flatMap(along => [-acrossLimit / span, acrossLimit / span].map(across => ({
          x: bridge.a.x + along * dx - across * dy,
          y: bridge.a.y + along * dy + across * dx,
        })))
        const boundary = [corners[0], corners[2], corners[3], corners[1]]
        candidates.push(...corners)
        for (let i = 0; i < boundary.length; i++) {
          const a = boundary[i], b = boundary[(i + 1) % boundary.length]
          for (const x of xs) if (a.x !== b.x) {
            const t = (x - a.x) / (b.x - a.x)
            if (t >= 0 && t <= 1) candidates.push({ x, y: a.y + t * (b.y - a.y) })
          }
          for (const y of ys) if (a.y !== b.y) {
            const t = (y - a.y) / (b.y - a.y)
            if (t >= 0 && t <= 1) candidates.push({ x: a.x + t * (b.x - a.x), y })
          }
        }
        free = nearest(candidates, clear)
        // Rectangle corners: for each x, nearest first, find the nearest y that no placed footprint covers.
        xs.sort((a, b) => Math.abs(a - body.hx) - Math.abs(b - body.hx))
        ys.sort((a, b) => a - b)
        let reach = free ? Math.hypot(free.x - body.hx, free.y - body.hy) : Infinity
        const middle = firstAtLeast(ys, body.hy)
        for (const x of xs) {
          const away = Math.abs(x - body.hx)
          if (away > reach) break
          const covered = coveredSpans(x)
          const consider = (y: number) => {
            const distance = Math.hypot(away, y - body.hy)
            if (distance > reach || (distance === reach && free && (x - free.x || y - free.y) >= 0) || !inside({ x, y })) return false
            free = { x, y }
            reach = distance
            return true
          }
          for (let i = middle - 1, span = covered.length - 1; i >= 0 && Math.hypot(away, ys[i] - body.hy) <= reach;) {
            while (span >= 0 && covered[span].start >= ys[i]) span--
            if (span >= 0 && ys[i] < covered[span].end) i = firstAtLeast(ys, covered[span].start, true) - 1
            else if (consider(ys[i])) break
            else i--
          }
          for (let i = middle, span = 0; i < ys.length && Math.hypot(away, ys[i] - body.hy) <= reach;) {
            while (span < covered.length && covered[span].end <= ys[i]) span++
            if (span < covered.length && ys[i] > covered[span].start) i = firstAtLeast(ys, covered[span].end)
            else if (consider(ys[i])) break
            else i++
          }
        }
      } else {
        // Unshared labels move along one axis only; clear spans on those two lines answer every check.
        const spansX = coveredSpans(body.hy, true), spansY = coveredSpans(body.hx)
        let reach = Infinity
        const consider = (x: number, y: number, spans: { start: number; end: number }[]) => {
          const distance = Math.abs(x - body.hx) + Math.abs(y - body.hy) // one of the two is always zero
          if (distance > reach || (distance === reach && free && (x - free.x || y - free.y) >= 0)) return
          if (isCovered(spans, y === body.hy ? x : y)) return
          free = { x, y }
          reach = distance
        }
        for (const other of placed) {
          const dx = (body.width + other.width) / 2 + 12.2
          const dy = (body.height + other.height) / 2 + 12.2
          consider(other.x - dx, body.hy, spansX)
          consider(other.x + dx, body.hy, spansX)
          consider(body.hx, other.y - dy, spansY)
          consider(body.hx, other.y + dy, spansY)
        }
      }
      if (!free && bridge && span) {
        // Very large labels or a dense shared-target bucket may exhaust the
        // preferred corridor. Widen across it only as much as packing needs,
        // keeping the center between the two hubs. Perpendicular rail exits
        // guarantee a clear candidate instead of silently retaining overlap.
        const center = { x: (bridge.a.x + bridge.b.x) / 2, y: (bridge.a.y + bridge.b.y) / 2 }
        const nx = -dy / span, ny = dx / span
        const exits: IslandPosition[] = []
        for (const other of placed) {
          const x = (body.width + other.width) / 2 + 12.2
          const y = (body.height + other.height) / 2 + 12.2
          if (nx) for (const edge of [other.x - x, other.x + x]) {
            const t = (edge - center.x) / nx
            exits.push({ x: edge, y: center.y + t * ny })
          }
          if (ny) for (const edge of [other.y - y, other.y + y]) {
            const t = (edge - center.y) / ny
            exits.push({ x: center.x + t * nx, y: edge })
          }
        }
        free = nearest([...candidates, ...exits], point => inside(point, Infinity) && clearFootprints(point))
      }
      if (free) { body.x = free.x; body.y = free.y }
    }
    placed.push(body)
    index(body)
  }
}
