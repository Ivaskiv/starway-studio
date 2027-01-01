import type { UserBalanceEntry } from '@starway/db/prisma-client'
import { prisma } from '../../db/client.js'
import type { Response } from 'express'
import { trackEvent } from '../events/service.js'
import { resolveUserState } from '../telegram-mentor/handlers/start.js'
import { createWheelPDF } from './pdf.js'
import {
  executeWheelWorkflow,
  getLatestWheel,
  getWheelAnalytics,
  getWheelCooldown,
  getWheelHistory,
} from './service.js'
import { getWheelFocus, saveWheelFocus } from './focus.js'
import { getWheelBefore, isSamePass, listCompletedWheels, readSavedScores } from './history.js'
import { describeWheel } from './insights.js'
import { sendWheelNotification } from './telegram.js'
import { bot } from '../../lib/telegram.js'
import { verifyTelegramInitData } from '../auth/telegram.js'
import { requireTelegramBotConfig } from '../telegram-mentor/runtime/botConfig.js'
import type { WheelPDFData, WheelScore } from './types.js'
import { AuthenticatedRequest } from '../../types/globalTypes.js'
import { WHEEL_CONFIG, isWheelSphereId } from './types.js'

const SYSTEM_EXPERT_EMAIL = process.env.SYSTEM_EXPERT_EMAIL ?? 'system@starway.ai'

async function findFallbackExpertId(): Promise<string | null> {
  let expert = await prisma.expert.findFirst({
    where: { deletedAt: null, isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  })
  if (expert?.id) return expert.id

  expert = await prisma.expert.findFirst({
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  })
  if (expert?.id) return expert.id

  const existingSystem = await prisma.expert.findUnique({ where: { email: SYSTEM_EXPERT_EMAIL } })
  if (existingSystem) return existingSystem.id

  const created = await prisma.expert.create({
    data: {
      email: SYSTEM_EXPERT_EMAIL,
      displayName: 'Starway System',
    },
  })
  return created.id
}

async function ensureBalanceConfig(expertId: string) {
  const existing = await prisma.balanceWheelConfig.findFirst({
    where: { expertId, deletedAt: null },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  })
  if (existing) return existing

  const spheres = WHEEL_CONFIG.map(s => ({ key: s.id, label: s.label }))
  return prisma.balanceWheelConfig.create({
    data: {
      expertId,
      name: 'Default 8 Sphere Wheel',
      isDefault: true,
      version: 1,
      spheres,
    },
  })
}

async function resolveWheelContext(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { expertId: true } })

  let expertId = user?.expertId ?? null
  if (!expertId) expertId = await findFallbackExpertId()

  if (!expertId) throw new Error('balance_config_not_found')

  const config = await ensureBalanceConfig(expertId)
  if (!config?.id) throw new Error('balance_config_not_found')

  return { expertId, balanceConfigId: config.id }
}

const SCORE_ERROR_DETAILS = {
  wheel_invalid_spheres_count: 'Потрібно 8 сфер з оцінками',
  wheel_invalid_spheres_set: 'Склад сфер не співпадає з вимогами',
  wheel_invalid_sphere_missing: 'Відсутній score або comment для сфери',
} as const

const summarizeScores = (scores: unknown) => {
  if (!Array.isArray(scores)) return { count: 0 }
  return {
    count: scores.length,
    categories: scores.map((item: any) => String(item?.categoryId ?? '')),
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function createWheelAssessment(req: AuthenticatedRequest, res: Response) {
  const userId = req.user?.id
  const { scores, submissionId } = (req.body as { scores?: WheelScore[]; submissionId?: unknown }) ?? {}
  const payloadSummary = summarizeScores(scores)

  if (!userId) {
    return res.status(401).json({ error: 'unauthorized' })
  }

  if (!Array.isArray(scores) || scores.length !== 8) {
    console.error('❌ createWheelAssessment invalid payload', payloadSummary)
    return res.status(400).json({
      error: 'wheel_invalid_spheres_count',
      detail: SCORE_ERROR_DETAILS.wheel_invalid_spheres_count
    })
  }

  if (submissionId !== undefined && (typeof submissionId !== 'string' || !UUID.test(submissionId))) {
    return res.status(400).json({ error: 'wheel_invalid_submission_id' })
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      firstName: true,
      email: true,
      role: true,
      expertId: true
    }
  })

  if (!user) {
    return res.status(404).json({ error: 'user_not_found' })
  }

  const userContext = {
    name: user.firstName ?? user.email ?? 'Користувач',
    email: user.email ?? null,
    phone: null,
    age: null,
  }

  try {
    const { expertId, balanceConfigId } = await resolveWheelContext(userId)

    // ─────────────────────────────────────────
    // ADMIN / EXPERT BYPASS
    // ─────────────────────────────────────────

    const isSuperAdmin = user.role === 'SUPERADMIN'
    const isExpertOwner = user.expertId === expertId

    const bypassCooldown = isSuperAdmin || isExpertOwner

    if (!bypassCooldown) {
      const cooldown = await getWheelCooldown(userId)

      if (!cooldown.canFill && cooldown.regenLeft <= 0) {
        console.warn('quota soft-limit', { userId })
      }
    }

    // ─────────────────────────────────────────
    // EXECUTE WORKFLOW
    // ─────────────────────────────────────────

    const result = await executeWheelWorkflow({
      userId,
      expertId,
      balanceConfigId,
      scores,
      userContext,
      bypassCooldown,
      submissionId,
      firstFreeOnly: req.accessControl?.hasSubscription === false,
    })

    if (!result.duplicate) {
      const state = await resolveUserState(userId).catch(() => null)
      // The wheel is saved; a failed analytics write must not look like a failed save.
      await trackEvent({
        userId,
        type: 'web_wheel_completed',
        source: 'web',
        state,
        payload: {
          wheelId: result.entry.id,
          weakestSphere: result.analytics.mostCommonWeakest ?? null,
        },
      }).catch(error => console.warn('[wheel] completion event was not saved', error))
    }

    return res.status(result.duplicate ? 200 : 201).json({
      success: true,
      duplicate: result.duplicate,
      wheel: result.entry,
      insights: result.insights,
      analytics: result.analytics,
      pdfUrl: result.pdfUrl,
      gamification: result.gamification,
      meta: {
        cooldownApplied: !bypassCooldown
      }
    })

  } catch (error: any) {
    const message = error?.message

    if (message === 'wheel_first_free_consumed') {
      return res.status(403).json({ error: 'forbidden', reason: 'SUBSCRIPTION_REQUIRED', message: 'Щоб відкрити цю частину, потрібно відновити доступ', currentFlow: req.accessControl?.currentFlow ?? null, accessLevel: req.accessControl?.accessLevel ?? 'GUEST' })
    }

    if (message === 'wheel_submission_conflict') return res.status(409).json({ error: message })

    if (message === 'balance_config_not_found') {
      console.error('❌ createWheelAssessment missing balance config', {
        userId,
        payload: payloadSummary
      })

      return res.status(400).json({
        error: message,
        detail: 'Неможливо знайти конфігурацію колеса'
      })
    }
    if (message?.startsWith('wheel_invalid')) {
      const detail =
        SCORE_ERROR_DETAILS[message as keyof typeof SCORE_ERROR_DETAILS] ??
        'Некоректні оцінки'

      console.error('❌ createWheelAssessment validation failed', {
        userId,
        payload: payloadSummary,
        message
      })

      return res.status(400).json({ error: message, detail })
    }

    console.error('❌ createWheelAssessment', error, {
      userId,
      payload: payloadSummary
    })

    return res.status(500).json({ error: 'server_error' })
  }
}

export async function getWheelEligibilityHandler(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ error: 'unauthorized' })
  if (typeof req.accessControl?.hasSubscription !== 'boolean') return res.status(500).json({ error: 'server_error' })

  res.setHeader('Cache-Control', 'no-store')
  if (req.accessControl.hasSubscription) return res.json({ eligibility: 'paid_access' })
  try {
    const existing = await prisma.userBalanceEntry.findFirst({
      where: { userId: req.user.id },
      select: { id: true },
    })
    return res.json({ eligibility: existing ? 'subscription_required' : 'first_free_available' })
  } catch {
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function getWheelCooldownHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const status = await getWheelCooldown(userId)
    const state = await resolveUserState(userId).catch(() => null)
    await trackEvent({
      userId,
      type: 'web_wheel_cooldown_viewed',
      source: 'web',
      state,
      payload: { ...status },
    })
    return res.json(status)
  } catch (error) {
    console.error('❌ getWheelCooldown', error)
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function getWheelHistoryHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id
    const limit = Math.min(parseInt(req.query.limit as string) || 10, 100)
    const wheels = await getWheelHistory(userId, limit)
    const state = await resolveUserState(userId).catch(() => null)
    await trackEvent({
      userId,
      type: 'web_wheel_history_viewed',
      source: 'web',
      state,
      payload: {
        limit,
        count: wheels.length,
      },
    })
    return res.json({ success: true, count: wheels.length, wheels })
  } catch (error) {
    console.error('❌ getWheelHistory', error)
    return res.status(500).json({ error: 'server_error' })
  }
}

async function readWheelView(userId: string, wheel: UserBalanceEntry) {
  const scores = readSavedScores(wheel.scores)
  const [previous, focusSphere, history] = await Promise.all([
    getWheelBefore(userId, { id: wheel.id, createdAt: wheel.createdAt, scores }),
    getWheelFocus(wheel.id),
    listCompletedWheels(userId),
  ])
  const { parts, comparison } = describeWheel(scores, previous, focusSphere)
  return {
    success: true,
    wheel,
    analysis: parts,
    comparison,
    focusSphere,
    // Old twin rows are shown once, under the record that is open now.
    history: history.map(item => ({ id: isSamePass(item, { createdAt: wheel.createdAt, scores }) ? wheel.id : item.id, createdAt: item.createdAt })),
  }
}

/** One completed wheel by its date in the history. */
export async function getWheelByIdHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id
    const wheel = await prisma.userBalanceEntry.findFirst({ where: { id: req.params.id, userId } })
    if (!wheel) return res.status(404).json({ error: 'not_found' })
    return res.json(await readWheelView(userId, wheel))
  } catch (error) {
    console.error('❌ getWheelById', error)
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function saveWheelFocusHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const sphere: unknown = req.body?.sphere
    if (!isWheelSphereId(sphere)) return res.status(400).json({ error: 'wheel_invalid_focus' })
    const saved = await saveWheelFocus(req.user!.id, req.params.id, sphere)
    return saved ? res.json({ success: true, focusSphere: sphere }) : res.status(404).json({ error: 'not_found' })
  } catch (error) {
    console.error('❌ saveWheelFocus', error)
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function getLatestWheelHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) return res.status(401).json({ error: 'unauthorized' })
    const wheel = await getLatestWheel(userId)
    const state = await resolveUserState(userId).catch(() => null)
    void trackEvent({
      userId,
      type: 'web_wheel_latest_viewed',
      source: 'web',
      state,
      payload: {
        hasWheel: Boolean(wheel),
      },
    }).catch(error => console.warn('[wheel] view event was not saved', error))
    if (!wheel) return res.json({ success: true, wheel: null })
    return res.json(await readWheelView(userId, wheel))
  } catch (error) {
    console.error('❌ getLatestWheel', error)
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function getWheelAnalyticsHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id
    const analytics = await getWheelAnalytics(userId)
    const state = await resolveUserState(userId).catch(() => null)
    await trackEvent({
      userId,
      type: 'web_wheel_analytics_viewed',
      source: 'web',
      state,
      payload: {
        balanceIndex: analytics.balanceIndex,
        trend: analytics.trend,
      },
    })
    return res.json({ success: true, analytics })
  } catch (error) {
    console.error('❌ getWheelAnalytics', error)
    return res.status(500).json({ error: 'server_error' })
  }
}

async function buildOwnedWheelPdf(userId: string, id: string) {
    const entry = await prisma.userBalanceEntry.findFirst({
      where: { id, userId },
      include: { user: true },
    })
    if (!entry) return null

    const scores = readSavedScores(entry.scores)
    const [previous, focusSphere] = await Promise.all([
      getWheelBefore(userId, { id: entry.id, createdAt: entry.createdAt, scores }),
      getWheelFocus(entry.id),
    ])

    const pdfData: WheelPDFData = {
      userName: entry.user.firstName ?? entry.user.email ?? 'Користувач',
      scores,
      insights: describeWheel(scores, previous, focusSphere),
      createdAt: entry.createdAt.toISOString(),
    }

    return createWheelPDF(pdfData)
}

export async function generateWheelPDFHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id
    const { id } = req.params
    const buffer = await buildOwnedWheelPdf(userId, id)
    if (!buffer) return res.status(404).json({ error: 'Колесо не знайдено' })
    const state = await resolveUserState(userId).catch(() => null)
    // Analytics must never cost the person the report that is already built.
    void trackEvent({
      userId,
      type: 'web_wheel_pdf_generated',
      source: 'web',
      state,
      payload: {
        wheelId: id,
      },
    }).catch(error => console.warn('[wheel] report event was not saved', error))
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="wheel-${id}.pdf"`)
    return res.send(buffer)
  } catch (error) {
    console.error('❌ generateWheelPDF', error)
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function sendWheelPdfToTelegramHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const initData = String(req.headers['x-telegram-init-data'] ?? '')
    const botToken = requireTelegramBotConfig('wheel pdf delivery').token
    let telegramUser: ReturnType<typeof verifyTelegramInitData>
    try {
      telegramUser = verifyTelegramInitData(initData, botToken)
    } catch {
      return res.status(401).json({ error: 'invalid_telegram_session' })
    }
    const userId = req.user!.id
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { telegramUserId: true, telegramChatId: true } })
    if (!user || user.telegramUserId !== telegramUser.id || user.telegramChatId !== telegramUser.id) return res.status(403).json({ error: 'telegram_identity_unverified' })
    const link = await prisma.telegramLink.findFirst({ where: { userId, chatId: telegramUser.id, isActive: true }, select: { id: true } })
    if (!link) return res.status(403).json({ error: 'telegram_identity_unverified' })
    const buffer = await buildOwnedWheelPdf(userId, req.params.id)
    if (!buffer) return res.status(404).json({ error: 'not_found' })
    const message = await bot.telegram.sendDocument(telegramUser.id, { source: buffer, filename: 'wheel-report.pdf' } as never)
    const username = message.from?.is_bot && /^[A-Za-z0-9_]{5,32}$/.test(message.from.username ?? '') ? message.from.username : undefined
    return res.json({ success: true, ...(username ? { botUsername: username } : {}) })
  } catch (error) {
    const code = (error as { response?: { error_code?: unknown } } | null)?.response?.error_code
    console.error('[wheel] report delivery to Telegram failed', { errorCode: typeof code === 'number' ? code : null, reason: typeof code === 'number' ? null : error instanceof Error ? error.message : 'unknown' })
    return res.status(502).json({ error: 'telegram_delivery_failed' })
  }
}

export async function sendWheelTelegramReminderHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id
    const { id } = req.params
    const entry = await prisma.userBalanceEntry.findFirst({
      where: { id, userId },
    })
    if (!entry) return res.status(404).json({ error: 'Колесо не знайдено' })

    const result = await sendWheelNotification(userId, id, { insights: describeWheel(readSavedScores(entry.scores)) })
    if (!result.ok) {
      const status = result.code?.startsWith('telegram_') ? 409 : 400
      return res.status(status).json({
        error: result.code ?? 'telegram_send_failed',
        message: result.reason,
        action: result.action,
        botLink: result.botLink,
      })
    }
    const state = await resolveUserState(userId).catch(() => null)
    await trackEvent({
      userId,
      type: 'web_wheel_telegram_reminder_sent',
      source: 'web',
      state,
      payload: {
        wheelId: id,
      },
    })
    return res.json({ success: true, message: 'Нагадування надіслано' })
  } catch (error) {
    console.error('❌ sendWheelTelegramReminder', error)
    return res.status(500).json({ error: 'server_error' })
  }
}
