import type { Context } from 'telegraf'

import {
  DAILY_REMINDER_BUTTONS,
  DAILY_SESSION_OPEN_COPY,
  type DailyReminderSession,
} from '../../../lib/notifications/dailyReminderCopy.js'
import { planMessage } from '../conversation/delivery/planDelivery.js'
import { openAppKeyboard } from '../keyboards.js'

const SESSION_BUTTON: Record<DailyReminderSession, string> = {
  morning: DAILY_REMINDER_BUTTONS.startMorning,
  evening: DAILY_REMINDER_BUTTONS.answerEvening,
}

/** Day answers live in the app only: the bot always gives a button that opens the exact question screen. */
export async function openDailySessionInApp(ctx: Context, session: DailyReminderSession): Promise<void> {
  await planMessage(
    ctx,
    'ctx.reply',
    `${session}_open_in_app`,
    DAILY_SESSION_OPEN_COPY[session],
    openAppKeyboard(`/miniapp?startapp=ai_${session}`, SESSION_BUTTON[session]).reply_markup,
  )
}
