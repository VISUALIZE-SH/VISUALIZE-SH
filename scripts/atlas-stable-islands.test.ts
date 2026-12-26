import assert from 'node:assert/strict'
import test from 'node:test'
import { conditionOrder, directConditionTargets, directTargetIds } from '../src/graph/stableIslands'
import type { GraphEdgeData, GraphNodeData, NodeGroup } from '../src/types/entities'

function node(id: string, group: NodeGroup, category?: string): GraphNodeData {
  return { id, group, label: id, category, degree: 0, isDraft: true, pulse: 0, entity: { id } } as GraphNodeData
}
function edge(source: string, target: string, relationship: GraphEdgeData['relationship']): GraphEdgeData {
  return { id: `${source}:${relationship}:${target}`, source, target, relationship }
}
const nodes = [
  node('cond-a', 'condition', 'Aortic valve disease'), node('cond-b', 'condition', 'Mitral valve disease'),
  node('device-a', 'device'), node('device-b', 'device'), node('device-shared', 'device'),
  node('procedure-b', 'procedure'), node('company-a', 'company'), node('company-incubator', 'company'),
  node('trial-a', 'trial'), node('orphan', 'company'), node('device-context-only', 'device'),
]
const edges = [
  edge('device-a', 'cond-a', 'treats'), edge('device-b', 'cond-b', 'treats'),
  edge('device-shared', 'cond-a', 'treats'), edge('device-shared', 'cond-b', 'investigated_for'),
  edge('procedure-b', 'cond-b', 'treats'), edge('device-a', 'company-a', 'made_by'),
  edge('device-b', 'company-a', 'made_by'), edge('trial-a', 'cond-b', 'studies'),
  edge('trial-a', 'device-a', 'evaluates'), edge('device-a', 'procedure-b', 'used_in'),
  edge('device-context-only', 'procedure-b', 'used_in'), edge('company-incubator', 'company-a', 'portfolio_includes'),
]

test('direct targets exclude company, procedure, and trial paths and include explicit investigations', () => {
  assert.deepEqual(directTargetIds('device-a', edges, nodes), ['cond-a'])
  assert.deepEqual(directTargetIds('device-shared', edges, nodes), ['cond-a', 'cond-b'])
  assert.deepEqual(directTargetIds('device-context-only', edges, nodes), [])
  assert.deepEqual(directTargetIds('trial-a', edges, nodes), [])
  const corporateChanges = [edge('company-a', 'cond-b', 'treats'), edge('company-incubator', 'company-a', 'acquired')]
  assert.deepEqual(directConditionTargets(nodes, [...edges, ...corporateChanges]), directConditionTargets(nodes, edges))
  // Check actual node groups, rather than trusting a condition-looking ID.
  assert.deepEqual(directTargetIds('device-a', [...edges, edge('device-a', 'company-a', 'treats')], nodes), ['cond-a'])
})

test('conditions of one clinical category stay next to each other in any input order', () => {
  const conditions = [node('cond-b', 'condition', 'Mitral valve disease'), node('cond-x', 'condition', 'Unlisted'), node('cond-a', 'condition', 'Aortic valve disease'), node('cond-c', 'condition', 'Mitral valve disease')]
  const ids = conditionOrder(conditions).map(item => item.id)
  assert.deepEqual(ids, ['cond-b', 'cond-c', 'cond-a', 'cond-x'])
  assert.deepEqual(conditionOrder([...conditions].reverse()).map(item => item.id), ids)
})
