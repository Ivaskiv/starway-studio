import { prisma } from '../../db/client.js'
import { FULL_DAY_POINTS, LEVEL_RULES, RHYTHM_MILESTONES } from './gamification.rules.js'
import { getProfile } from './service.js'
import { getRhythm, type RhythmState } from './rhythm.js'

export type PathHistoryKind = 'morning' | 'evening' | 'day' | 'action' | 'microTask' | 'wheel' | 'mentorChat' | 'rhythm' | 'battle' | 'practice' | 'individual' | 'conclusion' | 'correction' | 'other'

export interface PathHistoryItem {
  kind: PathHistoryKind
  points: number
  /** ISO date-time of the award. */
  at: string
  /** Rhythm milestone days, when kind is rhythm. */
  days?: number
}

export type PathBadgeKey = 'morning' | 'evening' | 'fullDay' | 'wheel' | 'coach'

export interface PathView {
  levels: Array<{ level: number; title: string; stage: string; meaning: string; startsAt: number; reached: boolean }>
  /** Real conditions only: each badge is derived from the award journal. */
  badges: Record<PathBadgeKey, boolean>
  points: number
  level: { level: number; title: string; stage: string; meaning: string; startsAt: number }
  next: { title: string; stage: string; pointsLeft: number; approxFullDays: number; startsAt: number } | null
  rhythm: Pick<RhythmState, 'current' | 'record' | 'activeToday' | 'week'>
  milestones: Array<{ days: number; points: number; text: string; reached: boolean }>
  history: PathHistoryItem[]
  stages: Array<{ stage: string; reached: boolean; current: boolean }>
}

const HISTORY_LIMIT = 30

export function classifyAwardKey(awardKey: string): { kind: PathHistoryKind; days?: number } {
  if (/^daily:\d{4}-\d{2}-\d{2}:morning$/.test(awardKey)) return { kind: 'morning' }
  if (/^daily:\d{4}-\d{2}-\d{2}:evening$/.test(awardKey)) return { kind: 'evening' }
  if (/^daily:\d{4}-\d{2}-\d{2}:day$/.test(awardKey)) return { kind: 'day' }
  if (awardKey.startsWith('action:')) return { kind: 'action' }
  if (awardKey.startsWith('micro:')) return { kind: 'microTask' }
  if (awardKey.startsWith('wheel:')) return { kind: 'wheel' }
  if (awardKey.startsWith('mentor:')) return { kind: 'mentorChat' }
  if (awardKey.startsWith('battle')) return { kind: 'battle' }
  if (awardKey.startsWith('practice-revoke:') || awardKey.startsWith('individual-revoke:')) return { kind: 'correction' }
  if (awardKey.startsWith('practice:')) return { kind: 'practice' }
  if (awardKey.startsWith('individual:')) return { kind: 'individual' }
  if (awardKey.startsWith('conclusion:')) return { kind: 'conclusion' }
  const rhythm = /^rhythm:[^:]+:(\d+)$/.exec(awardKey)
  if (rhythm) return { kind: 'rhythm', days: Number(rhythm[1]) }
  return { kind: 'other' }
}

/** A corrected individual session loses its badge; the reversing row itself is not shown. */
export function buildHistory(awards: Array<{ awardKey: string; xp: number; createdAt: Date }>): PathHistoryItem[] {
  const revoked = new Set(awards.filter(item => item.awardKey.startsWith('individual-revoke:')).map(item => item.awardKey.slice('individual-revoke:'.length)))
  return awards
    .filter(item => !item.awardKey.startsWith('individual-revoke:'))
    .filter(item => !(item.awardKey.startsWith('individual:') && revoked.has(item.awardKey.slice('individual:'.length))))
    .map(item => ({ ...classifyAwardKey(item.awardKey), points: item.xp, at: item.createdAt.toISOString() }))
}

export async function getPathView(userId: string): Promise<PathView> {
  const [profile, rhythm, awards, kinds] = await Promise.all([
    getProfile(userId),
    getRhythm(userId),
    prisma.gamificationAward.findMany({
      where: { userId, OR: [{ xp: { not: 0 } }, { awardKey: { startsWith: 'individual:' } }, { awardKey: { startsWith: 'individual-revoke:' } }, { awardKey: { startsWith: 'conclusion:' } }] },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
      select: { awardKey: true, xp: true, createdAt: true },
    }),
    prisma.gamificationAward.findMany({
      where: { userId, OR: [{ awardKey: { startsWith: 'daily:' } }, { awardKey: { startsWith: 'wheel:' } }, { awardKey: { startsWith: 'mentor:' } }] },
      select: { awardKey: true },
      take: 2000,
    }),
  ])
  const seen = new Set(kinds.map(item => classifyAwardKey(item.awardKey).kind))
  const points = profile.mindXP
  const current = [...LEVEL_RULES].reverse().find(rule => points >= rule.xpThreshold) ?? LEVEL_RULES[0]
  const upcoming = LEVEL_RULES.find(rule => rule.level === current.level + 1) ?? null
  const pointsLeft = upcoming ? Math.max(0, upcoming.xpThreshold - points) : 0

  return {
    levels: LEVEL_RULES.map(rule => ({
      level: rule.level,
      title: rule.title,
      stage: rule.stage,
      meaning: rule.meaning,
      startsAt: rule.xpThreshold,
      reached: points >= rule.xpThreshold,
    })),
    badges: {
      morning: seen.has('morning'),
      evening: seen.has('evening'),
      fullDay: seen.has('day'),
      wheel: seen.has('wheel'),
      coach: seen.has('mentorChat'),
    },
    points,
    level: { level: current.level, title: current.title, stage: current.stage, meaning: current.meaning, startsAt: current.xpThreshold },
    next: upcoming
      ? { title: upcoming.title, stage: upcoming.stage, pointsLeft, approxFullDays: Math.max(1, Math.ceil(pointsLeft / FULL_DAY_POINTS)), startsAt: upcoming.xpThreshold }
      : null,
    rhythm: { current: rhythm.current, record: rhythm.record, activeToday: rhythm.activeToday, week: rhythm.week },
    milestones: RHYTHM_MILESTONES.map(item => ({ ...item, reached: rhythm.record >= item.days })),
    history: buildHistory(awards),
    stages: [...new Set(LEVEL_RULES.map(rule => rule.stage))].map(stage => {
      const levels = LEVEL_RULES.filter(rule => rule.stage === stage)
      return { stage, reached: points >= levels[0].xpThreshold, current: stage === current.stage }
    }),
  }
}
