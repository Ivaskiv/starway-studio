import { NotificationChannel, NotificationStatus, type Prisma } from '@starway/db/prisma-client'
import { prisma } from '../../../db/client.js'
import { bot } from '../../../lib/telegram.js'
import {
  removeTelegramMessage,
  replacePreviousReminders,
  type ReminderReplacementPorts,
  type ReminderReplacementResult,
} from '../domain/reminderReplacement.js'
import { resolveTelegramChatId } from './TelegramDeliveryAdapter.js'
import type { DeliveryUser } from './types.js'

function createPorts(chatId: string): ReminderReplacementPorts {
  const api = {
    deleteMessage: (messageId: number) => bot.telegram.deleteMessage(chatId, messageId),
    clearKeyboard: (messageId: number) =>
      bot.telegram.editMessageReplyMarkup(chatId, messageId, undefined, { inline_keyboard: [] }),
  }

  return {
    findCandidates: ({ userId, types, excludeId, since, limit }) =>
      prisma.notification.findMany({
        where: {
          userId,
          channel: NotificationChannel.TELEGRAM,
          status: NotificationStatus.SENT,
          type: { in: [...types] },
          id: { not: excludeId },
          createdAt: { gte: since },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: { id: true, data: true },
      }),
    removeMessage: (messageId) => removeTelegramMessage(api, messageId),
    markSuperseded: async (id, data) => {
      await prisma.notification.update({ where: { id }, data: { data: data as Prisma.InputJsonObject } })
    },
  }
}

/** Removes the user's earlier daily reminders from Telegram after a newer one was delivered. Never throws. */
export async function replacePreviousTelegramReminders(input: {
  user: DeliveryUser
  currentNotificationId: string
}): Promise<ReminderReplacementResult> {
  const chatId = resolveTelegramChatId(input.user)
  if (!chatId) return { processed: 0, failed: 0 }

  const result = await replacePreviousReminders(createPorts(String(chatId)), {
    userId: input.user.id,
    currentNotificationId: input.currentNotificationId,
  })

  if (result.processed || result.failed) {
    console.info('[notifications] previous reminders replaced', {
      userId: input.user.id,
      processed: result.processed,
      failed: result.failed,
    })
  }
  return result
}
