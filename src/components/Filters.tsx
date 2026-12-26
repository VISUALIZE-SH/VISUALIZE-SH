import type { GraphMeta, NodeGroup, RegulatoryStatus } from '../types/entities'
import { GROUP_META, GROUP_ORDER } from '../graph/palette'
import EntitySwatch from './EntitySwatch'
import Legend from './Legend'

interface Props {
  stableIslands?: boolean
  meta: GraphMeta
  activeGroups: Set<NodeGroup>
  onToggleGroup: (g: NodeGroup) => void
  activeRegulatory: Set<RegulatoryStatus>
  onToggleRegulatory: (r: RegulatoryStatus) => void
  showDrafts: boolean
  onToggleDrafts: () => void
  materialQuery: string
  onMaterialQueryChange: (query: string) => void
  materialMatchCount: number
  materialSuggestions: string[]
  /** Materials come with the full records, a moment after the map. */
  materialsReady: boolean
  materialsFailed: boolean
  onReset: () => void
}

const REGULATORY: { id: RegulatoryStatus; label: string }[] = [
  { id: 'approved', label: 'Approved' },
  { id: 'investigational', label: 'Investigational' },
  { id: 'discontinued', label: 'Discontinued' },
  { id: 'unknown', label: 'Current status unverified' },
]

export default function Filters({
  stableIslands,
  meta,
  activeGroups,
  onToggleGroup,
  activeRegulatory,
  onToggleRegulatory,
  showDrafts,
  onToggleDrafts,
  materialQuery,
  onMaterialQueryChange,
  materialMatchCount,
  materialSuggestions,
  materialsReady,
  materialsFailed,
  onReset,
}: Props) {
  return (
    <div className="filters">
      <div className="filters-head">
        <h2>Filters</h2>
        <button className="link-btn" onClick={onReset}>
          Reset
        </button>
      </div>

      <section className="filter-group">
        <h3>Entity type</h3>
        {GROUP_ORDER.map((g) => (
          <label key={g} className="check">
            <input
              type="checkbox"
              checked={activeGroups.has(g)}
              onChange={() => onToggleGroup(g)}
            />
            <EntitySwatch group={g} />
            <span className="check-label">{GROUP_META[g].label}</span>
            <span className="count">{meta.counts[g] ?? 0}</span>
          </label>
        ))}
      </section>

      <section className="filter-group">
        <h3>Regulatory status</h3>
        {REGULATORY.map((r) => (
          <label key={r.id} className="check">
            <input
              type="checkbox"
              checked={activeRegulatory.has(r.id)}
              onChange={() => onToggleRegulatory(r.id)}
            />
            <span className="check-label">{r.label}</span>
          </label>
        ))}
        <p className="filter-note">Applies to device, pharma &amp; digital nodes.</p>
      </section>

      <section className="filter-group">
        <h3>Implant material</h3>
        <div className="material-filter-wrap">
          <input
            className="material-filter"
            type="search"
            list="material-suggestions"
            placeholder="Nitinol, bovine pericardium…"
            value={materialQuery}
            disabled={!materialsReady}
            onChange={(event) => onMaterialQueryChange(event.target.value)}
            aria-label="Filter by implant material"
          />
          {materialQuery && (
            <button
              type="button"
              onClick={() => onMaterialQueryChange('')}
              aria-label="Clear material filter"
            >
              ✕
            </button>
          )}
        </div>
        <datalist id="material-suggestions">
          {materialSuggestions.map((material) => (
            <option value={material} key={material} />
          ))}
        </datalist>
        <p className="filter-note material-filter-note">
          {!materialsReady
            ? materialsFailed ? 'Materials could not be loaded. Reload the page to try again.' : 'Loading materials…'
            : materialQuery
            ? `${materialMatchCount} matching ${materialMatchCount === 1 ? 'device' : 'devices'}`
            : 'Filters devices by frame, tissue, fabric, coating, sensor, or anchor material.'}
        </p>
      </section>

      <section className="filter-group">
        <h3>Curation</h3>
        <label className="check">
          <input type="checkbox" checked={showDrafts} onChange={onToggleDrafts} />
          <span className="check-label">
            Show drafts <span className="count">{meta.draftCount}</span>
          </span>
        </label>
        <p className="filter-note">
          Auto-suggested, not yet curated (dashed outline).
        </p>
      </section>

      <Legend stableIslands={stableIslands} />
    </div>
  )
}
