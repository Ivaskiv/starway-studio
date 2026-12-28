import { prisma } from '../../db/client.js'
import { getJournalDayAnchor } from '../daily-cycle/helpers.js'

/**
 * Rhythm (the approved replacement of the "streak"):
 * - a day counts when at least one session (morning or evening) is completed;
 * - one skipped day per seven does not break it; two skipped days in a row do;
 * - after a break it starts again, the record is kept;
 * - one calculation for the app and for the messages.
 */

export interface RhythmState {
  /** Active days in the current run, 0 when the rhythm has stopped. */
  current: number
  record: number
  /** First day of the current run (YYYY-MM-DD), null when there is no run. */
  runStart: string | null
  activeToday: boolean
  /** Last seven days ending today, oldest first. */
  week: Array<{ day: string; active: boolean }>
}

const DAY_MS = 86_400_000
const SKIP_WINDOW_DAYS = 7

const toIndex = (day: string): number => Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS)
const fromIndex = (index: number): string => new Date(index * DAY_MS).toISOString().slice(0, 10)

interface Run {
  startIndex: number
  lastIndex: number
  count: number
  lastSkipIndex: number | null
}

export function computeRhythm(activeDays: readonly string[], today: string): RhythmState {
  const todayIndex = toIndex(today)
  const indexes = [...new Set(activeDays.map(toIndex))].filter(Number.isFinite).sort((a, b) => a - b)

  const runs: Run[] = []
  let run: Run | null = null
  for (const index of indexes) {
    if (!run) {
      run = { startIndex: index, lastIndex: index, count: 1, lastSkipIndex: null }
      runs.push(run)
      continue
    }
    const gap = index - run.lastIndex
    const skippedDay = run.lastIndex + 1
    const skipAllowed = run.lastSkipIndex === null || skippedDay - run.lastSkipIndex >= SKIP_WINDOW_DAYS
    if (gap === 1 || (gap === 2 && skipAllowed)) {
      if (gap === 2) run.lastSkipIndex = skippedDay
      run.count += 1
      run.lastIndex = index
      continue
    }
    run = { startIndex: index, lastIndex: index, count: 1, lastSkipIndex: null }
    runs.push(run)
  }

  const last = runs[runs.length - 1] ?? null
  // Still alive while at most one day since the last session is missed; today is not missed yet.
  const alive = last !== null && todayIndex - last.lastIndex <= 2
  const activeSet = new Set(indexes)

  return {
    current: alive && last ? last.count : 0,
    record: runs.reduce((max, item) => Math.max(max, item.count), 0),
    runStart: alive && last ? fromIndex(last.startIndex) : null,
    activeToday: activeSet.has(todayIndex),
    week: Array.from({ length: 7 }, (_, offset) => {
      const index = todayIndex - (6 - offset)
      return { day: fromIndex(index), active: activeSet.has(index) }
    }),
  }
}

const SESSION_AWARD_KEY = /^daily:(\d{4}-\d{2}-\d{2}):(morning|evening)$/

export const journalToday = (now: Date = new Date()): string => getJournalDayAnchor(now).toISOString().slice(0, 10)

/** Days with a completed session: the award journal plus finalized diary entries (history before the journal). */
export async function loadActiveDays(userId: string): Promise<string[]> {
  const [awards, entries] = await Promise.all([
    prisma.gamificationAward.findMany({
      where: { userId, awardKey: { startsWith: 'daily:' } },
      select: { awardKey: true },
    }),
    prisma.dailyEntry.findMany({
      where: { userId, status: { in: ['COMPLETED', 'COMPLETED_LATE'] } },
      select: { date: true },
      orderBy: { date: 'desc' },
      take: 400,
    }),
  ])
  const days = new Set<string>()
  for (const { awardKey } of awards) {
    const match = SESSION_AWARD_KEY.exec(awardKey)
    if (match) days.add(match[1])
  }
  for (const { date } of entries) days.add(date.toISOString().slice(0, 10))
  return [...days]
}

export async function getRhythm(userId: string, now: Date = new Date()): Promise<RhythmState> {
  return computeRhythm(await loadActiveDays(userId), journalToday(now))
}
