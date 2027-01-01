import type { Prisma, UserBalanceEntry } from '@starway/db/prisma-client'
import { prisma } from '../../db/client.js'
import { createWheelPDF } from './pdf.js'
import { describeWheel, type PreviousWheel } from './insights.js'
import { sendWheelNotification } from './telegram.js'
import { rewardEngine } from '../gamification/reward.engine.js'
import { getProfile, getStreakSummary, getLevelState } from '../gamification/service.js'
import { registerStreakActivity } from '../streak/service.js'
import { isOpenAIQuotaError, updateUserState } from '../ai-mentor/state.service.js'
import type {
  WheelAnalytics,
  WheelGamificationSnapshot,
  WheelNotificationPayload,
  WheelPDFData,
  WheelScore,
  WheelScoreMap,
  WheelSphereId,
  WheelUserContext,
  WheelInsights,
  WheelCooldownStatus,
} from './types.js'
import { FIXED_SPHERES, SPHERE_LABELS, WHEEL_SPHERES, isWheelSphereId } from './types.js'

export interface WheelWorkflowOptions {
  userId: string
  expertId: string
  balanceConfigId: string
  scores: WheelScore[]
  userContext: WheelUserContext
  bypassCooldown?: boolean
  firstFreeOnly?: boolean
}

export interface WheelWorkflowResult {
  entry: UserBalanceEntry
  insights: WheelInsights
  analytics: WheelAnalytics
  pdf: Buffer
  pdfUrl: string
  gamification?: WheelGamificationSnapshot
  cooldown: WheelCooldownStatus
}

const COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000
const MAX_REGEN_COUNT = 3
const APP_URL = process.env.FRONTEND_URL ?? 'http://localhost:5173'
const processedWheelWorkflowIds = new Set<string>()

const SCORE_ERROR = 'wheel_invalid_spheres_set'
const SCORE_VALUE_ERROR = 'wheel_invalid_score'

export function validateScores(scores: WheelScore[]) {
  if (scores.length !== FIXED_SPHERES.length) {
    throw new Error(SCORE_ERROR)
  }

  const ids = new Set(scores.map(s => s.categoryId))
  for (const id of FIXED_SPHERES) {
    if (!ids.has(id)) throw new Error(SCORE_ERROR)
  }

  if (scores.some(({ score }) => !Number.isFinite(score) || score < 0 || score > 10)) {
    throw new Error(SCORE_VALUE_ERROR)
  }
}

export function scoresToMap(scores: WheelScore[]): WheelScoreMap {
  const scoreMap: WheelScoreMap = {
    finance: 0,
    career: 0,
    relationships: 0,
    energy: 0,
    freedom: 0,
    mind: 0,
    health: 0,
    selfDevelopment: 0,
  }

  return scores.reduce((acc, score) => {
    acc[score.categoryId] = score.score
    return acc
  }, scoreMap)
}

function extractRegenCount(value: unknown): number {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 0
  const raw = Reflect.get(value, '__regenCount')
  const parsed = Number(raw ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

function buildStoredScoreMap(scores: WheelScore[], regenCount: number): Prisma.InputJsonValue {
  return {
    ...scoresToMap(scores),
    __regenCount: Math.max(0, regenCount),
  } satisfies Prisma.JsonObject
}

function createZeroScoreMap(): Record<WheelSphereId, number> {
  return {
    finance: 0,
    career: 0,
    relationships: 0,
    energy: 0,
    freedom: 0,
    mind: 0,
    health: 0,
    selfDevelopment: 0,
  }
}

export function scoresFromMap(value: unknown): WheelScore[] {
  if (!value || typeof value !== 'object') return []
  return WHEEL_SPHERES.map(id => ({
    categoryId: id,
    score: Number(Reflect.get(value, id) ?? 0) || 0,
  }))
}

export function findWeakest(scores: WheelScore[]): WheelScore {
  return scores.reduce((min, current) => (current.score < min.score ? current : min))
}

export function findStrongest(scores: WheelScore[]): WheelScore {
  return scores.reduce((max, current) => (current.score > max.score ? current : max))
}

export function findFocus(scores: WheelScore[], weakest: WheelScore): WheelScore {
  const filtered = scores.filter(s => s.categoryId !== weakest.categoryId && s.score >= 7)
  return filtered.sort((a, b) => b.score - a.score)[0] ?? weakest
}

export async function getWheelCooldown(userId: string): Promise<WheelCooldownStatus> {
  const latest = await prisma.userBalanceEntry.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      createdAt: true,
      scores: true,
    },
  })
  if (!latest) {
    return {
      canFill: true,
      regenCount: 0,
      regenLeft: MAX_REGEN_COUNT,
      nextWheelAt: null,
      lastWheelAt: null,
    }
  }

  const now = new Date()
  const lastDate = new Date(latest.createdAt)
  const nextWheelAt = new Date(lastDate.getTime() + COOLDOWN_MS)
  const canStartNew = now >= nextWheelAt
  const regenCount = extractRegenCount(latest.scores)

  return {
    canFill: canStartNew,
    regenCount: canStartNew ? 0 : regenCount,
    regenLeft: canStartNew ? MAX_REGEN_COUNT : Math.max(0, MAX_REGEN_COUNT - regenCount),
    nextWheelAt: nextWheelAt.toISOString(),
    lastWheelAt: lastDate.toISOString(),
  }
}

export function getLatestWheel(userId: string): Promise<UserBalanceEntry | null> {
  return prisma.userBalanceEntry.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  })
}

/** The wheel filled in before the given one, for comparing the two. */
export async function getPreviousWheel(userId: string, before: Date): Promise<PreviousWheel | null> {
  const entry = await prisma.userBalanceEntry.findFirst({
    where: { userId, createdAt: { lt: before } },
    orderBy: { createdAt: 'desc' },
    select: { scores: true, createdAt: true },
  })
  return entry ? { scores: scoresFromMap(entry.scores), createdAt: entry.createdAt } : null
}

export function getWheelHistory(userId: string, limit = 10) {
  return prisma.userBalanceEntry.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
}

export async function getWheelAnalytics(userId: string): Promise<WheelAnalytics> {
  const entries = await getWheelHistory(userId, 30)
  if (!entries.length) {
    const zeroMap = createZeroScoreMap()
    return {
      totalAssessments: 0,
      averageScores: zeroMap,
      balanceIndex: 0,
      trend: 'stable',
      weakestHistory: [],
    }
  }

  const sum = createZeroScoreMap()
  const weakestHistory: WheelSphereId[] = []
  const focusHistory: WheelSphereId[] = []

  for (const entry of entries) {
    const scores = scoresFromMap(entry.scores)
    scores.forEach(score => {
      sum[score.categoryId] += score.score
    })
    const weakest = findWeakest(scores)
    const focus = findFocus(scores, weakest)
    weakestHistory.push(weakest.categoryId)
    focusHistory.push(focus.categoryId)
  }

  const averageScores = WHEEL_SPHERES.reduce((acc, id) => {
    acc[id] = Number((sum[id] / entries.length).toFixed(1))
    return acc
  }, createZeroScoreMap())

  const balanceIndex = Math.round((Object.values(averageScores).reduce((total, score) => total + score, 0) / (WHEEL_SPHERES.length * 10)) * 100)

  let trend: WheelAnalytics['trend'] = 'stable'
  if (entries.length >= 2) {
    const [latest, previous] = entries
    const avg = (scores: WheelScore[]) => scores.reduce((total, s) => total + s.score, 0) / scores.length
    const diff = avg(scoresFromMap(latest.scores)) - avg(scoresFromMap(previous.scores))
    if (diff > 0.4) trend = 'improving'
    if (diff < -0.4) trend = 'declining'
  }

  const countById = (items: WheelSphereId[]) =>
    items.reduce((acc, id) => {
      acc[id] = (acc[id] ?? 0) + 1
      return acc
    }, createZeroScoreMap())

  const weakestCounts = countById(weakestHistory)
  const focusCounts = countById(focusHistory)
  const pickTop = (counts: Record<WheelSphereId, number>) =>
    Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id)
      .find((id): id is WheelSphereId => isWheelSphereId(id))

  return {
    totalAssessments: entries.length,
    averageScores,
    balanceIndex,
    trend,
    weakestHistory,
    mostCommonWeakest: pickTop(weakestCounts),
    mostCommonFocus: pickTop(focusCounts),
  }
}

async function gatherGamificationSnapshot(userId: string): Promise<WheelGamificationSnapshot | undefined> {
  try {
    const [profile, streakSummary] = await Promise.all([getProfile(userId), getStreakSummary(userId)])
    return {
      bitMind: profile.bitMind,
      mindXP: profile.mindXP,
      neuroGems: profile.neuroGems,
      level: profile.level,
      levelTitle: profile.levelTitle,
      xpToNextLevel: profile.xpToNextLevel,
      currentStreakDays: profile.currentStreakDays,
      streak: streakSummary,
    }
  } catch (error) {
    console.error('Failed to gather gamification snapshot:', error)
    return undefined
  }
}

function buildNotificationPayload(params: {
  insights: WheelInsights
  scores: WheelScore[]
  weakest: WheelScore
  focus: WheelScore
  pdfUrl: string
  gamification?: WheelGamificationSnapshot
}): WheelNotificationPayload {
  return {
    insights: params.insights,
    weakestSphere: params.weakest.categoryId,
    focusSphere: params.focus.categoryId,
    scores: params.scores,
    pdfUrl: params.pdfUrl,
    gamification: params.gamification,
  }
}

const MICROTASK_TEMPLATES: Record<WheelSphereId, string[]> = {
  finance: ['Записати всі витрати сьогодні', 'Перевірити підписки'],
  career: ['Зробити крок у проєкті', 'Написати план наступного тижня'],
  relationships: ['Написати вдячність близькому', 'Запланувати короткий дзвінок'],
  energy: ['Прогулянка 20 хвилин', 'Приділити увагу сну'],
  freedom: ['Виділити час для улюбленого хобі', 'Запланувати день без нагадувань'],
  mind: ['Записати 3 цінності', 'Скласти список підтримки'],
  health: ['Пити воду кожну годину', 'Розтяжка 10 хвилин'],
  selfDevelopment: ['Прочитати короткий матеріал', 'Зареєструватися на майстерню'],
}

export async function addWheelMicroTasks(userId: string, weakest: WheelScore) {
  if (!weakest) return
  const templates = MICROTASK_TEMPLATES[weakest.categoryId] ?? []
  if (!templates.length) return

  const levelState = await getLevelState(userId)
  const bonusCount = Math.floor(Math.max(0, levelState.multiplier - 1) * templates.length)
  const bonusTasks = templates.slice(0, bonusCount).map(title => `${title} · Bonus ${levelState.levelTitle}`)

  const microTasks = [...templates, ...bonusTasks].map(title => ({
    userId,
    title,
    description: `Мікрозавдання для сфери ${SPHERE_LABELS[weakest.categoryId]}`,
    status: 'ACTIVE' as const,
    createdAt: new Date(),
  }))

  await prisma.microTask.createMany({ data: microTasks })
}

export async function executeWheelWorkflow(options: WheelWorkflowOptions): Promise<WheelWorkflowResult> {
  const { userId, expertId, balanceConfigId, scores, userContext, bypassCooldown = false, firstFreeOnly = false } = options
  validateScores(scores)
  
  const weakest = findWeakest(scores)
  const focus = findFocus(scores, weakest)

  const insights = describeWheel(scores, weakest, focus)

  let entry: UserBalanceEntry

  if (firstFreeOnly) {
    const saved = await prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`
      if (!users.length) throw new Error('wheel_user_not_found')
      if (await tx.userBalanceEntry.findFirst({ where: { userId }, select: { id: true } })) throw new Error('wheel_first_free_consumed')
      return tx.userBalanceEntry.create({ data: { userId, expertId, balanceConfigId, scores: buildStoredScoreMap(scores, 0), note: insights.analysis } })
    })
    entry = saved
  } else {
    const analysis = insights.analysis
    const cooldownBeforeSave = await getWheelCooldown(userId)
    if (!bypassCooldown && !cooldownBeforeSave.canFill && cooldownBeforeSave.regenLeft <= 0) {
      console.warn('quota soft-limit', { userId })
    }
    if (!bypassCooldown && !cooldownBeforeSave.canFill) {
      const latest = await prisma.userBalanceEntry.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      })

      if (latest) {
        entry = await prisma.userBalanceEntry.update({
          where: { id: latest.id },
          data: {
            scores: buildStoredScoreMap(scores, cooldownBeforeSave.regenCount + 1),
            note: analysis,
          },
        })
      } else {
        entry = await prisma.userBalanceEntry.create({
          data: {
            userId,
            expertId,
            balanceConfigId,
            scores: buildStoredScoreMap(scores, 0),
            note: analysis,
          },
        })
      }
    } else {
      entry = await prisma.userBalanceEntry.create({
        data: {
          userId,
          expertId,
          balanceConfigId,
          scores: buildStoredScoreMap(scores, 0),
          note: analysis,
        },
      })
    }
  }

  const analytics = await getWheelAnalytics(userId)
  const gamification = await gatherGamificationSnapshot(userId)

  const pdfData: WheelPDFData = {
    userName: userContext.name,
    createdAt: entry.createdAt.toISOString(),
    scores,
    weakestSphere: weakest.categoryId,
    focusSphere: focus.categoryId,
    insights,
    gamification,
  }

  const pdf = await createWheelPDF(pdfData)
  const pdfUrl = `${APP_URL}/api/wheel/${entry.id}/pdf`
  const payload = buildNotificationPayload({
    insights,
    scores,
    weakest,
    focus,
    pdfUrl,
    gamification,
  })

  if (processedWheelWorkflowIds.has(entry.id)) {
    console.warn('[wheel] side effects already processed, skipping', {
      userId,
      entryId: entry.id,
    })
  } else {
    processedWheelWorkflowIds.add(entry.id)

    const sideEffects = await Promise.allSettled([
      addWheelMicroTasks(userId, weakest),
      registerStreakActivity(userId, expertId, 'wheel_activity'),
      rewardEngine.onWheelCompleted(userId),
      updateUserState({
        userId,
        source: 'wheel',
        answers: {
          weakestSphere: weakest.categoryId,
          focusSphere: focus.categoryId,
          scores: JSON.stringify(scores),
          analysis: JSON.stringify(insights.analysis),
        },
      }),
    ])
    for (const sideEffect of sideEffects) {
      if (sideEffect.status === 'rejected') {
        if (isOpenAIQuotaError(sideEffect.reason)) {
          console.warn('[updateUserState] skipped enrichment due to OpenAI quota', {
            userId,
            source: 'wheel',
          })
          continue
        }
        console.error('Wheel side effect error', sideEffect.reason)
      }
    }
  }

  const telegramResult = await sendWheelNotification(userId, entry.id, payload)
  if (!telegramResult.ok) {
    console.error('Telegram notification failed at wheel creation', telegramResult)
  }

  const cooldown = await getWheelCooldown(userId)

  return {
    entry,
    insights,
    analytics,
    pdf,
    pdfUrl,
    gamification,
    cooldown,
  }
}
