import type { Context } from 'telegraf'

import { openDailySessionInApp } from './dailySessionLink.js'
import { answerQuestion, resumeQuestionSession } from './questionFlow.js'
import { renderDecisionUnlessDailySessionOpen } from '../services/delivery/decision-transport.js'

export async function handleMorning(ctx: Context) {
  if (!ctx.chat?.id) return
  if (await renderDecisionUnlessDailySessionOpen(ctx, 'morning')) return
  await openDailySessionInApp(ctx, 'morning')
}

export async function handleMorningAnswer(ctx: Context, answer: string) {
  return answerQuestion(ctx, 'morning', answer)
}

export { resumeQuestionSession }
