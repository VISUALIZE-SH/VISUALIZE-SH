import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { versionsForGraphEntity } from '../src/data/atlas-navigation'
import { byId, forVersion } from '../src/data/intelligence'
import { therapySnapshots } from '../src/data/therapy-snapshots'
import type { GraphNodeData } from '../src/types/entities'
import type { IntelligenceData } from '../src/types/intelligence'

const data: IntelligenceData = JSON.parse(readFileSync(new URL('../public/intelligence.json', import.meta.url), 'utf8'))
const nodes: GraphNodeData[] = JSON.parse(readFileSync(new URL('../public/graph.json', import.meta.url), 'utf8')).elements.nodes.map((node: { data: GraphNodeData }) => node.data)

test('record lookups return what a search through the collection returns', () => {
  const doubled = [{ id: 'a', n: 1 }, { id: 'a', n: 2 }]
  assert.equal(byId(doubled).get('a'), doubled[0])
  assert.equal(byId(data.sources).get('no-such-source'), undefined)
  for (const source of data.sources) assert.equal(byId(data.sources).get(source.id), source)
  for (const { id } of data.versions) {
    assert.deepEqual(forVersion(data.decisions, id), data.decisions.filter(item => item.versionIds.includes(id)), id)
    assert.deepEqual(forVersion(data.media ?? [], id), (data.media ?? []).filter(item => item.versionIds.includes(id)), id)
  }
})

test('therapy snapshots list exactly the therapies without a version of their own', () => {
  const expected = nodes.filter(node => node.entity.type === 'therapy' && !versionsForGraphEntity(data, node.id).length).map(node => node.id).sort()
  assert.deepEqual(therapySnapshots(data, nodes).map(row => row.therapy.id).sort(), expected)
})
