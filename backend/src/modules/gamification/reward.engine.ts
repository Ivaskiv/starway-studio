import { prisma } from '../../db/client.js'
import { notificationService } from '../../services/notifications/NotificationService.js'
import { NotificationEvent } from '../../services/notifications/NotificationEvent.js'
import { DAILY_LIMITS, POINTS, RHYTHM_MILESTONES, WHEEL_COOLDOWN_DAYS, awardKeys } from './gamification.rules.js'
import { getRhythm, journalToday } from './rhythm.js'
import { grantReward } from './service.js'

export type DailyRewardSession = 'morning' | 'evening' | 'entry'

const DAY_MS = 86_400_000

/** Gamification must never break the user's flow: secondary steps are logged and skipped on failure. */
async function safely(label: string, step: () => Promise<unknown>): Promise<void> {
  try {
    await step()
  } catch (error) {
    console.error(`[gamification] ${label} failed`, error instanceof Error ? error.message : 'unknown_error')
  }
}

async function awardDayCompletedIfBothSessions(userId: string, day: string): Promise<number> {
  const sessions = await prisma.gamificationAward.count({
    where: { userId, awardKey: { in: [awardKeys.session(day, 'morning'), awardKeys.session(day, 'evening')] } },
  })
  if (sessions < 2) return 0
  const { granted } = await grantReward(userId, { xp: POINTS.day }, { awardKey: awardKeys.day(day) })
  return granted ? POINTS.day : 0
}

async function awardRhythmMilestone(userId: string) {
  const rhythm = await getRhythm(userId)
  const milestone = RHYTHM_MILESTONES.find(item => item.days === rhythm.current)
  if (!milestone || !rhythm.runStart) return
  const { granted } = await grantReward(userId, { xp: milestone.points }, { awardKey: awardKeys.rhythm(rhythm.runStart, milestone.days) })
  if (granted) {
    await notificationService.emit(NotificationEvent.STREAK_MILESTONE, userId, { current: milestone.days, points: milestone.points })
  }
}

export const rewardEngine = {
  // `day` is the journal day (YYYY-MM-DD). One reward per user, day and session, whatever the channel
  // (Mini App, Telegram) and however many times it is saved. Saving an entry ('entry') gives nothing.
  // Returns the points credited by this call (0 when already credited or nothing is given).
  async onDailySessionCompleted(userId: string, session: DailyRewardSession, day: string): Promise<number> {
    if (session === 'entry') return 0
    const { granted } = await grantReward(userId, { xp: POINTS[session] }, { awardKey: awardKeys.session(day, session) })
    if (!granted) return 0
    let credited: number = POINTS[session]
    await safely('day completed', async () => {
      credited += await awardDayCompletedIfBothSessions(userId, day)
    })
    await safely('rhythm milestone', () => awardRhythmMilestone(userId))
    return credited
  },
  async onWheelCompleted(userId: string) {
    const since = new Date(Date.now() - WHEEL_COOLDOWN_DAYS * DAY_MS)
    const recent = await prisma.gamificationAward.findFirst({
      where: { userId, awardKey: { startsWith: 'wheel:' }, createdAt: { gte: since } },
      select: { id: true },
    })
    if (recent) return
    await grantReward(userId, { xp: POINTS.wheel }, { awardKey: awardKeys.wheel(journalToday()) })
  },
  async onMentorSessionCompleted(userId: string) {
    await grantReward(userId, { xp: POINTS.mentorChat }, { awardKey: awardKeys.mentorChat(journalToday()) })
  },
}

export const MICRO_TASK_AWARD = {
  points: POINTS.microTask,
  key: awardKeys.microTask,
  limit: (day: string) => ({ prefix: `micro:${day}:`, max: DAILY_LIMITS.microTask }),
} as const
