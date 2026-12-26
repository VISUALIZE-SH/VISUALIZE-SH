import { memo, useMemo } from 'react'
import type { IntelligenceData } from '../../types/intelligence'
import { therapySnapshots } from '../../data/therapy-snapshots'
import { GroupedTable, WIDTH, type Column, type ProductInfo } from './DataTables'
import EvidenceReferences from './EvidenceReferences'
import DeviceSketchViews, { SketchSources } from './DeviceSketchViews'

type Snapshot = ReturnType<typeof therapySnapshots>[number]

const COLUMNS: Column<Snapshot>[] = [
  { id: 'type', label: 'Type', width: WIDTH.cell, cell: ({ therapy }) => ({ content: <>{therapy.therapyType}<small>{therapy.subtype}{therapy.curation.status === 'draft' && ' · draft record'}</small></> }) },
  { id: 'configuration', label: 'Pictured configuration', width: WIDTH.wide, cell: ({ illustration }) => ({ content: illustration?.configuration ?? 'Illustration unavailable', gap: !illustration }) },
]
const rowKey = (row: Snapshot) => row.therapy.id
const product = ({ therapy, illustration, maker }: Snapshot): ProductInfo => ({ name: therapy.name, maker, thumb: illustration, lifecycleStatus: therapy.lifecycleStatus, lifecycleDetail: therapy.lifecycleDetail })

export default memo(function TherapySnapshots({ data, rows, initialRows }: { data: IntelligenceData; rows: Snapshot[]; initialRows: number }) {
  const { sources, detail } = useMemo(() => {
    const byUrl = new Map<string, number[]>()
    data.sources.forEach((source, index) => byUrl.set(source.url, [...byUrl.get(source.url) ?? [], index]))
    return {
      sources: ({ therapy, illustration }: Snapshot) => [...new Set([...therapy.curation.sources ?? [], ...illustration?.sources.map(source => source.url) ?? []])].flatMap(url => byUrl.get(url) ?? [])
        .sort((left, right) => left - right).map(index => data.sources[index]),
      detail: ({ therapy, illustration }: Snapshot) => <>
        <DeviceSketchViews paths={illustration?.views} name={therapy.name} />
        {illustration && <div className="intel-sketch-notes">
          <ul>{illustration.limitations.map((limit, i) => <li key={i}>{limit}</li>)}</ul>
          <SketchSources sources={illustration.sources} />
        </div>}
        <EvidenceReferences data={data} entityId={therapy.id} name={therapy.name} />
        {therapy.links?.map(link => <p key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.label} ↗</a></p>)}
      </>,
    }
  }, [data])
  if (!rows.length) return null
  return <div className="intel-spec-tables">
    <p className="intel-data-result-note">Therapy snapshots — exact-version data is not yet curated. Illustrations show the named pictured configuration, not a verified clinical build or dated regulatory record.</p>
    <GroupedTable<Snapshot> id="therapy-snapshots" label="Therapy snapshots" rows={rows} initialRows={initialRows} rowKey={rowKey} product={product} sources={sources} detail={detail} columns={COLUMNS} />
  </div>
})
