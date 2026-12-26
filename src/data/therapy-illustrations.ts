import therapyIndex from '../../data/illustrations/therapy-thumbnail-index.json'

/** Pictured graph-level concepts never substitute for exact-version artwork. */
export function therapyIllustrationFor(entityId: string) {
  return therapyIndex.find(item => item.entityId === entityId)
}
