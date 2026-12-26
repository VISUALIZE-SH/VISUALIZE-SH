import type { GraphData } from '../types/entities'
import { fromAtlasIndex, type AtlasIndex } from './atlas-index'

// These files live in public/ and are copied to the site root at build time.
// BASE_URL makes the path correct under a GitHub Pages sub-path as well as in dev.
async function load<T>(file: string): Promise<T> {
  // Revalidate public data so a reload sees newly reviewed News after deployment.
  const requestOptions = { method: 'GET', cache: 'no-cache' as const }
  const res = await fetch(`${import.meta.env.BASE_URL}${file}`, requestOptions)
  if (!res.ok) {
    throw new Error(`Failed to load graph data (HTTP ${res.status})`)
  }
  return (await res.json()) as T
}

export const loadGraph = () => load<GraphData>('graph.json')

/** The map without record details, about a tenth of the full download. */
export const loadAtlasIndex = async () => fromAtlasIndex(await load<AtlasIndex>('atlas-index.json'))
