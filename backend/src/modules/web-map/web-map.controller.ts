import type { Response } from 'express'
import { prisma } from '../../db/client.js'
import { coachBot } from '../../lib/telegram.js'
import { resolveCoachQuestionRecipients } from '../../bot/handlers/coach/web-map-recipient.js'
import { createWebMapReplyRequest, setWebMapQuestionMessage } from '../../bot/handlers/coach/web-map-reply.js'
import type { AuthenticatedRequest } from '../../types/globalTypes.js'
import {
  createWebMapFromAI,
  createWebMapGoal,
  confirmMonthPlan,
  generateMonthPlanAiDraft,
  getDailyAlignmentQuestion,
  getWebMap,
  runMonthlyAnalysis,
  setPrimaryGoal,
  updateGoalProgress,
  editWebMapGoal,
  deleteWebMapGoal,
} from './web-map.service.js'
import { toMonthPlan, toWebMap } from './utils/mappers.js'

export async function getWebMapHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized' })
    }

    const map = await getWebMap(userId)
    return res.status(200).json({ map: map ? toWebMap(map) : null })
  } catch (error) {
    console.error('[web-map]', error)
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function createWebMapGoalHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId : ''
    const title = typeof req.body?.title === 'string' ? req.body.title : ''
    const actions = Array.isArray(req.body?.actions) ? req.body.actions.filter((item: unknown): item is string => typeof item === 'string') : []
    if (!userId) return res.status(401).json({ error: 'unauthorized' })
    const goal = await createWebMapGoal(userId, { requestId, title, actions })
    return res.status(201).json({ goal })
  } catch (error) {
    const code = error instanceof Error ? error.message : 'server_error'
    const status = code === 'GOAL_LIMIT_REACHED' || code === 'MAP_NOT_EDITABLE'
      ? 409
      : code === 'GOAL_NOT_FOUND'
        ? 404
        : code === 'INVALID_GOAL'
          ? 400
          : 500
    return res.status(status).json({ error: code })
  }
}

export async function setPrimaryGoalHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    const goalId = typeof req.body?.goalId === 'string' ? req.body.goalId : ''
    if (!userId) return res.status(401).json({ error: 'unauthorized' })
    if (!goalId) return res.status(400).json({ error: 'invalid_goal' })

    const map = await setPrimaryGoal(userId, goalId)
    if (!map) return res.status(404).json({ error: 'goal_not_found' })
    return res.status(200).json({ map: toWebMap(map) })
  } catch (error) {
    console.error('[web-map] setPrimaryGoalHandler', error)
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function generateWebMapHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized' })
    }

    const wheelScores = req.body?.wheelScores
    if (!wheelScores || typeof wheelScores !== 'object' || Array.isArray(wheelScores)) {
      return res.status(400).json({ error: 'invalid_wheel_scores' })
    }

    const map = await createWebMapFromAI(userId, wheelScores as Record<string, number>)
    return res.status(201).json({ map: toWebMap(map) })
  } catch (error) {
    console.error('[web-map] generateWebMapHandler', error)
    if (error instanceof Error && error.message === 'WEB_MAP_EXISTS') {
      return res.status(409).json({ error: error.message })
    }
    return res.status(500).json({ error: error instanceof Error ? error.message : 'unknown_error' })
  }
}

export async function updateGoalProgressHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized' })
    }

    const goalId = req.params.id
    const progress = Number(req.body?.progress)
    const status = typeof req.body?.status === 'string' ? req.body.status : undefined

    if (!goalId || Number.isNaN(progress)) {
      return res.status(400).json({ error: 'invalid_goal_update' })
    }

    const goal = await updateGoalProgress(userId, goalId, progress, status)
    if (!goal) return res.status(404).json({ error: 'goal_not_found' })
    return res.status(200).json({
      goal: {
        id: goal.id,
        createdAt: goal.createdAt?.toISOString?.() ?? undefined,
        updatedAt: goal.updatedAt?.toISOString?.() ?? undefined,
        order: goal.order ?? goal.priority ?? 0,
        isMain: Boolean(goal.isMain),
        sphere: goal.sphere,
        title: goal.title,
        description: goal.description ?? null,
        actions: goal.actions ?? goal.monthlyActions ?? [],
        progress: goal.progress ?? 0,
        status: goal.status as 'active' | 'on_track' | 'behind' | 'completed',
        targetMonth: goal.targetMonth ?? null,
      },
    })
  } catch (error) {
    console.error('[web-map] updateGoalProgressHandler', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'unknown_error' })
  }
}

export async function runMonthlyAnalysisHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized' })
    }

    const monthPlan = await runMonthlyAnalysis(userId)
    return res.status(200).json({ monthPlan: monthPlan ? toMonthPlan(monthPlan) : null })
  } catch (error) {
    console.error('[web-map] runMonthlyAnalysisHandler', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'unknown_error' })
  }
}

export async function confirmMonthPlanHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) return res.status(401).json({ error: 'unauthorized' })
    const month = Number(req.params.month)
    const year = Number(req.params.year)
    const focus = typeof req.body?.focus === 'string' ? req.body.focus : ''
    const goalId = typeof req.body?.goalId === 'string' ? req.body.goalId : ''
    const actions = Array.isArray(req.body?.actions) ? req.body.actions.filter((item: unknown): item is string => typeof item === 'string') : []
    const monthPlan = await confirmMonthPlan(userId, { month, year, focus, actions, goalId })
    return res.status(200).json({ monthPlan: toMonthPlan(monthPlan) })
  } catch (error) {
    const code = error instanceof Error ? error.message : 'server_error'
    const status = code === 'MONTH_PLAN_GOAL_NOT_FOUND' ? 404 : code === 'INVALID_MONTH_PLAN' ? 400 : code === 'MAP_NOT_EDITABLE' || code === 'MONTH_PLAN_NOT_EDITABLE' ? 409 : 500
    return res.status(status).json({ error: code })
  }
}

export async function generateMonthPlanAiDraftHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) return res.status(401).json({ error: 'unauthorized' })
    const month = Number(req.params.month)
    const year = Number(req.params.year)
    const goalId = typeof req.body?.goalId === 'string' ? req.body.goalId : ''
    const draft = await generateMonthPlanAiDraft(userId, { month, year, goalId, consent: req.body?.consent === true })
    return res.status(200).json({ draft })
  } catch (error) {
    const code = error instanceof Error ? error.message : 'server_error'
    const status = code === 'MONTH_PLAN_GOAL_NOT_FOUND'
      ? 404
      : code === 'INVALID_MONTH_PLAN_DRAFT_REQUEST' || code === 'MONTH_PLAN_AI_CONSENT_REQUIRED'
        ? 400
        : code === 'MAP_NOT_EDITABLE' || code === 'MONTH_PLAN_NOT_EDITABLE'
          ? 409
          : code === 'MONTH_PLAN_AI_AUTHORIZATION_PENDING'
            ? 423
            : 500
    return res.status(status).json({ error: code })
  }
}

export async function getDailyQuestionHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) {
      return res.status(401).json({ error: 'unauthorized' })
    }

    const question = await getDailyAlignmentQuestion(userId)
    return res.status(200).json({ question })
  } catch (error) {
    console.error('[web-map] getDailyQuestionHandler', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'unknown_error' })
  }
}

// Recipients come only from the sender's persisted expertId and the configured coach chat.
const coachQuestionsInFlight = new Set<string>()
export async function sendCoachQuestionHandler(req: AuthenticatedRequest, res: Response) {
  const userId = req.user?.id
  if (!userId) return res.status(401).json({ error: 'unauthorized' })
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : ''
  if (!message || message.length > 2000) return res.status(400).json({ error: 'invalid_message' })
  if (req.body?.privacyConsent !== true) return res.status(400).json({ error: 'privacy_consent_required' })
  if (coachQuestionsInFlight.has(userId)) return res.status(409).json({ error: 'send_in_progress' })
  coachQuestionsInFlight.add(userId)
  try {
    const sender = await prisma.user.findUnique({
      where: { id: userId },
      select: { expertId: true, firstName: true, lastName: true },
    })
    if (!sender?.expertId) return res.status(404).json({ error: 'coach_unavailable' })
    const recipients = await resolveCoachQuestionRecipients(sender.expertId)
    if (!recipients.length) return res.status(404).json({ error: 'coach_unavailable' })
    const name = [sender.firstName, sender.lastName].filter(Boolean).join(' ').trim() || 'Користувач'
    const aiConsent = req.body?.aiConsent === true
    const token = await createWebMapReplyRequest({ userId, expertId: sender.expertId, recipients, question: message, aiConsent })
    const text = `НОВЕ ЗАПИТАННЯ\n\nКлієнт: ${name}\nДжерело: WEB-Карта\n\n${message}`
    const keyboard = [[{ text: 'ВІДПОВІСТИ', callback_data: `wmr:${token}` }, ...(aiConsent ? [{ text: 'ПІДГОТУВАТИ ВІДПОВІДЬ', callback_data: `wma:${token}` }] : [])]]
    for (const [index, { chatId }] of recipients.entries()) {
      try {
        const sent = await coachBot.telegram.sendMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } })
        await setWebMapQuestionMessage(token, chatId, sent.message_id)
      } catch (error) {
        const code = (error as { response?: { error_code?: unknown } } | null)?.response?.error_code
        console.error('[web-map] coach question Telegram send failed', { errorCode: typeof code === 'number' && Number.isInteger(code) && code >= 100 && code <= 599 ? code : null })
        // Success is promised only when the coach has it; a failed copy does not cancel a delivered question.
        if (index === 0) throw error
      }
    }
    return res.status(200).json({ success: true })
  } catch {
    return res.status(502).json({ error: 'coach_delivery_failed' })
  } finally {
    coachQuestionsInFlight.delete(userId)
  }
}

export async function editWebMapGoalHandler(req: AuthenticatedRequest, res: Response) {
  const userId = req.user?.id
  if (!userId) return res.status(401).json({ error: 'unauthorized' })
  const { title, description, actions } = req.body ?? {}
  if (typeof title !== 'string' || typeof description !== 'string' || !Array.isArray(actions) || !actions.every((item: unknown) => typeof item === 'string')) return res.status(400).json({ error: 'INVALID_GOAL' })
  try {
    const goal = await editWebMapGoal(userId, req.params.id, { title, description, actions })
    return goal ? res.status(200).json({ goal }) : res.status(404).json({ error: 'GOAL_NOT_FOUND' })
  } catch (error) {
    const code = error instanceof Error ? error.message : 'server_error'
    return res.status(code === 'INVALID_GOAL' ? 400 : code === 'MAP_NOT_EDITABLE' ? 409 : 500).json({ error: code })
  }
}

export async function deleteWebMapGoalHandler(req: AuthenticatedRequest, res: Response) {
  const userId = req.user?.id
  if (!userId) return res.status(401).json({ error: 'unauthorized' })
  try {
    const deleted = await deleteWebMapGoal(userId, req.params.id)
    return deleted ? res.status(200).json({ success: true }) : res.status(404).json({ error: 'GOAL_NOT_FOUND' })
  } catch (error) {
    const code = error instanceof Error ? error.message : 'server_error'
    return res.status(code === 'MAP_NOT_EDITABLE' || code === 'GOAL_HAS_MONTH_PLANS' ? 409 : 500).json({ error: code })
  }
}
