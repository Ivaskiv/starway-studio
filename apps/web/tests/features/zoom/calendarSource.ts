import { readFileSync } from 'node:fs'

const CALENDAR_FILES = [
  'Calendar.tsx',
  'CoachCalendarViews.tsx',
  'UserDayEvents.tsx',
  'UserSessionRow.tsx',
  'UserWeekControls.tsx',
  'UserWeekView.tsx',
  'calendarDates.ts',
  'userSessionPresentation.ts',
] as const

/** Source text of the whole calendar module, split over several files. Source-level assertions read it from this one place. */
export function readCalendarSource(): string {
  return CALENDAR_FILES
    .map(file => readFileSync(new URL(`../../../src/features/zoom/components/calendar/${file}`, import.meta.url), 'utf8'))
    .join('\n')
}
