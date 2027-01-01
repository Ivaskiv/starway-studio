import type { Context } from 'telegraf'

import { openDailySessionInApp } from './dailySessionLink.js'
import { answerQuestion } from './questionFlow.js'
import { renderDecisionUnlessDailySessionOpen } from '../services/delivery/decision-transport.js'

export async function handleEvening(ctx: Context) {
  if (!ctx.chat?.id) return
  if (await renderDecisionUnlessDailySessionOpen(ctx, 'evening')) return
  await openDailySessionInApp(ctx, 'evening')
}

export async function handleEveningAnswer(ctx: Context, answer: string) {
  return answerQuestion(ctx, 'evening', answer)
}
