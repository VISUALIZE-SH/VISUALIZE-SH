import index from '../../data/illustrations/device-thumbnail-index.json'
import therapyIndex from '../../data/illustrations/therapy-thumbnail-index.json'
import familyDefaults from '../../data/illustrations/family-default-versions.json'

/** Artwork approval is separate from clinical evidence and product authorization. */
export interface DeviceIllustration {
  assetPath: string
  alt: string
}
export type SketchViewPaths = Record<'oblique' | 'front' | 'top', string>
export interface IllustrationSource {
  title: string
  url: string
  locator: string
}
type ProfileViewPaths = Partial<Record<'side' | 'top' | 'distal' | 'reference', string>>
export interface ProfileIllustration extends DeviceIllustration {
  views?: SketchViewPaths
  profileViews?: ProfileViewPaths
}
export interface IllustrationNotes {
  configuration?: string
  limitations: string[]
  sources: IllustrationSource[]
}
interface VersionIllustration extends ProfileIllustration {
  notes?: IllustrationNotes
}

const illustrations = new Map<string, VersionIllustration>(
  index.map(({ versionId, ...illustration }) => [versionId, illustration]),
)

export function schematicAssetUrl(path: string): string {
  const base = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'
  return `${base}${path.replace(/^\/+/, '')}`
}

/** Exact-version lookup only: held and newly added versions have no substitute. */
export function deviceIllustrationFor(versionId: string): VersionIllustration | undefined {
  return illustrations.get(versionId)
}

/**
 * The version a family card pictures before the reader picks one: the authored
 * default when it is an illustrated device version in the given list, otherwise
 * the first illustrated device version in list order.
 */
export function defaultIllustratedVersion<V extends { id: string; kind: string }>(familyId: string, versions: V[]): V | undefined {
  const illustrated = versions.filter(version => version.kind === 'device' && illustrations.has(version.id))
  const authoredId = (familyDefaults as Record<string, string>)[familyId]
  return illustrated.find(version => version.id === authoredId) ?? illustrated[0]
}

/** Pictured graph-level concepts never substitute for exact-version artwork. */
export function therapyIllustrationFor(entityId: string) {
  return therapyIndex.find(item => item.entityId === entityId)
}
