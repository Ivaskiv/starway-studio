import type { Context } from 'telegraf'

import type { DecisionOutput } from '../../../../core/decision/decision.engine.js'
import { resolveDecision } from '../../../../core/decision/decision.resolver.js'
import { isNotificationAllowedForUser } from '../../../flow-control/service.js'
import { NotificationEvent } from '../../../../services/notifications/NotificationEvent.js'
import { renderTelegram } from '../../renderers/decisionTelegram.js'

type AllowedDecisionAction = DecisionOutput['nextAction']

async function resolveUserIdFromContext(ctx: Context): Promise<string | null> {
  const stateUserId = (ctx.state as { userId?: string | null }).userId
  return stateUserId ?? null
}

export async function renderDecisionUnlessAllowed(
  ctx: Context,
  event: string,
  allowedActions: AllowedDecisionAction[],
  payload?: Record<string, unknown>,
): Promise<boolean> {
  const userId = await resolveUserIdFromContext(ctx)
  const { decision } = await resolveDecision(userId, event, payload)

  if (allowedActions.includes(decision.nextAction)) {
    return false
  }

  await renderTelegram(ctx, decision, ctx.from?.first_name ?? 'Привіт')
  return true
}

const DAILY_SESSION_EVENTS = {
  morning: NotificationEvent.DAILY_MORNING_DUE,
  evening: NotificationEvent.DAILY_EVENING_DUE,
} as const

/**
 * A daily session opens in chat for exactly the users who get its reminder
 * (same predicate as the reminder), so the button and the message never disagree.
 * Everyone else goes through the decision engine.
 */
export async function renderDecisionUnlessDailySessionOpen(ctx: Context, session: 'morning' | 'evening'): Promise<boolean> {
  const userId = await resolveUserIdFromContext(ctx)
  if (userId && await isNotificationAllowedForUser(DAILY_SESSION_EVENTS[session], userId)) return false
  return renderDecisionUnlessAllowed(ctx, `${session}_requested`, ['show_product', 'resume_session'])
}
