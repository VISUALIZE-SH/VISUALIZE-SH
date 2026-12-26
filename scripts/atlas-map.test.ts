import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { layoutFocus, layoutIslands, layoutTimeline, layoutTimelineFocus, NAMED_MAX, type Placement } from '../src/atlas/layout'
import { buildAtlasModel, companiesBehind, linkStyle, statusBand } from '../src/atlas/model'
import { fromAtlasIndex, toAtlasIndex } from '../src/data/atlas-index'
import type { GraphData } from '../src/types/entities'

const graph: GraphData = JSON.parse(readFileSync(new URL('../public/graph.json', import.meta.url), 'utf8'))
const nodes = graph.elements.nodes.map(({ data }) => data), edges = graph.elements.edges.map(({ data }) => data)
const model = buildAtlasModel(nodes, edges)
const neighbors = (id: string) => [...model.links.get(id)!.keys()]
const ids = (placement: Placement) => placement.places.map(place => place.id)

/** Pairs of shapes closer than their sizes allow. */
function overlaps({ places }: Placement): string[] {
  const cells = new Map<string, typeof places>(), found: string[] = []
  const cell = 24
  for (const place of places.filter(place => place.r < 20)) {
    const cx = Math.floor(place.x / cell), cy = Math.floor(place.y / cell)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const other of cells.get(`${cx + dx},${cy + dy}`) ?? []) {
      if (Math.hypot(place.x - other.x, place.y - other.y) < (place.r + other.r) * 0.85) found.push(`${place.id} / ${other.id}`)
    }
    const key = `${cx},${cy}`
    cells.set(key, [...cells.get(key) ?? [], place])
  }
  return found
}

test('the whole map shows every entry once, and islands stay apart', () => {
  const map = layoutIslands(model, model.nodesById.keys())
  const shown = [...ids(map), ...map.islands.map(island => island.id).filter(Boolean)]
  assert.equal(new Set(shown).size, shown.length)
  assert.deepEqual(shown.sort(), nodes.map(node => node.id).sort())
  assert.deepEqual(overlaps(map), [])
  for (const a of map.islands) for (const b of map.islands) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r, `${a.label} / ${b.label}`)
  for (const place of map.places) {
    const island = map.islands.find(item => item.id === model.homeOf.get(place.id))!
    const distance = Math.hypot(place.x - island.x, place.y - island.y)
    assert.ok(distance > island.hub && distance < island.r + 14, place.id)
  }
  assert.deepEqual(layoutIslands(model, model.nodesById.keys()), map, 'same places on every visit')
})

test('opening any entry brings in exactly its recorded connections', () => {
  for (const node of nodes) {
    const linked = new Set(edges.flatMap(edge => edge.source === node.id ? [edge.target] : edge.target === node.id ? [edge.source] : []))
    const placement = layoutFocus(model, node.id, neighbors(node.id))
    assert.deepEqual(new Set(ids(placement)), new Set([node.id, ...linked]), node.id)
    assert.equal(placement.places.length, linked.size + 1, node.id)
    assert.deepEqual(overlaps(placement), [], node.id)
  }
})

test('up to the limit every connection has its own name, on its own row', () => {
  for (const node of nodes) {
    const near = neighbors(node.id)
    if (!near.length || near.length > NAMED_MAX) continue
    for (const narrow of [false, true]) {
      const { captions } = layoutFocus(model, node.id, near, narrow)
      assert.deepEqual(new Set(captions.flatMap(caption => caption.id ?? [])), new Set(near), node.id)
      for (const align of ['left', 'right']) {
        const rows = captions.filter(caption => caption.align === align).map(caption => caption.y).sort((a, b) => a - b)
        rows.forEach((y, index) => assert.ok(!index || y - rows[index - 1] > 17, `${node.id} ${align}`))
      }
    }
  }
})

test('a large set keeps one sector per type, one band per status, and names from every type', () => {
  const near = neighbors('cond-as'), placement = layoutFocus(model, 'cond-as', near)
  assert.ok(near.length > NAMED_MAX)
  const groups = new Set(near.map(id => model.nodesById.get(id)!.group))
  assert.equal(placement.wedges.length, groups.size)
  const place = new Map(placement.places.map(item => [item.id, item]))
  for (const wedge of placement.wedges) {
    const members = near.filter(id => model.nodesById.get(id)!.group === wedge.group)
    for (const id of members) {
      const { x, y } = place.get(id)!, angle = (Math.atan2(y, x) - wedge.from + Math.PI * 4) % (Math.PI * 2)
      assert.ok(angle < wedge.to - wedge.from && Math.hypot(x, y) < wedge.outer, id)
    }
    const reach = new Map<string, [number, number]>()
    for (const id of members) {
      const band = statusBand(model.nodesById.get(id)!), distance = Math.hypot(place.get(id)!.x, place.get(id)!.y), [low, high] = reach.get(band) ?? [Infinity, 0]
      reach.set(band, [Math.min(low, distance), Math.max(high, distance)])
    }
    const bands = [...reach.values()].sort((a, b) => a[0] - b[0])
    bands.forEach((band, index) => assert.ok(!index || band[0] > bands[index - 1][1], `${wedge.group} bands stay apart`))
    assert.ok(placement.captions.some(caption => caption.leader && members.includes(caption.id!)), `${wedge.group} has names`)
  }
})

test('companies behind the products of a condition are never presented as its own links', () => {
  const behind = companiesBehind(model, 'cond-as')
  assert.ok(behind.includes('co-edwards'))
  for (const id of behind) assert.ok(!model.links.get('cond-as')!.has(id), id)
  assert.deepEqual(linkStyle(undefined, 'line').dash, [2, 4])
  assert.deepEqual(companiesBehind(model, 'dev-sapien-3'), [])
  assert.deepEqual(companiesBehind(model, 'cond-as', new Set(['co-edwards'])), [], 'a hidden product brings no company')
})

test('Timeline puts every dated entry in its year and shows the undated ones too', () => {
  const placement = layoutTimeline(model, model.nodesById.keys()), { columns, lanes } = placement.axis!
  assert.equal(placement.places.length, nodes.filter(node => node.group !== 'condition' && node.group !== 'company').length)
  assert.deepEqual(overlaps(placement), [])
  for (const { id, x, y } of placement.places) {
    const date = model.nodesById.get(id)!.timelineDate, column = columns.find(item => x >= item.x && x < item.x + item.width)!
    const label = !date ? 'No date' : Number(date.slice(0, 4)) < 2006 ? 'Before 2006' : date.slice(0, 4)
    assert.equal(column?.label, label, id)
    const lane = lanes.find(item => y < item.y && y > item.y - item.height)!
    assert.equal(lane.group, model.nodesById.get(id)!.group, id)
  }
})

test('an entry in Timeline shows its connections alone, and leaves none out when each has a row', () => {
  const near = neighbors('dev-sapien-3'), placement = layoutTimelineFocus(model, 'dev-sapien-3', near)
  assert.deepEqual(new Set(ids(placement)), new Set(['dev-sapien-3', ...near]))
  assert.equal(placement.captions.length, placement.places.length)
  assert.deepEqual(new Set(ids(layoutTimelineFocus(model, 'cond-as', neighbors('cond-as')))), new Set(neighbors('cond-as')))
})

test('lines distinguish reviewed, draft and investigation links', () => {
  for (const edge of edges.filter(edge => edge.evidence)) {
    const dotted = ['investigated_for', 'option_to_acquire', 'terminated_acquisition', 'invested_in', 'acquired', 'portfolio_includes'].includes(edge.relationship)
    assert.deepEqual(linkStyle(edge, 'line').dash, dotted ? [2, 4] : [], edge.id)
  }
  const reviewed = edges.find(edge => edge.evidence && edge.relationship === 'used_in')!
  assert.deepEqual(linkStyle({ ...reviewed, isDraft: true }, 'line').dash, [6, 4])
})

test('the Atlas index draws the same map as the full records and stays small', () => {
  const index = toAtlasIndex(graph), text = JSON.stringify(index)
  assert.ok(text.length < JSON.stringify(graph).length / 8, `${text.length} characters`)
  const slim = fromAtlasIndex(JSON.parse(text))
  assert.deepEqual(slim.elements.edges.map(({ data }) => data.id), edges.map(edge => edge.id))
  const slimModel = buildAtlasModel(slim.elements.nodes.map(({ data }) => data), slim.elements.edges.map(({ data }) => data))
  assert.deepEqual(layoutIslands(slimModel, slimModel.nodesById.keys()), layoutIslands(model, model.nodesById.keys()))
  assert.deepEqual(layoutTimeline(slimModel, slimModel.nodesById.keys()), layoutTimeline(model, model.nodesById.keys()))
  assert.deepEqual(layoutFocus(slimModel, 'cond-as', [...slimModel.links.get('cond-as')!.keys()]), layoutFocus(model, 'cond-as', neighbors('cond-as')))
  const published = JSON.parse(readFileSync(new URL('../public/atlas-index.json', import.meta.url), 'utf8'))
  assert.deepEqual({ ...published, meta: null }, { ...JSON.parse(text), meta: null }, 'run npm run build:graph')
})
