import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ renderOutbound: vi.fn() }))

vi.mock('@/lib/telegram.js', () => ({ bot: { telegram: {} } }))
vi.mock('@/modules/telegram-mentor/conversation/renderers/telegramConversationRenderer.js', () => ({
  TelegramConversationRenderer: class {
    renderOutbound = mocks.renderOutbound
  },
}))

import { NotificationDeliveryLayer } from '@/services/notifications/delivery/NotificationDeliveryLayer.js'
import { telegramDeliveryAdapter } from '@/services/notifications/delivery/TelegramDeliveryAdapter.js'
import type { DeliveryMessage, DeliveryUser } from '@/services/notifications/delivery/types.js'

const user: DeliveryUser = {
  id: 'user-1',
  firstName: 'Олена',
  email: null,
  telegramChatId: '555',
  telegramUserId: null,
  telegramLinks: [],
}
const message: DeliveryMessage = { title: 'Нагадування', body: 'Текст' }

beforeEach(() => {
  mocks.renderOutbound.mockReset().mockResolvedValue(true)
})

describe('Telegram delivery receipts', () => {
  it('hands the receipt callback to the renderer', async () => {
    const onDelivered = vi.fn()
    await expect(telegramDeliveryAdapter.send(user, message, { onDelivered })).resolves.toBe(true)

    const target = mocks.renderOutbound.mock.calls[0]?.[0]
    expect(target.chatId).toBe('555')
    expect(target.onDelivered).toBe(onDelivered)
  })

  it('keeps the renderer target unchanged when no callback is requested', async () => {
    await telegramDeliveryAdapter.send(user, message)
    expect(Object.keys(mocks.renderOutbound.mock.calls[0]?.[0] ?? {}).sort()).toEqual(['chatId', 'transportBot'])
  })

  it('passes the callback through the delivery layer', async () => {
    const onDelivered = vi.fn()
    await new NotificationDeliveryLayer().sendTelegram(user, message, { onDelivered })
    expect(mocks.renderOutbound.mock.calls[0]?.[0].onDelivered).toBe(onDelivered)
  })

  it('reports a failed delivery without calling the callback', async () => {
    mocks.renderOutbound.mockResolvedValue(false)
    const onDelivered = vi.fn()
    await expect(telegramDeliveryAdapter.send(user, message, { onDelivered })).resolves.toBe(false)
    expect(onDelivered).not.toHaveBeenCalled()
  })

  it('returns false when Telegram throws', async () => {
    mocks.renderOutbound.mockRejectedValue(new Error('network'))
    await expect(telegramDeliveryAdapter.send(user, message, { onDelivered: vi.fn() })).resolves.toBe(false)
  })

  it('does not call Telegram for a user without a chat', async () => {
    const onDelivered = vi.fn()
    await expect(
      telegramDeliveryAdapter.send({ ...user, telegramChatId: null }, message, { onDelivered }),
    ).resolves.toBe(false)
    expect(mocks.renderOutbound).not.toHaveBeenCalled()
  })
})
