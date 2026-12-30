import { beforeEach, describe, expect, it, vi } from 'vitest'

const planMessage = vi.fn()

vi.mock('../../../../../src/modules/telegram-mentor/conversation/delivery/planDelivery.js', () => ({
  planMessage: (...args: unknown[]) => planMessage(...args),
}))
vi.mock('../../../../../src/db/client.js', () => ({ prisma: {} }))
vi.mock('../../../../../src/lib/telegram.js', () => ({ sendDedupedTelegramMessage: vi.fn() }))
vi.mock('../../../../../src/modules/subscriptions/payments/wayforpay/checkout.js', () => ({
  createWayForPayCheckout: vi.fn(),
}))

import { handleBillingPaywall } from '../../../../../src/modules/telegram-mentor/handlers/billing.ts'

type Markup = { inline_keyboard: Array<Array<{ text: string; callback_data?: string }>> }

describe('billing plans screen', () => {
  beforeEach(() => planMessage.mockReset())

  it('updates the tapped message in place and shows plain, system-free copy', async () => {
    planMessage.mockResolvedValue(undefined)
    await handleBillingPaywall({ callbackQuery: { message: { message_id: 1 } } } as never, 'user-1')

    expect(planMessage).toHaveBeenCalledTimes(1)
    const [, method, , text, markup] = planMessage.mock.calls[0] as [unknown, string, string, string, Markup]
    expect(method).toBe('ctx.editMessageText')
    expect(text).not.toMatch(/manual|UAH|AI|ШІ|Повторюється вузол/)
    const labels = markup.inline_keyboard.flat().map(button => button.text)
    expect(labels).toEqual(expect.arrayContaining([expect.stringContaining('₴'), 'Не зараз']))
    expect(labels.some(label => label.includes('вигідніше'))).toBe(true)
    expect(labels.some(label => label.includes('UAH'))).toBe(false)
  })

  it('sends a new message when there is no message to edit, and falls back when editing fails', async () => {
    planMessage.mockResolvedValue(undefined)
    await handleBillingPaywall({} as never, 'user-1')
    expect(planMessage.mock.calls[0]?.[1]).toBe('ctx.reply')

    planMessage.mockReset()
    planMessage.mockRejectedValueOnce(new Error('message to edit not found')).mockResolvedValueOnce(undefined)
    await handleBillingPaywall({ callbackQuery: { message: { message_id: 1 } } } as never, 'user-1')
    expect(planMessage.mock.calls.map(call => call[1])).toEqual(['ctx.editMessageText', 'ctx.reply'])
  })

  it('does not send a duplicate when the screen is already up to date', async () => {
    planMessage.mockRejectedValueOnce(new Error('Bad Request: message is not modified'))
    await handleBillingPaywall({ callbackQuery: { message: { message_id: 1 } } } as never, 'user-1')
    expect(planMessage).toHaveBeenCalledTimes(1)
  })
})
