import { NotificationChannel, NotificationStatus } from '@starway/db/prisma-client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  update: vi.fn(),
  deleteMessage: vi.fn(),
  editMessageReplyMarkup: vi.fn(),
}))

vi.mock('@/db/client.js', () => ({
  prisma: { notification: { findMany: mocks.findMany, update: mocks.update } },
}))
vi.mock('@/lib/telegram.js', () => ({
  bot: { telegram: { deleteMessage: mocks.deleteMessage, editMessageReplyMarkup: mocks.editMessageReplyMarkup } },
}))
vi.mock('@/modules/telegram-mentor/conversation/renderers/telegramConversationRenderer.js', () => ({
  TelegramConversationRenderer: class {},
}))

import { replacePreviousTelegramReminders } from '@/services/notifications/delivery/TelegramReminderReplacer.js'
import type { DeliveryUser } from '@/services/notifications/delivery/types.js'

const user: DeliveryUser = {
  id: 'user-1',
  firstName: 'Олена',
  email: null,
  telegramChatId: '555',
  telegramUserId: '777',
  telegramLinks: [],
}

function telegramError(description: string, code = 400) {
  return Object.assign(new Error(description), { response: { description, error_code: code } })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findMany.mockResolvedValue([])
  mocks.update.mockResolvedValue({})
  mocks.deleteMessage.mockResolvedValue(true)
  mocks.editMessageReplyMarkup.mockResolvedValue(true)
})

describe('replacePreviousTelegramReminders', () => {
  it('looks up only this user\'s sent Telegram daily reminders, excluding the new one', async () => {
    await replacePreviousTelegramReminders({ user, currentNotificationId: 'new-id' })

    expect(mocks.findMany).toHaveBeenCalledTimes(1)
    const query = mocks.findMany.mock.calls[0]?.[0]
    expect(query.where).toMatchObject({
      userId: 'user-1',
      channel: NotificationChannel.TELEGRAM,
      status: NotificationStatus.SENT,
      type: { in: ['DAILY_MORNING', 'DAILY_EVENING'] },
      id: { not: 'new-id' },
    })
    expect(query.where.createdAt.gte).toBeInstanceOf(Date)
    expect(query.orderBy).toEqual({ createdAt: 'desc' })
    expect(query.take).toBe(30)
    expect(query.select).toEqual({ id: true, data: true })
  })

  it('deletes the earlier message in the user\'s own chat and records the replacement', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'old', data: { event: 'DAILY_MORNING_DUE', telegramMessageIds: ['901'] } }])

    await expect(replacePreviousTelegramReminders({ user, currentNotificationId: 'new-id' })).resolves.toEqual({
      processed: 1,
      failed: 0,
    })

    expect(mocks.deleteMessage).toHaveBeenCalledWith('555', 901)
    expect(mocks.update).toHaveBeenCalledTimes(1)
    const call = mocks.update.mock.calls[0]?.[0]
    expect(call.where).toEqual({ id: 'old' })
    expect(call.data.data).toMatchObject({ event: 'DAILY_MORNING_DUE', telegramMessageIds: ['901'] })
    expect(typeof call.data.data.telegramSupersededAt).toBe('string')
  })

  it('prefers the linked Telegram chat over the legacy fields', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'old', data: { telegramMessageIds: ['5'] } }])
    await replacePreviousTelegramReminders({
      user: { ...user, telegramLinks: [{ chatId: '999' }] },
      currentNotificationId: 'new-id',
    })
    expect(mocks.deleteMessage).toHaveBeenCalledWith('999', 5)
  })

  it('strips the buttons when the message is too old to delete', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'old', data: { telegramMessageIds: ['901'] } }])
    mocks.deleteMessage.mockRejectedValue(telegramError("Bad Request: message can't be deleted for everyone"))

    await expect(replacePreviousTelegramReminders({ user, currentNotificationId: 'new-id' })).resolves.toEqual({
      processed: 1,
      failed: 0,
    })
    expect(mocks.editMessageReplyMarkup).toHaveBeenCalledWith('555', 901, undefined, { inline_keyboard: [] })
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('does not record the replacement on a transient Telegram error', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'old', data: { telegramMessageIds: ['901'] } }])
    mocks.deleteMessage.mockRejectedValue(telegramError('Too Many Requests: retry after 3', 429))

    await expect(replacePreviousTelegramReminders({ user, currentNotificationId: 'new-id' })).resolves.toEqual({
      processed: 0,
      failed: 1,
    })
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('does nothing and never calls Telegram when the user has no chat', async () => {
    const result = await replacePreviousTelegramReminders({
      user: { ...user, telegramChatId: null, telegramUserId: null },
      currentNotificationId: 'new-id',
    })
    expect(result).toEqual({ processed: 0, failed: 0 })
    expect(mocks.findMany).not.toHaveBeenCalled()
    expect(mocks.deleteMessage).not.toHaveBeenCalled()
  })

  it('never throws when the database is unavailable', async () => {
    mocks.findMany.mockRejectedValue(new Error('db down'))
    await expect(replacePreviousTelegramReminders({ user, currentNotificationId: 'new-id' })).resolves.toEqual({
      processed: 0,
      failed: 1,
    })
    expect(mocks.deleteMessage).not.toHaveBeenCalled()
  })
})
