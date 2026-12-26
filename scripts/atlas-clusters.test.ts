import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fromAtlasIndex, toAtlasIndex } from '../src/data/atlas-index'
import { BRIDGE_MIN, buildAtlasClusters, CLUSTER_LEAF_MAX, type Cluster } from '../src/graph/clusters'
import type { LayoutName } from '../src/graph/layouts'
import { buildAtlasModel, buildScene, clusterPath, OPEN_ENTRY_MAX, openClusters, SMALL_VIEW_MAX, toggleCluster, wrapLabel, type Scene, type SceneNode } from '../src/graph/scene'
import { therapyClass } from '../src/graph/therapyClass'
import type { GraphData } from '../src/types/entities'

const graph: GraphData = JSON.parse(readFileSync(new URL('../public/graph.json', import.meta.url), 'utf8'))
const nodes = graph.elements.nodes.map(({ data }) => data)
const edges = graph.elements.edges.map(({ data }) => data)
const everything = new Set(nodes.map(node => node.id))
const model = buildAtlasModel(nodes, edges)
const { clusters } = model
const top = [...clusters.islands.flatMap(island => island.clusters), ...clusters.bridges.map(bridge => bridge.cluster)]
const scene = (openIds: string[] = [], options: Partial<Parameters<typeof buildScene>[1]> = {}) => buildScene(model, { layout: 'islands', visibleIds: everything, openIds, ...options })
const places = (value: Scene) => new Map(value.nodes.map(node => [node.id, [node.x, node.y]]))
function leaves(cluster: Cluster): Cluster[] { return cluster.children ? cluster.children.flatMap(leaves) : [cluster] }

test('every entry has exactly one home and cluster counts add up', () => {
  const entries = nodes.filter(node => node.group !== 'condition')
  const homes = top.flatMap(leaves).flatMap(cluster => cluster.members)
  assert.equal(homes.length, entries.length)
  assert.deepEqual(new Set(homes), new Set(entries.map(node => node.id)))
  for (const cluster of clusters.clusterById.values()) if (cluster.children) {
    assert.equal(cluster.children.reduce((sum, child) => sum + child.members.length, 0), cluster.members.length, cluster.id)
    assert.ok(cluster.children.length > 1, `${cluster.id} opens into one cluster only`)
  }
  assert.equal(scene().nodes.reduce((sum, node) => sum + (node.kind === 'cluster' ? node.count! : 0), 0), entries.length)
})

test('clusters open into a readable number of entries', () => {
  for (const cluster of top.flatMap(leaves)) assert.ok(cluster.members.length <= CLUSTER_LEAF_MAX, `${cluster.id}: ${cluster.members.length}`)
  for (const [id, path] of clusters.islandPath) assert.ok(path.length <= 4, `${id} is ${path.length} clusters deep`)
})

test('entries sit with their recorded conditions, and shared ones on a bridge between them', () => {
  const byId = model.nodesById
  for (const { conditionId, clusters: own } of clusters.islands) for (const id of own.flatMap(cluster => cluster.members)) {
    const { entity } = byId.get(id)!
    if (entity.type === 'therapy') assert.ok(edges.some(edge => edge.source === id && edge.target === conditionId && ['treats', 'investigated_for'].includes(edge.relationship)), id)
    if (entity.type === 'trial') assert.ok(entity.conditions.includes(conditionId!), id)
  }
  const pascal = clusters.bridges.find(bridge => bridge.cluster.members.includes('dev-pascal'))!
  assert.deepEqual(pascal.conditionIds, ['cond-mr', 'cond-tr'])
  for (const bridge of clusters.bridges) assert.ok(bridge.cluster.members.length >= BRIDGE_MIN)
})

test('a chosen condition gathers all of its entries on one island', () => {
  const ids = new Set(nodes.filter(({ id, entity }) => id === 'cond-tr' || (entity.type === 'therapy' && entity.treats.includes('cond-tr')) || (entity.type === 'trial' && entity.conditions.includes('cond-tr'))).map(node => node.id))
  const focused = buildAtlasModel(nodes, edges, { conditionId: 'cond-tr', ids })
  assert.equal(focused.clusters.bridges.length, 0)
  assert.equal(focused.clusters.islandPath.size, ids.size - 1)
  const drawn = buildScene(focused, { layout: 'islands', visibleIds: ids, openIds: [] })
  assert.equal(drawn.nodes.filter(node => node.kind === 'hub').length, 1)
  assert.equal(drawn.nodes.reduce((sum, node) => sum + (node.kind === 'cluster' ? node.count! : 0), 0), ids.size - 1)
})

/** Drawn extent of a node with its label; panels hold their contents, so containment is not an overlap. */
function box(node: SceneNode) {
  const label = node.kind === 'entity' ? node.label.split('\n').length * node.font * 1.1 + 4 : 0
  const w = node.kind === 'entity' ? Math.max(node.w, 176) : node.w
  return { x1: node.x - w / 2, x2: node.x + w / 2, y1: node.y - node.h / 2, y2: node.y + node.h / 2 + label }
}
function overlaps(value: Scene): string[] {
  const found: string[] = []
  const drawn = value.nodes.filter(node => node.kind !== 'close' && node.kind !== 'axis')
  const round = (node: SceneNode) => node.kind === 'hub' || node.kind === 'cluster'
  for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++) {
    const a = drawn[i], b = drawn[j]
    if (round(a) && round(b)) { if (Math.hypot(a.x - b.x, a.y - b.y) < (a.w + b.w) / 2 - 0.5) found.push(`${a.id} / ${b.id}`); continue }
    const p = box(a), q = box(b)
    const inside = (inner: typeof p, outer: typeof p) => inner.x1 >= outer.x1 - 1 && inner.x2 <= outer.x2 + 1 && inner.y1 >= outer.y1 - 1 && inner.y2 <= outer.y2 + 1
    if ((a.kind === 'panel' && inside(q, p)) || (b.kind === 'panel' && inside(p, q))) continue
    const circle = round(a) ? a : round(b) ? b : undefined
    const other = circle === a ? q : p
    if (circle) {
      const dx = circle.x - Math.max(other.x1, Math.min(circle.x, other.x2)), dy = circle.y - Math.max(other.y1, Math.min(circle.y, other.y2))
      if (Math.hypot(dx, dy) < circle.w / 2 - 0.5) found.push(`${a.id} / ${b.id}`)
    } else if (Math.min(p.x2, q.x2) - Math.max(p.x1, q.x1) > 0.5 && Math.min(p.y2, q.y2) - Math.max(p.y1, q.y1) > 0.5) found.push(`${a.id} / ${b.id}`)
  }
  return found
}

test('nothing overlaps in the overview or with any cluster open, in both text sizes', () => {
  for (const accessibilityMode of [false, true]) {
    assert.deepEqual(overlaps(scene([], { accessibilityMode })), [])
    for (const [id] of clusters.clusterById) {
      const layout: LayoutName = id.startsWith('t:') ? 'timeline' : 'islands'
      const path = layout === 'timeline' ? [id] : id.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/')).filter(part => clusters.clusterById.has(part))
      assert.deepEqual(overlaps(scene(path, { layout, accessibilityMode })), [], id)
    }
  }
})

test('opening is independent of order and closing restores every place', () => {
  const a = ['c:as/trial', 'c:as/trial/completed'], b = ['c:mr/device'], c = ['c:hfpef/pharmaceutical']
  assert.deepEqual(places(scene([...a, ...b, ...c])), places(scene([...c, ...b, ...a])))
  let open: string[] = []
  for (const id of [...a, ...b]) open = toggleCluster(model, open, id)
  assert.deepEqual(open, [...a, ...b])
  open = toggleCluster(model, open, a[0])
  assert.deepEqual(open, b, 'closing a cluster closes the ones inside it')
  open = toggleCluster(model, open, b[0])
  assert.deepEqual(places(scene(open)), places(scene()))
})

test('filters change counts, never places, and do not depend on input order', () => {
  const base = places(scene())
  const filtered = scene([], { visibleIds: new Set(nodes.filter(node => node.group !== 'trial').map(node => node.id)) })
  assert.ok(filtered.nodes.length > 40)
  for (const node of filtered.nodes) assert.deepEqual([node.x, node.y], base.get(node.id), node.id)
  const again = buildAtlasModel([...nodes].reverse(), [...edges].reverse())
  const other = places(buildScene(again, { layout: 'islands', visibleIds: everything, openIds: [] }))
  assert.deepEqual(new Set(other.keys()), new Set(base.keys()))
})

test('every entry can be reached by opening its clusters', () => {
  for (const [layout, paths] of [['islands', clusters.islandPath], ['timeline', clusters.timelinePath]] as const) {
    const byPath = new Map<string, string[]>()
    for (const [id, path] of paths) byPath.set(path.join(), [...(byPath.get(path.join()) ?? []), id])
    for (const [path, ids] of byPath) {
      const drawn = new Set(scene(path.split(','), { layout }).nodes.map(node => node.id))
      for (const id of ids) assert.ok(drawn.has(id), `${id} in ${layout}`)
    }
  }
})

test('the overview stays light and open clusters stay within the limit', () => {
  for (const layout of ['islands', 'timeline'] as const) {
    const overview = scene([], { layout })
    assert.ok(overview.nodes.length <= 220, `${layout}: ${overview.nodes.length} nodes`)
    assert.ok(overview.edges.length <= 220, `${layout}: ${overview.edges.length} links`)
    assert.ok(!overview.nodes.some(node => node.kind === 'entity'))
  }
  let open: string[] = []
  for (const cluster of clusters.clusterById.values()) {
    open = toggleCluster(model, open, cluster.id)
    const entries = open.reduce((sum, id) => sum + (clusters.clusterById.get(id)!.children ? 0 : clusters.clusterById.get(id)!.members.length), 0)
    assert.ok(open.includes(cluster.id) && entries <= OPEN_ENTRY_MAX, cluster.id)
  }
})

test('a selected entry links to drawn neighbors and counts the ones in closed clusters', () => {
  const id = 'dev-pascal'
  const open = openClusters(model, [], clusterPath(model, 'islands', id))
  const drawn = scene(open, { selectedId: id })
  const neighbors = new Set(edges.filter(edge => edge.source === id || edge.target === id).map(edge => edge.source === id ? edge.target : edge.source))
  const direct = new Set(drawn.edges.filter(edge => edge.kind === 'relation').map(edge => edge.source === id ? edge.target : edge.source))
  const counted = drawn.edges.filter(edge => edge.kind === 'bundle').reduce((sum, edge) => sum + Number(edge.label), 0)
  assert.equal(direct.size + counted, neighbors.size)
  assert.ok(direct.has('cond-mr') && direct.has('cond-tr'))
})

test('a small result shows every entry and its recorded links without closed clusters', () => {
  const some = new Set(['cond-mr', 'cond-tr', ...nodes.filter(node => node.entity.type === 'therapy' && node.entity.treats.includes('cond-tr')).slice(0, 40).map(node => node.id)])
  assert.ok(some.size < SMALL_VIEW_MAX)
  const drawn = scene([], { visibleIds: some })
  assert.ok(drawn.small)
  assert.ok(!drawn.nodes.some(node => node.kind === 'cluster' || node.kind === 'close'))
  for (const id of some) assert.ok(drawn.nodes.some(node => node.id === id), id)
  assert.ok(drawn.edges.some(edge => edge.relationship === 'treats'))
  assert.deepEqual(overlaps(drawn), [])
  assert.deepEqual(buildScene(model, { layout: 'islands', visibleIds: new Set(), openIds: [] }).nodes, [])
})

test('Timeline puts every dated entry in its year and counts the rest as undated', () => {
  const { columns, cells, undated } = clusters.timeline
  const placeable = nodes.filter(node => node.group !== 'condition' && node.group !== 'company')
  assert.equal(cells.reduce((sum, cell) => sum + cell.cluster.members.length, 0) + undated, placeable.length)
  for (const { column, cluster } of cells) for (const id of cluster.members) {
    const year = model.nodesById.get(id)!.timelineDate!.slice(0, 4)
    if (columns[column].startsWith('Before ')) assert.ok(year < columns[column].slice(7), id)
    else assert.equal(year, columns[column], id)
  }
  const cell = cells.find(item => item.cluster.members.length > 30)!
  const open = scene([cell.cluster.id], { layout: 'timeline' })
  const xs = columns.map(name => open.nodes.find(node => node.id === `axis:${name}`)!.x)
  assert.deepEqual(xs, [...xs].sort((a, b) => a - b), 'years stay in order')
})

test('device classes cover the recorded categories', () => {
  const devices = nodes.filter(node => node.group === 'device')
  const other = devices.filter(node => therapyClass(node) === 'Other devices')
  assert.ok(other.length <= devices.length * 0.05, other.map(node => node.category ?? node.label).join('; '))
  const sample = (category: string) => therapyClass({ ...devices[0], category })
  assert.equal(sample('Transcatheter aortic valve (TAVR), self-expanding'), 'Transcatheter valves')
  assert.equal(sample('Bileaflet mechanical heart valve'), 'Surgical valves and conduits')
  assert.equal(sample('Surgical tricuspid tissue valve'), 'Surgical valves and conduits')
  assert.equal(sample('Transjugular clip-based tricuspid annuloplasty'), 'Annuloplasty')
  assert.equal(sample('Interatrial shunt with left atrial pressure sensor'), 'Interatrial shunts')
  assert.equal(sample('Cerebral embolic protection system for TAVR'), 'Embolic protection')
  assert.equal(sample('Something new'), 'Other devices')
})

test('labels break only between words that fit and are shortened with an ellipsis', () => {
  assert.deepEqual(wrapLabel('SAPIEN 3', 16), ['SAPIEN 3'])
  const long = wrapLabel('A very long registry title that keeps going well past the space that one entry has on the map for its name', 16)
  assert.equal(long.length, 4)
  assert.ok(long[3].endsWith('…'))
})

test('the Atlas index draws the same map as the full records and stays small', () => {
  const index = toAtlasIndex(graph)
  const text = JSON.stringify(index)
  assert.ok(text.length < JSON.stringify(graph).length / 8, `${text.length} characters`)
  const slim = fromAtlasIndex(JSON.parse(text))
  assert.deepEqual(slim.elements.edges.map(({ data }) => data.id), edges.map(edge => edge.id))
  const slimModel = buildAtlasModel(slim.elements.nodes.map(({ data }) => data), slim.elements.edges.map(({ data }) => data))
  for (const layout of ['islands', 'timeline'] as const) for (const openIds of [[], ['c:tr/device', 'c:mr+tr', 't:2021:completed']]) {
    assert.deepEqual(buildScene(slimModel, { layout, visibleIds: everything, openIds, selectedId: 'dev-pascal' }), scene(openIds, { layout, selectedId: 'dev-pascal' }))
  }
  assert.deepEqual(buildAtlasClusters(slim.elements.nodes.map(({ data }) => data), slim.elements.edges.map(({ data }) => data)).timeline, clusters.timeline)
  const published = JSON.parse(readFileSync(new URL('../public/atlas-index.json', import.meta.url), 'utf8'))
  assert.deepEqual({ ...published, meta: null }, { ...JSON.parse(text), meta: null }, 'run npm run build:graph')
})

test('drug and device classes read the name where the category says too little', () => {
  const classOf = (label: string) => therapyClass(graph.elements.nodes.find(node => node.data.label.startsWith(label))!.data)
  assert.equal(classOf('Ponsegromab'), 'Antibodies, peptides and proteins')
  assert.equal(classOf('Ularitide'), 'Antibodies, peptides and proteins')
  assert.equal(classOf('AZD5462'), 'Other drugs')
  assert.equal(classOf('Cyclosporine-based immunosuppression (giant cell'), 'Other drugs')
  assert.equal(classOf('Mitralign Percutaneous Annuloplasty System'), 'Annuloplasty')
})
