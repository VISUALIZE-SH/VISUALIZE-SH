import assert from 'node:assert/strict'
import test from 'node:test'
import { atlasLifecycleFlags } from '../src/data/lifecycle'
import type { Entity } from '../src/types/entities'

function therapy(overrides: Record<string, unknown> = {}): Entity {
  return {
    id: 'dev-fixture', type: 'therapy', therapyType: 'device', name: 'Fixture',
    treats: ['cond-hf'], regulatoryStatus: 'approved', curation: { status: 'curated', lastUpdated: '2026-01-01' },
    ...overrides,
  } as Entity
}

test('Atlas lifecycle flags require a sourced lifecycle state and stay scoped to that entity', () => {
  const affectedKit = therapy({ lifecycleStatus: 'recalled', lifecycleDetail: 'Recall limited to specified accessory kits.' })
  const heartMatePump = therapy({ id: 'dev-heartmate-3', name: 'HeartMate 3 LVAD', regulatoryDetail: 'Specific accessories/lots have separate recalls; pump itself is not labeled recalled.' })
  const historicalUnverified = therapy({ id: 'dev-corcap', regulatoryStatus: 'discontinued' })
  const terminatedTrial = {
    id: 'trial-ended', type: 'trial', name: 'Terminated trial', status: 'terminated', conditions: [], therapies: [], resultStatus: 'negative', curation: { status: 'curated', lastUpdated: '2026-01-01' },
  } as unknown as Entity

  assert.deepEqual(atlasLifecycleFlags(affectedKit), { isHalted: false, isRetired: true })
  assert.deepEqual(atlasLifecycleFlags(heartMatePump), { isHalted: false, isRetired: false })
  assert.deepEqual(atlasLifecycleFlags(historicalUnverified), { isHalted: false, isRetired: false })
  assert.deepEqual(atlasLifecycleFlags(terminatedTrial), { isHalted: true, isRetired: false })
})
