import type { Core, ElementDefinition } from 'cytoscape'
import type { TimelineEntry } from '../types/entities'

export const TIMELINE_BASIS_LABELS: Record<TimelineEntry['dateBasis'], string> = {
  'fda-approval': 'FDA approval',
  'ce-mark': 'CE mark',
  'availability-announcement': 'Availability announcement',
  'trial-start': 'Trial start',
}

export function formatTimelineDate(timeline?: TimelineEntry): string | undefined {
  if (!timeline) return undefined
  if (timeline.precision === 'year') return timeline.date.slice(0, 4)
  if (timeline.precision === 'month') return timeline.date.slice(0, 7)
  return timeline.date
}

export function dateToUtcMs(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  return Date.UTC(year, (month || 1) - 1, day || 1)
}

export function timelineYear(date: string): number {
  return Number(date.slice(0, 4))
}

/** Above this many entries a fitted overview is unreadable: use dated columns and open zoomed in. */
export const TIMELINE_CROWDED_COUNT = 220
/** Zoom at which the smallest timeline label is about 12 px on screen. */
export const TIMELINE_READING_ZOOM = 0.36
const COLUMN_GAP = 46
const ROW_GAP = 26
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export interface TimelineTick { label: string; x: number }

export interface TimelineColumnItem {
  id: string
  ms: number
  lane: number
  label: string
  width: number
  /** Extent of the measured box above and below the node position. */
  above: number
  below: number
}

/**
 * Pack a crowded timeline into date-ordered columns no taller than `height`.
 * Each year starts a new column, so busy years widen instead of growing tall.
 */
export function timelineColumns(items: TimelineColumnItem[], height: number) {
  const sorted = [...items].sort((a, b) => a.ms - b.ms || a.lane - b.lane || a.label.localeCompare(b.label) || (a.id < b.id ? -1 : 1))
  const columns: { year: number; ms: number; used: number; items: TimelineColumnItem[] }[] = []
  for (const item of sorted) {
    const year = new Date(item.ms).getUTCFullYear()
    const size = item.above + item.below + ROW_GAP
    let column = columns[columns.length - 1]
    if (!column || column.year !== year || column.used + size > height) {
      column = { year, ms: item.ms, used: 0, items: [] }
      columns.push(column)
    }
    column.items.push(item)
    column.used += size
  }

  const positions = new Map<string, { x: number; y: number }>()
  const ticks: TimelineTick[] = []
  let left = 0
  let lastTickX = Number.NEGATIVE_INFINITY
  columns.forEach((column, index) => {
    const width = Math.max(...column.items.map(item => item.width))
    const startsYear = columns[index - 1]?.year !== column.year
    const month = `${MONTHS[new Date(column.ms).getUTCMonth()]} ${column.year}`
    // A busy year is wider than the screen, so it also gets month labels.
    if (startsYear || (left - lastTickX > 600 && ticks[ticks.length - 1]?.label !== month)) {
      ticks.push({ label: startsYear ? String(column.year) : month, x: left })
      lastTickX = left
    }
    let y = 0
    for (const item of column.items.sort((a, b) => a.lane - b.lane || a.ms - b.ms)) {
      positions.set(item.id, { x: left + width / 2, y: y + item.above })
      y += item.above + item.below + ROW_GAP
    }
    left += width + COLUMN_GAP
  })
  return { positions, ticks, width: Math.max(0, left - COLUMN_GAP) }
}

export const TIMELINE_AXIS_Y = 1240
const AXIS_START_ID = '__timeline_axis_start'
const AXIS_END_ID = '__timeline_axis_end'
const AXIS_EDGE_ID = '__timeline_axis_line'

function tickId(index: number): string {
  return `__timeline_axis_tick_${index}`
}

export interface TimelineFootprint {
  dateMs: number
  width: number
}

export function timelineX(dateMs: number, min: number, span: number, width: number): number {
  return ((dateMs - min) / span) * width
}

export function getTimelineWidth(
  visibleNodeCount: number,
  minYear: number,
  maxYear: number,
  footprints: TimelineFootprint[] = [],
): number {
  const baseWidth = Math.max(
    2200,
    visibleNodeCount * 30,
    (maxYear - minYear + 1) * 115,
  )
  const measuredWidth = footprints.reduce((sum, item) => sum + item.width, 0)
  // Stretch for the amount of content and label width, with a framing-friendly
  // cap. Exact final rectangle cleanup handles dates that are unusually close.
  return Math.min(
    10_000,
    Math.max(baseWidth * 1.5, visibleNodeCount * 70, (maxYear - minYear + 1) * 160, measuredWidth * 0.45),
  )
}

export function removeTimelineAxis(cy: Core): void {
  cy.elements('[?isTimelineAxis]').remove()
}

export function updateTimelineAxis(cy: Core): void {
  const timelineNodes = cy.nodes().filter((n) => {
    return (
      n.style('display') !== 'none' &&
      !n.data('isTimelineAxis') &&
      (Boolean(n.data('timelineDate')) || n.data('group') === 'condition')
    )
  })
  const nodes = timelineNodes.filter((n) => Boolean(n.data('timelineDate')))

  removeTimelineAxis(cy)
  if (nodes.length === 0) return

  const dates = nodes.map((n) => dateToUtcMs(n.data('timelineDate')))
  const layoutState = cy.scratch('_timelineLayoutState')
  const min = layoutState?.min ?? Math.min(...dates)
  const span = layoutState?.span ?? Math.max(1, Math.max(...dates) - min)
  const max = min + span
  const minYear = new Date(min).getUTCFullYear()
  const maxYear = new Date(max).getUTCFullYear()
  const midYear = Math.round((minYear + maxYear) / 2)
  const maxEntityY = timelineNodes.reduce((maxY, node) => Math.max(maxY, node.boundingBox({
    includeLabels: true,
    includeNodes: true,
    includeEdges: false,
    includeOverlays: false,
  }).y2), Number.NEGATIVE_INFINITY)
  const axisY = Number.isFinite(maxEntityY) ? maxEntityY + 110 : TIMELINE_AXIS_Y
  const footprints = nodes.map((n) => ({
    dateMs: dateToUtcMs(n.data('timelineDate')),
    width: n.boundingBox({ includeLabels: true, includeNodes: true, includeEdges: false, includeOverlays: false }).w,
  }))
  const width = layoutState?.width ?? getTimelineWidth(timelineNodes.length, minYear, maxYear, footprints)

  const columnTicks: TimelineTick[] | undefined = layoutState?.ticks
  const ticks = columnTicks ?? (minYear < midYear && midYear < maxYear
    ? [{ label: String(midYear), x: timelineX(Date.UTC(midYear, 0, 1), min, span, width) }]
    : [])
  const elements: ElementDefinition[] = [
    {
      group: 'nodes',
      data: {
        id: AXIS_START_ID,
        isTimelineAxis: true,
        label: columnTicks ? '' : String(minYear),
      },
      position: { x: 0, y: axisY },
      selectable: false,
      grabbable: false,
    },
    {
      group: 'nodes',
      data: {
        id: AXIS_END_ID,
        isTimelineAxis: true,
        label: columnTicks || maxYear === minYear ? '' : String(maxYear),
      },
      position: { x: width, y: axisY },
      selectable: false,
      grabbable: false,
    },
    {
      group: 'edges',
      data: {
        id: AXIS_EDGE_ID,
        source: AXIS_START_ID,
        target: AXIS_END_ID,
        isTimelineAxis: true,
      },
      selectable: false,
      grabbable: false,
    },
  ]

  ticks.forEach(({ label, x }, index) => {
    elements.push({
      group: 'nodes',
      data: { id: tickId(index), isTimelineAxis: true, label },
      position: { x, y: axisY },
      selectable: false,
      grabbable: false,
    })
  })

  const added = cy.add(elements)
  added.nodes().lock().ungrabify()
}
