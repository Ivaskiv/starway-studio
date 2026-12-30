import type { Context } from 'telegraf'

import { postEveningAction } from '../api/client.js'
import { getAccessAwareAppReplyMarkupForContext } from './start.js'
import { answerQuestion, startQuestionSession } from './questionFlow.js'
import { renderDecisionUnlessAllowed } from '../services/delivery/decision-transport.js'
import { planMessage } from '../conversation/delivery/planDelivery.js'

export async function handleEvening(ctx: Context) {
  const chatId = String(ctx.chat?.id ?? '')
  if (!chatId) return

  try {
    if (await renderDecisionUnlessAllowed(ctx, 'evening_requested', ['show_product', 'resume_session'])) {
      return
    }

    await postEveningAction(chatId)
    await startQuestionSession(ctx, 'evening')
  } catch {
    const replyMarkup = await getAccessAwareAppReplyMarkupForContext(ctx)
    await planMessage(
      ctx,
      'ctx.reply',
      'evening_error',
      'Вечірній підсумок можна продовжити в застосунку.',
      replyMarkup,
    )
  }
}

export async function handleEveningAnswer(ctx: Context, answer: string) {
  return answerQuestion(ctx, 'evening', answer)
}
