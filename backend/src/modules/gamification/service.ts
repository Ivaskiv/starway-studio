import { getRhythm } from './rhythm.js'
import type { Prisma } from '@starway/db/prisma-client'
import { prisma } from '../../db/client.js'
import { LEVELS, getXpToNextLevel, resolveLevel } from './level.system.js'
import { onXpGained } from './triggers.js'
import type {
  RewardPayload,
  GamificationProfileView,
  GamificationSummaryView,
} from './types.js'
import { getUserStreaks } from '../streak/service.js'
import { POINTS } from './gamification.rules.js'

type BattleWinRewardDbClient = Pick<Prisma.TransactionClient, 'gamificationProfile' | 'streak'>
const BATTLE_WIN_REWARD = { mindXP: POINTS.battleWin, neuroGems: 0 } as const
const BATTLE_SHARED_REWARD = { mindXP: POINTS.battleShared, neuroGems: 0 } as const

async function ensureProfile(userId: string) {
  return prisma.gamificationProfile.upsert({
    where: { userId },
    update: {},
    create: { userId },
  })
}

async function getDailyStreak(userId: string) {
  const streaks = await getUserStreaks(userId)
  return streaks.find(streak => streak.ruleKey === 'daily_checkin') ?? null
}

function startOfUtcDay(value: Date) {
  return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate())
}

function diffCalendarUtcDays(left: Date, right: Date) {
  return Math.round((startOfUtcDay(left) - startOfUtcDay(right)) / 86_400_000)
}

async function getDailyEntryStreak(userId: string) {
  const entries = await prisma.dailyEntry.findMany({
    where: { userId },
    orderBy: { date: 'desc' },
    select: {
      date: true,
      status: true,
      lateCompletedAt: true,
      content: true,
    },
    take: 120,
  })

  const finalizedEntries = entries.filter((entry) => {
    const content = entry.content && typeof entry.content === 'object' && !Array.isArray(entry.content)
      ? entry.content as Record<string, unknown>
      : null

    const finalizedAt = typeof content?.finalizedAt === 'string' ? content.finalizedAt : null
    const completedLate = entry.status === 'COMPLETED_LATE'
      || entry.lateCompletedAt !== null
      || content?.completedLate === true

    return (entry.status === 'COMPLETED' || Boolean(finalizedAt)) && !completedLate
  })

  if (!finalizedEntries.length) {
    return {
      current: 0,
      longest: 0,
      lastAt: null as Date | null,
    }
  }

  const uniqueDates = finalizedEntries.reduce<Date[]>((acc, entry) => {
    if (!acc.some(item => startOfUtcDay(item) === startOfUtcDay(entry.date))) {
      acc.push(entry.date)
    }
    return acc
  }, [])

  let current = 1
  for (let index = 1; index < uniqueDates.length; index += 1) {
    if (diffCalendarUtcDays(uniqueDates[index - 1], uniqueDates[index]) === 1) {
      current += 1
      continue
    }
    break
  }

  let longest = 1
  let running = 1
  for (let index = 1; index < uniqueDates.length; index += 1) {
    if (diffCalendarUtcDays(uniqueDates[index - 1], uniqueDates[index]) === 1) {
      running += 1
      longest = Math.max(longest, running)
    } else {
      running = 1
    }
  }

  return {
    current,
    longest,
    lastAt: uniqueDates[0] ?? null,
  }
}

function isToday(date: Date) {
  const now = new Date()
  return date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate()
}

async function applyBattleProfileReward(
  client: BattleWinRewardDbClient,
  input: {
    userId: string
    mindXP: number
    neuroGems: number
  },
): Promise<void> {
  const profile = await client.gamificationProfile.upsert({
    where: { userId: input.userId },
    create: {
      userId: input.userId,
      mindXP: input.mindXP,
      neuroGems: input.neuroGems,
    },
    update: {
      mindXP: { increment: input.mindXP },
      neuroGems: { increment: input.neuroGems },
    },
  })

  const level = resolveLevel(profile.mindXP)

  if (profile.level !== level.level) {
    await client.gamificationProfile.update({
      where: { userId: input.userId },
      data: { level: level.level },
    })
  }
}

export async function applyBattleSharedReward(
  client: BattleWinRewardDbClient,
  input: {
    userId: string
    at: Date
  },
): Promise<void> {
  await applyBattleProfileReward(client, {
    userId: input.userId,
    mindXP: BATTLE_SHARED_REWARD.mindXP,
    neuroGems: BATTLE_SHARED_REWARD.neuroGems,
  })
}

export async function applyBattleWinReward(
  client: BattleWinRewardDbClient,
  input: {
    userId: string
    expertId: string
    at: Date
  },
): Promise<void> {
  await applyBattleProfileReward(client, {
    userId: input.userId,
    mindXP: BATTLE_WIN_REWARD.mindXP,
    neuroGems: BATTLE_WIN_REWARD.neuroGems,
  })

  const streak = await client.streak.findUnique({
    where: {
      userId_ruleKey: {
        userId: input.userId,
        ruleKey: 'battle_win',
      },
    },
  })

  if (!streak) {
    await client.streak.create({
      data: {
        userId: input.userId,
        expertId: input.expertId,
        ruleKey: 'battle_win',
        ruleVer: 1,
        startAt: input.at,
        lastAt: input.at,
        current: 1,
        longest: 1,
        totalDays: 1,
      },
    })
    return
  }

  const gap = Math.floor((input.at.getTime() - streak.lastAt.getTime()) / 86_400_000)
  if (gap === 0) return

  if (gap <= 30) {
    const current = streak.current + gap
    await client.streak.update({
      where: { id: streak.id },
      data: {
        lastAt: input.at,
        current,
        longest: Math.max(streak.longest, current),
        totalDays: streak.totalDays + gap,
      },
    })
    return
  }

  await client.streak.update({
    where: { id: streak.id },
    data: { endAt: input.at },
  })
  await client.streak.create({
    data: {
      userId: input.userId,
      expertId: input.expertId,
      ruleKey: 'battle_win',
      ruleVer: 1,
      startAt: input.at,
      lastAt: input.at,
      current: 1,
      longest: streak.longest,
      totalDays: streak.totalDays + 1,
    },
  })
}

export async function getProfile(userId: string): Promise<GamificationProfileView> {
  await ensureProfile(userId)
  const profile = await prisma.gamificationProfile.findUnique({ where: { userId } })
  if (!profile) throw new Error('profile_not_found')
  const level = resolveLevel(profile.mindXP)
  const xpToNextLevel = getXpToNextLevel(profile.mindXP)
  const streak = await getDailyStreak(userId)
  return {
    ...profile,
    xpToNextLevel,
    levelTitle: level.title,
    unlocks: level.unlocks,
    currentStreakDays: streak?.current ?? undefined,
  }
}

export interface AwardOptions {
  /** Journal key: a repeated key grants nothing. */
  awardKey?: string
  /** At most `max` awards whose key starts with `prefix` (the per-day limit of an event). */
  limit?: { prefix: string; max: number }
}

export async function applyRewardInTransaction(
  client: Pick<Prisma.TransactionClient, 'gamificationProfile'> & Partial<Pick<Prisma.TransactionClient, 'gamificationAward'>>,
  userId: string,
  reward: RewardPayload,
  options: AwardOptions = {},
) {
  if (options.awardKey) {
    if (!client.gamificationAward) throw new Error('award_journal_unavailable')
    if (options.limit) {
      const used = await client.gamificationAward.count({ where: { userId, awardKey: { startsWith: options.limit.prefix } } })
      if (used >= options.limit.max) return null
    }
    // ON CONFLICT DO NOTHING: a repeated key grants nothing and does not abort the transaction.
    const claimed = await client.gamificationAward.createMany({
      data: [{
        userId,
        awardKey: options.awardKey,
        xp: reward.xp ?? 0,
        bitMind: reward.bitMind ?? 0,
        neuroGems: reward.neuroGems ?? 0,
      }],
      skipDuplicates: true,
    })
    if (claimed.count === 0) return null
  }
  await client.gamificationProfile.upsert({ where: { userId }, update: {}, create: { userId } })
  const updateData: Prisma.GamificationProfileUpdateInput = {}
  if (reward.bitMind) updateData.bitMind = { increment: reward.bitMind }
  if (reward.xp) updateData.mindXP = { increment: reward.xp }
  if (reward.neuroGems) updateData.neuroGems = { increment: reward.neuroGems }

  const updated = await client.gamificationProfile.update({ where: { userId }, data: updateData })
  const previousXp = updated.mindXP - (reward.xp || 0)
  const previousLevel = updated.level
  const level = resolveLevel(updated.mindXP)
  if (updated.level !== level.level) {
    await client.gamificationProfile.update({ where: { userId }, data: { level: level.level } })
    updated.level = level.level
  }
  return { updated, level, event: { userId, previousLevel, nextLevel: updated.level, previousXp, nextXp: updated.mindXP } }
}

/** Applies a reward once per award key and reports whether anything was granted. */
export async function grantReward(
  userId: string,
  reward: RewardPayload,
  options: AwardOptions = {},
): Promise<{ granted: boolean; profile: GamificationProfileView }> {
  const applied = await prisma.$transaction(tx => applyRewardInTransaction(tx, userId, reward, options))
  if (!applied) return { granted: false, profile: await getProfile(userId) }
  const { updated, level, event } = applied
  await onXpGained(event)
  const streak = await getDailyStreak(userId)
  return {
    granted: true,
    profile: {
      ...updated,
      xpToNextLevel: getXpToNextLevel(updated.mindXP),
      levelTitle: level.title,
      unlocks: level.unlocks,
      currentStreakDays: streak?.current ?? undefined,
    },
  }
}

export async function applyReward(
  userId: string,
  reward: RewardPayload,
  options: AwardOptions = {},
): Promise<GamificationProfileView> {
  return (await grantReward(userId, reward, options)).profile
}

export async function getStreakSummary(userId: string) {
  const [streak, entryStreak] = await Promise.all([
    getDailyStreak(userId),
    getDailyEntryStreak(userId),
  ])
  const metric = await prisma.cycleStreakMetric.findUnique({
    where: { userId },
    select: {
      daysStable: true,
      drainsCount: true,
    },
  })
  const resolvedCurrent = Math.max(streak?.current ?? 0, entryStreak.current)
  const resolvedLongest = Math.max(streak?.longest ?? 0, entryStreak.longest)
  return {
    currentStreak: resolvedCurrent,
    longestStreak: resolvedLongest,
    totalDays: streak?.totalDays ?? 0,
    stabilityDays: metric?.daysStable ?? 0,
    drainDays: metric?.drainsCount ?? 0,
  }
}

export async function getSummary(userId: string): Promise<GamificationSummaryView> {
  await ensureProfile(userId)
  const [profile, rhythm] = await Promise.all([
    prisma.gamificationProfile.findUnique({ where: { userId } }),
    getRhythm(userId),
  ])

  if (!profile) {
    throw new Error('profile_not_found')
  }

  const level = resolveLevel(profile.mindXP)
  const nextLevel = LEVELS.find(item => item.level === level.level + 1) ?? null
  const currentLevelXp = Math.max(0, profile.mindXP - level.xpThreshold)
  const nextLevelXp = nextLevel ? Math.max(0, nextLevel.xpThreshold - level.xpThreshold) : 0

  return {
    // One rhythm calculation for the app and for messages.
    streak: {
      current: rhythm.current,
      longest: rhythm.record,
      lastActivityAt: null,
    },
    xp: {
      total: profile.mindXP,
      level: level.level,
      currentLevelXp,
      nextLevelXp,
    },
    rewards: {
      bitMind: profile.bitMind,
      neuroGems: profile.neuroGems,
    },
    flags: {
      streakAtRisk: false,
      levelUpAvailable: false,
    },
  }
}

export async function getLevelState(userId: string) {
  const profile = await getProfile(userId)
  const level = resolveLevel(profile.mindXP)
  return {
    level: level.level,
    multiplier: Math.max(1, 1 + level.level * 0.03),
    unlocks: level.unlocks,
    levelTitle: level.title,
  }
}

