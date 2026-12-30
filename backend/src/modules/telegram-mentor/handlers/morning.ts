import type { Context } from 'telegraf'

import { postMorningAction } from '../api/client.js'
import { getAccessAwareAppReplyMarkupForContext } from './start.js'
import { answerQuestion, resumeQuestionSession, startQuestionSession } from './questionFlow.js'
import { renderDecisionUnlessDailySessionOpen } from '../services/delivery/decision-transport.js'
import { planMessage } from '../conversation/delivery/planDelivery.js'

export async function handleMorning(ctx: Context) {
  const chatId = String(ctx.chat?.id ?? '')
  if (!chatId) return

  try {
    if (await renderDecisionUnlessDailySessionOpen(ctx, 'morning')) {
      return
    }

    await postMorningAction(chatId)
    await startQuestionSession(ctx, 'morning')
  } catch {
    const replyMarkup = await getAccessAwareAppReplyMarkupForContext(ctx)
    await planMessage(
      ctx,
      'ctx.reply',
      'morning_error',
      'Ранкову сесію можна продовжити в застосунку.',
      replyMarkup,
    )
  }
}

export async function handleMorningAnswer(ctx: Context, answer: string) {
  return answerQuestion(ctx, 'morning', answer)
}

export { resumeQuestionSession }
