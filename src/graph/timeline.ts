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
