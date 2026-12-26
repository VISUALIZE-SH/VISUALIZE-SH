import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { GraphData, NewsItem, NodeGroup, RegulatoryStatus } from './types/entities'
import type { AppMode, IntelligenceData } from './types/intelligence'
import { loadAtlasIndex, loadGraph } from './data/loadGraph'
import { orderNews, splitNewsArchive } from './data/news-archive'
import { loadIntelligence } from './data/intelligence'
import { atlasTopicNodeIds, hasAtlasTopic, normalizeAtlasTopic } from './data/atlas-topic'
import { versionForGraphEntities, versionsForGraphEntity } from './data/atlas-navigation'
import { parseWorkspace, scopeToCondition, workspaceQuery, type WorkspaceState } from './data/workspace-state'
import { GROUP_ORDER } from './graph/palette'
import { LAYOUT_LABELS, type LayoutName } from './graph/layouts'
import { buildAtlasModel } from './atlas/model'
import { applyResolvedTheme, DARK_MODE_QUERY, readThemePreference, resolveDarkTheme, writeThemePreference, type ThemePreference } from './theme'
import Header from './components/Header'
import Filters from './components/Filters'
import DetailPanel from './components/DetailPanel'
import About from './components/About'
import NewsletterSignup from './components/NewsletterSignup'
import EditorialPrompt from './components/EditorialPrompt'
import LocalArticlePage from './components/LocalArticlePage'
import { therapyIllustrationFor } from './data/therapy-illustrations'
import AtlasGraphBoundary from './components/AtlasGraphBoundary'
import { localArticleContentPath } from './editorial/local-articles'
import './workspace.css'

// Mode content and the graph canvas load on demand; App owns only shared state
// and navigation, while each workspace owns its evidence presentation.
const loadAtlasMap = () => import('./components/AtlasMap')
const AtlasMap = lazy(loadAtlasMap)
const AtlasEvidence = lazy(() => import('./components/intelligence/AtlasEvidence'))
// The device illustration notes are large: only the workspaces that show them load them.
const ProfileCatalog = lazy(() => import('./components/intelligence/ProfileCatalog'))
const loadDataWorkspace = () => import('./components/intelligence/DataWorkspace')
const DataWorkspace = lazy(loadDataWorkspace)
const NewsWorkspace = lazy(() => import('./components/intelligence/NewsWorkspace'))
const ALL_REGULATORY: RegulatoryStatus[] = ['approved', 'investigational', 'discontinued', 'unknown']
const NO_HIGHLIGHTS = new Set<string>()
const ATLAS_LAYOUTS: LayoutName[] = ['islands', 'timeline']

/** Keep the previous set while its contents stay the same, so new data objects do not redraw the map. */
function useSameSet(next: Set<string>): Set<string> {
  const kept = useRef(next)
  if (kept.current.size !== next.size || [...next].some(id => !kept.current.has(id))) kept.current = next
  return kept.current
}

/** Kept with a browser history entry made on the map: the subject before it, empty for the whole map. */
interface MapStep { from: string }

export default function App() {
  const [graph, setGraph] = useState<GraphData | null>(null)
  // The Atlas starts from its small index; full records replace it a moment later.
  const [recordsLoaded, setRecordsLoaded] = useState(false)
  const [intelligence, setIntelligence] = useState<IntelligenceData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [evidenceError, setEvidenceError] = useState<string | null>(null)
  const articleContentPath = localArticleContentPath(window.location.pathname)
  const [workspace, setWorkspace] = useState(() => {
    const parsed = parseWorkspace(window.location.search)
    return articleContentPath && !new URLSearchParams(window.location.search).has('mode')
      ? { ...parsed, mode: 'news' as const }
      : parsed
  })
  const [compareNotice, setCompareNotice] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(workspace.nodeId || null)
  const [activeGroups, setActiveGroups] = useState<Set<NodeGroup>>(new Set(GROUP_ORDER))
  const [activeRegulatory, setActiveRegulatory] = useState<Set<RegulatoryStatus>>(new Set(ALL_REGULATORY))
  const [showDrafts, setShowDrafts] = useState(true)
  const [materialQuery, setMaterialQuery] = useState('')
  const [layoutName, setLayoutName] = useState<LayoutName>('islands')
  const [aboutOpen, setAboutOpen] = useState(false)
  const [newsletterOpen, setNewsletterOpen] = useState(false)
  const [leftOpen, setLeftOpen] = useState(false)
  const [filtersCollapsed, setFiltersCollapsed] = useState(false)
  const [accessibilityMode, setAccessibilityMode] = useState(false)
  const [themePreference, setThemePreference] = useState<ThemePreference>(readThemePreference)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(DARK_MODE_QUERY).matches)
  const [trail, setTrail] = useState<string[]>([])
  const [movedCount, setMovedCount] = useState(0)
  /** On a phone the record opens over the map only when asked for. */
  const [recordOpen, setRecordOpen] = useState(false)
  const [resetRequest, setResetRequest] = useState(0)
  const mapDrawnRef = useRef<() => void>(() => undefined)
  const [fitRequest, setFitRequest] = useState(0)
  const graphView = workspace.mode === 'atlas' && workspace.atlasView === 'graph'
  const newsArchiveView = workspace.mode === 'news' && workspace.newsView === 'archive'
  const darkMode = resolveDarkTheme(themePreference, systemDark)

  useEffect(() => {
    const loadRecords = () => loadGraph().then(full => { setGraph(full); setRecordsLoaded(true); setError(null) }).catch((err: unknown) => setError(String(err)))
    const loadEvidence = () => loadIntelligence().then(setIntelligence).catch((err: unknown) => setEvidenceError(String(err)))
    if (graphView) {
      void loadAtlasMap().catch(() => undefined) // the boundary around the canvas reports a failed load
      // Topic matches read whole records, so a topic link waits for them.
      const map = workspace.atlasTopic ? Promise.resolve(false) : loadAtlasIndex().then(index => { setGraph(current => current ?? index); return true }).catch(() => false)
      // Parsing the full records blocks the page for a moment, so the map is drawn first.
      const drawn = new Promise<void>(resolve => { mapDrawnRef.current = resolve; window.setTimeout(resolve, 5000) })
      void map.then(loaded => loaded ? drawn : undefined).then(loadRecords).then(loadEvidence)
    } else if (workspace.mode === 'data') {
      // The tables need the evidence; names for the filters come from the small index.
      // The full records add the therapy snapshots at the end of the page.
      void loadDataWorkspace().catch(() => undefined)
      void loadAtlasIndex().then(index => setGraph(current => current ?? index)).catch(() => undefined)
      void loadEvidence().then(loadRecords)
    } else {
      void loadRecords()
      void loadEvidence()
    }
    const onPopState = () => {
      const next = parseWorkspace(window.location.search)
      setWorkspace(next)
      setSelectedId(next.nodeId || null)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  // The view the page opens with decides the loading order, once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Leaving the map before it is drawn must not hold the records back.
  useEffect(() => { if (!graphView) mapDrawnRef.current() }, [graphView])

  // Follow operating-system changes while in System mode; a manual choice is
  // persisted locally and applies uniformly to DOM and graph-rendered surfaces.
  useEffect(() => {
    const media = window.matchMedia(DARK_MODE_QUERY)
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  useEffect(() => {
    writeThemePreference(themePreference)
    applyResolvedTheme(darkMode)
  }, [themePreference, darkMode])

  function navigate(patch: Partial<WorkspaceState>, hash = '', state: MapStep | null = null) {
    // Serialize every shareable choice through one URL boundary so browser
    // history and copied links restore the same workspace state.
    const next = { ...workspace, ...patch }
    setWorkspace(next)
    if (patch.nodeId !== undefined) setSelectedId(patch.nodeId || null)
    const url = new URL(window.location.href)
    if (articleContentPath) {
      url.pathname = import.meta.env.BASE_URL
      url.search = workspaceQuery(next)
      url.hash = hash
      window.location.assign(url)
      return
    }
    url.search = workspaceQuery(next)
    url.hash = hash
    window.history.pushState(state, '', url)
    setLeftOpen(false)
  }

  const nodes = useMemo(() => graph?.elements.nodes.map(n => n.data) ?? [], [graph])
  const edges = useMemo(() => graph?.elements.edges.map(e => e.data) ?? [], [graph])
  const reviewedVisibleEdges = useMemo(() => edges.filter(edge => showDrafts || !edge.isDraft), [edges, showDrafts])
  const nodesById = useMemo(() => new Map(nodes.map(n => [n.id, n])), [nodes])
  const conditions = nodes.filter(node => node.group === 'condition')
  const scoped = useMemo(() => intelligence ? scopeToCondition(intelligence, workspace.conditionId) : null, [intelligence, workspace.conditionId])
  const eligibleCompareCategory = scoped?.comparisonCategories?.find(category => category.id === workspace.compareCategory)
  const compareVersionIds = eligibleCompareCategory
    ? workspace.compareVersionIds.filter(id => eligibleCompareCategory.versionIds.includes(id)).slice(0, 4)
    : []
  const eligibleConfigurations = scoped?.comparative?.device_configurations.filter(configuration => compareVersionIds.includes(configuration.product_version_id)) ?? []
  const selectedConfigurationByVersion = new Map<string, string>()
  for (const id of workspace.compareConfigurationIds) {
    const configuration = eligibleConfigurations.find(item => item.configuration_id === id)
    if (configuration && !selectedConfigurationByVersion.has(configuration.product_version_id)) selectedConfigurationByVersion.set(configuration.product_version_id, id)
  }
  const compareConfigurationIds = compareVersionIds.flatMap(id => selectedConfigurationByVersion.get(id) ? [selectedConfigurationByVersion.get(id)!] : [])
  // Deep links and shared condition changes can make a comparison stale. Prune
  // it in place and keep the remaining exact versions in their authored order.
  useEffect(() => {
    if (!scoped) return
    const categoryExists = !workspace.compareCategory || Boolean(eligibleCompareCategory)
    const nextCategory = categoryExists ? workspace.compareCategory : ''
    const nextIds = eligibleCompareCategory ? compareVersionIds : []
    const nextConfigurationIds = eligibleCompareCategory ? compareConfigurationIds : []
    if (nextCategory === workspace.compareCategory && nextIds.length === workspace.compareVersionIds.length && nextIds.every((id, index) => id === workspace.compareVersionIds[index]) && nextConfigurationIds.length === workspace.compareConfigurationIds.length && nextConfigurationIds.every((id, index) => id === workspace.compareConfigurationIds[index])) return
    const removedCount = workspace.compareVersionIds.length - nextIds.length
    const removedConfigurations = workspace.compareConfigurationIds.length - nextConfigurationIds.length
    setCompareNotice(!categoryExists && workspace.compareCategory
      ? 'The comparison category is unavailable for this condition, so its selected devices were removed.'
      : !workspace.compareCategory && removedCount > 0
        ? 'Selected devices were removed because the comparison category was missing or invalid.'
      : removedCount > 0
        ? `${removedCount} selected ${removedCount === 1 ? 'device was' : 'devices were'} removed because ${removedCount === 1 ? 'it is' : 'they are'} not eligible for this category.`
        : removedConfigurations > 0
          ? `${removedConfigurations} selected ${removedConfigurations === 1 ? 'configuration was' : 'configurations were'} removed because ${removedConfigurations === 1 ? 'it is' : 'they are'} not eligible for these devices.`
        : '')
    const next = { ...workspace, compareCategory: nextCategory, compareVersionIds: nextIds, compareConfigurationIds: nextConfigurationIds }
    setWorkspace(next)
    const url = new URL(window.location.href)
    url.search = workspaceQuery(next)
    window.history.replaceState(window.history.state, '', url)
  }, [scoped, eligibleCompareCategory, compareVersionIds, compareConfigurationIds, workspace])
  const selectedVersion = scoped?.versions.find(version => version.id === workspace.versionId)
  const versionId = selectedVersion?.id ?? null
  const selectedNode = selectedId ? nodesById.get(selectedId) ?? null : null
  // The map answers a click first; the record follows in the next moment.
  const settledNode = useDeferredValue(selectedNode)
  const selectedNodeNews = graph?.news.filter(item => selectedId && item.relevantNodeIds.includes(selectedId)) ?? []
  const graphVersions = intelligence && selectedNode?.entity.type === 'therapy' ? versionsForGraphEntity(intelligence, selectedNode.id) : []
  const profileLinks = graphVersions.map(version => {
    const family = intelligence?.families.find(item => item.id === version.familyId)
    const context = { atlasView: 'profiles' as const, atlasTopic: '', versionId: version.id, nodeId: '', isolateNode: false, searchQuery: '', conditionId: family?.conditionIds.includes(workspace.conditionId) ? workspace.conditionId : '' }
    return {
      id: version.id, name: version.name,
      href: `?${workspaceQuery({ ...workspace, ...context, mode: 'atlas' })}`,
      dataHref: `?${workspaceQuery({ ...workspace, ...context, mode: 'data', dataView: 'browse' })}`,
    }
  })
  const hasTherapySketch = selectedNode?.entity.type === 'therapy' && selectedNode.entity.therapyType === 'device' &&
    Boolean(therapyIllustrationFor(selectedNode.id))
  const landscapeProfileHref = intelligence && selectedNode?.entity.type === 'therapy' && (!graphVersions.length || hasTherapySketch)
    ? `?${workspaceQuery({ ...workspace, mode: 'atlas', atlasView: 'profiles', atlasTopic: '', versionId: '', nodeId: '', isolateNode: false, searchQuery: '', conditionId: selectedNode.entity.treats.includes(workspace.conditionId) ? workspace.conditionId : '' })}#profile-${selectedNode.id}`
    : undefined
  const materialSuggestions = useMemo(() => [...new Set(nodes.flatMap(node => node.entity.type === 'therapy' ? (node.entity.materials ?? []).map(material => material.name) : []))].sort(), [nodes])
  const normalizedMaterialQuery = materialQuery.trim().toLowerCase()
  const atlasTopicMatchIds = useMemo(() => workspace.atlasTopic ? atlasTopicNodeIds(nodes, workspace.atlasTopic) : NO_HIGHLIGHTS, [nodes, workspace.atlasTopic])
  const atlasTopics = useMemo(() => {
    if (workspace.mode !== 'news') return NO_HIGHLIGHTS // only News links topics
    const topics = new Set((graph?.news ?? []).flatMap((item) => item.topicTags))
    return new Set([...topics].filter((topic) => hasAtlasTopic(nodes, topic)).map(normalizeAtlasTopic))
  }, [graph, nodes, workspace.mode])
  const materialMatches = useMemo(() => new Set(nodes.filter(node => node.entity.type === 'therapy' && node.entity.materials?.some(material => [material.name, material.role, material.category, material.note].join(' ').toLowerCase().includes(normalizedMaterialQuery))).map(node => node.id)), [nodes, normalizedMaterialQuery])
  const conditionMatches = useMemo(() => new Set(nodes.filter(node => {
    if (!workspace.conditionId) return true
    const entity = node.entity
    return entity.id === workspace.conditionId || (entity.type === 'therapy' && (entity.treats.includes(workspace.conditionId) || reviewedVisibleEdges.some(edge => edge.source === entity.id && edge.target === workspace.conditionId && ['treats', 'investigated_for'].includes(edge.relationship)))) || (entity.type === 'trial' && entity.conditions.includes(workspace.conditionId))
  }).map(node => node.id)), [nodes, reviewedVisibleEdges, workspace.conditionId])
  const therapyNodes = useMemo(() => nodes.filter(node => node.entity.type === 'therapy' && conditionMatches.has(node.id)), [nodes, conditionMatches])
  // Graph visibility is a separate projection from the evidence scope above:
  // hiding a node must not silently remove an intelligence record. A chosen condition
  // is the subject of the map, not a filter on it.
  const visibleIds = useSameSet(useMemo(() => new Set(nodes.filter(node => {
    if (!activeGroups.has(node.group) || (node.isDraft && !showDrafts)) return false
    if (normalizedMaterialQuery && !materialMatches.has(node.id)) return false
    if (workspace.atlasTopic && !atlasTopicMatchIds.has(node.id)) return false
    return node.entity.type !== 'therapy' || activeRegulatory.has(node.entity.regulatoryStatus)
  }).map(node => node.id)), [nodes, activeGroups, showDrafts, normalizedMaterialQuery, materialMatches, workspace.atlasTopic, atlasTopicMatchIds, activeRegulatory]))
  // The map depends on ids, labels, links and dates only, which the index and the full records share.
  const mapKey = graph ? `${graph.meta.generatedAt}:${nodes.length}:${reviewedVisibleEdges.length}` : ''
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => mapKey ? buildAtlasModel(nodes, reviewedVisibleEdges) : null, [mapKey])
  // A condition chosen in the context bar is the subject of the map until an entry is opened.
  const focusId = model && selectedId && model.nodesById.has(selectedId) ? selectedId : model && workspace.conditionId && model.nodesById.has(workspace.conditionId) ? workspace.conditionId : null
  // Going to an entry already on the path returns to it; anything else extends the path.
  useEffect(() => {
    setTrail(path => !focusId ? [] : path.includes(focusId) ? path.slice(0, path.indexOf(focusId) + 1) : [...path, focusId])
  }, [focusId])
  // News lists the newest NEWS_PAGE_LIMIT items and the News Archive the rest;
  // Atlas panels, topics and search keep using every published item.
  const newsPages = useMemo(() => splitNewsArchive(orderNews(graph?.news ?? [])), [graph])
  const archivedNewsIds = useMemo(() => new Set(newsPages.archive.map(item => item.id)), [newsPages])
  const legacyNews = useMemo(() => (newsArchiveView ? newsPages.archive : newsPages.current).filter(item => !workspace.conditionId || item.relevantNodeIds.some(id => conditionMatches.has(id))), [newsPages, newsArchiveView, workspace.conditionId, conditionMatches])
  function openNewsView(newsView: WorkspaceState['newsView']) {
    navigate({ newsView })
    document.getElementById('workspace-main')?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }

  function openVersion(id: string, mode: AppMode = 'atlas') {
    const version = intelligence?.versions.find(item => item.id === id)
    const family = intelligence?.families.find(item => item.id === version?.familyId)
    navigate({ mode, atlasView: 'profiles', atlasTopic: '', versionId: id, nodeId: '', isolateNode: false, ...(mode === 'data' ? { dataView: 'browse', searchQuery: '' } : {}), ...(!family?.conditionIds.includes(workspace.conditionId) ? { conditionId: '' } : {}) })
  }
  function openProfileLink(href: string) {
    const url = new URL(href, window.location.href)
    navigate(parseWorkspace(url.search), url.hash)
  }
  function openAtlasTopic(topic: string) {
    setActiveGroups(new Set(GROUP_ORDER))
    setActiveRegulatory(new Set(ALL_REGULATORY))
    setShowDrafts(true)
    setMaterialQuery('')
    setLayoutName('islands')
    setSelectedId(null)
    navigate({ mode: 'atlas', atlasView: 'graph', atlasTopic: topic, conditionId: '', versionId: '', nodeId: '', isolateNode: false })
  }
  function openGraphNode(id: string) {
    setSelectedId(id)
    setLayoutName('islands')
    navigate({ mode: 'atlas', atlasView: 'graph', atlasTopic: '', versionId: '', nodeId: id, isolateNode: false })
  }
  function handleModeChange(mode: AppMode) {
    if (mode === 'atlas') {
      setLayoutName('islands')
      navigate({ mode, atlasView: 'graph', atlasTopic: '', nodeId: '', versionId: '', newsFrom: '', newsTo: '', searchQuery: '', isolateNode: false })
      return
    }
    // News has its own publication window and must never carry evidence or
    // regulatory context forward from Atlas/Data.
    if (mode === 'news') {
      navigate({ mode, newsView: 'latest', atlasTopic: '', jurisdiction: '', asOf: '', searchQuery: '', nodeId: '', isolateNode: false })
      return
    }
    navigate({ mode, atlasTopic: '', newsFrom: '', newsTo: '', searchQuery: '', nodeId: '', isolateNode: false })
  }
  function handleDataViewChange(dataView: 'browse' | 'compare') {
    setCompareNotice('')
    if (dataView === 'compare' && workspace.versionId && compareVersionIds.length === 0) {
      const category = scoped?.comparisonCategories?.find(item => item.versionIds.includes(workspace.versionId))
      navigate({ dataView, ...(category ? { compareCategory: category.id, compareVersionIds: [workspace.versionId, ...compareVersionIds.filter(id => id !== workspace.versionId)].slice(0, 4) } : {}) })
      return
    }
    navigate({ dataView })
  }
  function handleCompareCategoryChange(compareCategory: string) {
    setCompareNotice('')
    const category = scoped?.comparisonCategories?.find(item => item.id === compareCategory)
    const nextVersionIds = category ? compareVersionIds.filter(id => category.versionIds.includes(id)) : []
    navigate({ compareCategory: category?.id ?? '', compareVersionIds: nextVersionIds, compareConfigurationIds: compareConfigurationIds.filter(id => eligibleConfigurations.some(item => item.configuration_id === id && nextVersionIds.includes(item.product_version_id))) })
  }
  function handleCompareVersionIdsChange(compareVersionIds: string[]) {
    setCompareNotice('')
    const eligible = eligibleCompareCategory?.versionIds ?? []
    const nextVersionIds = [...new Set(compareVersionIds.filter(id => eligible.includes(id)))].slice(0, 4)
    navigate({ compareVersionIds: nextVersionIds, compareConfigurationIds: compareConfigurationIds.filter(id => eligibleConfigurations.some(item => item.configuration_id === id && nextVersionIds.includes(item.product_version_id))) })
  }
  function handleCompareConfigurationIdsChange(ids: string[]) {
    setCompareNotice('')
    const selectedByVersion = new Map<string, string>()
    for (const id of ids) {
      const configuration = eligibleConfigurations.find(item => item.configuration_id === id)
      if (configuration) selectedByVersion.set(configuration.product_version_id, id)
    }
    navigate({ compareConfigurationIds: compareVersionIds.flatMap(id => selectedByVersion.get(id) ? [selectedByVersion.get(id)!] : []) })
  }
  function handleSelect(id: string | null) {
    if (id === selectedId) return
    setSelectedId(id)
    navigate({ nodeId: id ?? '', isolateNode: false }, '', graphView ? { from: focusId ?? '' } : null)
  }
  function handleSearch(id: string) {
    setSelectedId(id)
    navigate({ mode: 'atlas', atlasView: 'graph', atlasTopic: '', nodeId: id, isolateNode: false, versionId: '', conditionId: '' })
  }
  function handleNewsSelect(item: NewsItem) {
    const version = intelligence ? versionForGraphEntities(intelligence, item.relevantNodeIds) : undefined
    navigate({ mode: 'news', newsView: archivedNewsIds.has(item.id) ? 'archive' : 'latest', atlasTopic: '', versionId: version?.id ?? '', conditionId: '' })
  }
  function toggleGroup(group: NodeGroup) { setActiveGroups(previous => { const next = new Set(previous); next.has(group) ? next.delete(group) : next.add(group); return next }) }
  function toggleRegulatory(status: RegulatoryStatus) { setActiveRegulatory(previous => { const next = new Set(previous); next.has(status) ? next.delete(status) : next.add(status); return next }) }
  function resetFilters() {
    setActiveGroups(new Set(GROUP_ORDER)); setActiveRegulatory(new Set(ALL_REGULATORY)); setShowDrafts(true); setMaterialQuery('')
    navigate({ conditionId: '', versionId: '', atlasTopic: '' })
  }
  function toggleOptions() { if (window.matchMedia('(max-width: 860px)').matches) setLeftOpen(value => !value); else setFiltersCollapsed(value => !value) }
  function fit() { setFitRequest(value => value + 1) }
  function handleMapHome() { setSelectedId(null); navigate({ nodeId: '', conditionId: '', isolateNode: false }) }
  function handleMapBack() {
    const previous = trail[trail.length - 2]
    // Stepping back over the last step keeps the browser's own Back in line with the path.
    if ((window.history.state as MapStep | null)?.from === (previous ?? '')) { window.history.back(); return }
    if (!previous) { handleMapHome(); return }
    handleSelect(previous === workspace.conditionId ? null : previous)
  }

  // With the map already drawn, only what needs the full records reports the failure.
  const recordsMissing = <><p role="alert">The full records could not be loaded.</p><button className="text-btn" onClick={() => window.location.reload()}>Retry</button></>
  if (error && !graph) return <div className="state-msg error">Couldn’t load the atlas: {error}<button onClick={() => window.location.reload()}>Retry</button></div>
  if (!graph) return <div className="state-msg">Loading VISUALIZE·SH…</div>

  return <div className={`app ${graphView && focusId ? 'atlas-focused' : ''} ${accessibilityMode ? 'accessibility-mode' : ''}`}>
    <Header meta={graph.meta} nodes={nodes} news={graph.news} searchQuery={workspace.searchQuery} onSearch={query => navigate({ searchQuery: query, ...(workspace.mode === 'data' ? { dataView: 'browse' as const } : {}) })} onSelect={handleSearch}
      onAbout={() => setAboutOpen(true)}
      accessibilityMode={accessibilityMode} onToggleAccessibility={() => setAccessibilityMode(value => !value)}
      themePreference={themePreference} onThemePreferenceChange={setThemePreference}
      mode={workspace.mode} onModeChange={handleModeChange}
      onNewsletter={() => setNewsletterOpen(true)} />
    {articleContentPath
      ? <LocalArticlePage contentPath={articleContentPath} darkMode={darkMode} />
      : <>
    <div className={`workspace-context ${graphView ? 'workspace-context-atlas' : ''}`} aria-label="Shared context">
      <label>Condition<select value={workspace.conditionId} onChange={event => navigate({ conditionId: event.target.value, versionId: '', nodeId: '' })}>
        <option value="">All conditions</option>{conditions.map(node => <option value={node.id} key={node.id}>{node.label}</option>)}
      </select></label>
      {!graphView && <>
        {!(workspace.mode === 'data' && workspace.dataView === 'compare') && <label>Product / configuration<select value={versionId ?? ''} onChange={event => navigate({ versionId: event.target.value })}>
          <option value="">All products</option>{scoped?.versions.map(version => <option key={version.id} value={version.id}>{version.name}</option>)}
        </select></label>}
        {workspace.mode !== 'news' && !(workspace.mode === 'data' && workspace.dataView === 'compare') && <label>Regulatory jurisdiction<select value={workspace.jurisdiction} onChange={event => navigate({ jurisdiction: event.target.value })}>
          <option value="">All jurisdictions</option><option value="US">United States</option>
        </select></label>}
        {workspace.mode !== 'news' && <label>Evidence through<input type="date" value={workspace.asOf} onChange={event => navigate({ asOf: event.target.value })} /></label>}
        {workspace.mode === 'news' && <>
          <label>Published from<input type="date" max={workspace.newsTo || undefined} value={workspace.newsFrom} onChange={event => navigate({ newsFrom: event.target.value })} /></label>
          <label>Published through<input type="date" min={workspace.newsFrom || undefined} value={workspace.newsTo} onChange={event => navigate({ newsTo: event.target.value })} /></label>
        </>}
      </>}
      {graphView && workspace.atlasTopic && <div className="workspace-topic-filter" role="status">
        <span>Atlas topic</span><strong>{workspace.atlasTopic}</strong><small>{atlasTopicMatchIds.size} {atlasTopicMatchIds.size === 1 ? 'match' : 'matches'}</small>
        <button type="button" onClick={() => navigate({ atlasTopic: '', nodeId: '' })} aria-label={`Clear ${workspace.atlasTopic} topic filter`}>×</button>
      </div>}
      {(workspace.conditionId || workspace.versionId || workspace.asOf || workspace.newsFrom || workspace.newsTo || workspace.atlasTopic || workspace.compareCategory || workspace.compareVersionIds.length > 0 || workspace.compareConfigurationIds.length > 0 || (workspace.mode !== 'news' && workspace.jurisdiction !== 'US')) && <button className="text-btn" onClick={() => navigate({ conditionId: '', versionId: '', asOf: '', newsFrom: '', newsTo: '', atlasTopic: '', nodeId: '', compareCategory: '', compareVersionIds: [], compareConfigurationIds: [], jurisdiction: workspace.mode === 'news' ? '' : 'US' })}>Clear context</button>}
      {graphView && <div className="workspace-atlas-controls" aria-label="Atlas graph controls">
        <button className="text-btn filters-toggle" onClick={toggleOptions} aria-label={filtersCollapsed ? 'Show filters' : 'Hide filters'} title={filtersCollapsed ? 'Show filters' : 'Hide filters'}>☰ <span>{filtersCollapsed ? 'Show filters' : 'Hide filters'}</span></button>
        <span className="workspace-atlas-label">Layout</span>
        <div className="seg" role="group" aria-label="Atlas layout">{ATLAS_LAYOUTS.map((layout) => <button key={layout} className={`seg-btn ${layoutName === layout ? 'active' : ''}`} aria-pressed={layoutName === layout} onClick={() => setLayoutName(layout)} title={`${LAYOUT_LABELS[layout]} layout`}>{LAYOUT_LABELS[layout]}</button>)}</div>
        <div className="workspace-atlas-icon-actions">
          <button className="icon-btn" onClick={fit} title="Fit to screen" aria-label="Fit to screen">⤢</button>
          <button className="icon-btn" onClick={() => setResetRequest(value => value + 1)} disabled={!movedCount} title="Put moved entries back" aria-label="Put moved entries back">↺</button>
        </div>
      </div>}
      {workspace.mode === 'atlas' && <div className="seg workspace-view-nav" role="group" aria-label="Atlas surface">
        <button className={`seg-btn ${graphView ? 'active' : ''}`} aria-pressed={graphView} onClick={() => navigate({ atlasView: 'graph', versionId: '', nodeId: '' })}>Explore</button>
        <button className={`seg-btn ${!graphView ? 'active' : ''}`} aria-pressed={!graphView} onClick={() => navigate({ atlasView: 'profiles', atlasTopic: '' })}>Profiles</button>
      </div>}
    </div>
    {graphView ? <div className={`body ${selectedNode ? 'with-record' : ''}`}>
      <aside className={`sidebar ${leftOpen ? 'open' : ''} ${filtersCollapsed ? 'collapsed' : ''}`} aria-hidden={filtersCollapsed && !leftOpen}>
        <Filters stableIslands={layoutName === 'islands'} meta={graph.meta} activeGroups={activeGroups} onToggleGroup={toggleGroup} activeRegulatory={activeRegulatory} onToggleRegulatory={toggleRegulatory}
          showDrafts={showDrafts} onToggleDrafts={() => setShowDrafts(value => !value)} materialQuery={materialQuery} onMaterialQueryChange={setMaterialQuery}
          materialMatchCount={materialMatches.size} materialSuggestions={materialSuggestions} materialsReady={recordsLoaded} materialsFailed={Boolean(error)} onReset={resetFilters} />
      </aside>
      {leftOpen && <div className="scrim" onClick={() => setLeftOpen(false)} />}
      <main className="canvas-wrap">
        <AtlasGraphBoundary onOpenProfiles={() => navigate({ atlasView: 'profiles', atlasTopic: '' })}>
          <Suspense fallback={<p className="workspace-loading" role="status">Loading graph…</p>}>
            {model && <AtlasMap model={model} visibleIds={visibleIds} focusId={focusId} trail={trail} layoutName={layoutName} accessibilityMode={accessibilityMode} darkMode={darkMode} fitRequest={fitRequest} resetRequest={resetRequest} onSelect={handleSelect} onBack={handleMapBack} onHome={handleMapHome} onMoved={setMovedCount} onDrawn={() => mapDrawnRef.current()} />}
          </Suspense>
        </AtlasGraphBoundary>
        <div className="canvas-disclaimer">{focusId ? 'Select a connection to continue from it · Esc goes back'
          : layoutName === 'islands' ? 'Select an entry to bring in its connections'
            : 'Each dot is one entry · select one for its connections'}</div>
      </main>
      {selectedNode && <div className={`atlas-detail-stack ${recordOpen ? 'open' : ''}`}>
        <button type="button" className="atlas-record-toggle" aria-expanded={recordOpen} onClick={() => setRecordOpen(value => !value)}>{recordOpen ? 'Back to the map' : `Record and sources: ${selectedNode.label}`}</button>
        {!recordsLoaded || settledNode !== selectedNode ? <aside className="detail"><div className="detail-head"><h2>{selectedNode.label}</h2><button className="close-btn" onClick={() => handleSelect(null)} aria-label="Close">✕</button></div>{error ? recordsMissing : !recordsLoaded && <p role="status">Loading the record and its sources…</p>}</aside> : <DetailPanel intelligence={intelligence} node={selectedNode} nodesById={nodesById} edges={reviewedVisibleEdges} onSelect={handleSelect} onClose={() => handleSelect(null)} newsItems={selectedNodeNews} onNewsSelect={handleNewsSelect} profileLinks={profileLinks} landscapeProfileHref={landscapeProfileHref} onProfileNavigate={openProfileLink} />}
      </div>}
    </div> : <main className="workspace-content" id="workspace-main">
      <Suspense fallback={<p className="workspace-loading" role="status">Loading evidence…</p>}>
        {evidenceError ? <div className="workspace-loading" role="alert"><h2>Evidence is unavailable</h2><p>{evidenceError}</p><button onClick={() => window.location.reload()}>Retry</button><button onClick={() => navigate({ mode: 'atlas', atlasView: 'graph' })}>Open Atlas</button></div>  : error && workspace.mode !== 'data' ? <div className="workspace-loading">{recordsMissing}</div> : !scoped || (!recordsLoaded && workspace.mode !== 'data') ? <p className="workspace-loading" role="status">Loading evidence…</p> : <>
          {workspace.versionId && !selectedVersion && !(workspace.mode === 'data' && workspace.dataView === 'compare') && <p className="workspace-notice" role="status">Product not available in this context. Choose another or clear context.</p>}
          {workspace.mode === 'news' && <NewsWorkspace data={scoped} legacyNews={legacyNews} nodesById={nodesById} versionId={versionId} onOpenAtlas={id => openVersion(id)} onOpenAtlasTopic={openAtlasTopic} onOpenData={id => openVersion(id, 'data')} atlasTopics={atlasTopics} newsFrom={workspace.newsFrom} newsTo={workspace.newsTo} searchQuery={workspace.searchQuery}
            view={workspace.newsView} archiveCount={newsPages.archive.length} viewHref={newsView => `?${workspaceQuery({ ...workspace, newsView, nodeId: '' })}`} onViewChange={openNewsView} />}
          {workspace.mode === 'data' && <>{workspace.dataView === 'compare' && compareNotice && <p className="workspace-notice" role="status">{compareNotice}</p>}<DataWorkspace data={scoped} catalogData={intelligence ?? scoped} therapyNodes={recordsLoaded ? therapyNodes : null} recordsFailed={Boolean(error)} nodesById={nodesById} conditionId={workspace.conditionId} versionId={versionId} onOpenAtlas={id => openVersion(id)} jurisdiction={workspace.jurisdiction} asOf={workspace.asOf} dataView={workspace.dataView} initialQuery={workspace.searchQuery} compareCategory={eligibleCompareCategory?.id ?? ''} compareVersionIds={compareVersionIds} compareConfigurationIds={compareConfigurationIds} onDataViewChange={handleDataViewChange} onCompareCategoryChange={handleCompareCategoryChange} onCompareVersionIdsChange={handleCompareVersionIdsChange} onCompareConfigurationIdsChange={handleCompareConfigurationIdsChange} /></>}
          {workspace.mode === 'atlas' && (versionId
            ? <AtlasEvidence data={scoped} versionId={versionId} onSelectVersion={id => openVersion(id)} onOpenData={id => openVersion(id, 'data')} onOpenTrial={openGraphNode} jurisdiction={workspace.jurisdiction} asOf={workspace.asOf} />
            : <ProfileCatalog data={scoped} therapyNodes={therapyNodes} nodesById={nodesById} onOpenVersion={id => openVersion(id)} onOpenNode={openGraphNode} />)}
        </>}
      </Suspense>
    </main>}
    {graphView && !selectedId && !aboutOpen && !newsletterOpen && <EditorialPrompt news={graph.news} />}
      </>}
    {aboutOpen && <About meta={graph.meta} onClose={() => setAboutOpen(false)} />}
    {newsletterOpen && <NewsletterSignup onClose={() => setNewsletterOpen(false)} />}
  </div>
}
