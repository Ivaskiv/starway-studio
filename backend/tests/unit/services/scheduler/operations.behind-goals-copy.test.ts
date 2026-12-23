import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findMaps: vi.fn(),
  findUser: vi.fn(),
  send: vi.fn(),
}))

vi.mock('../../../../src/db/client.js', () => ({
  prisma: {
    annualStrategyMap: { findMany: mocks.findMaps },
    user: { findUnique: mocks.findUser },
  },
}))
vi.mock('../../../../src/lib/telegram.js', () => ({ sendDedupedTelegramMessage: mocks.send }))

import { webMapBehindGoalsCron } from '../../../../src/services/scheduler/operations.js'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('webMapBehindGoalsCron user message', () => {
  it('sends the goal delay and available recommendation with the map link, without attributing it to AI', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 7, 10, 10, 5))
    vi.stubEnv('WEBAPP_URL', 'https://example.com')
    mocks.findMaps.mockResolvedValue([{ userId: 'user-1', goals: [{ title: 'Моя ціль', targetMonth: 6 }] }])
    mocks.findUser.mockResolvedValue({ telegramChatId: 'chat-1', telegramEnabled: true })
    mocks.send.mockResolvedValue(undefined)

    await webMapBehindGoalsCron()

    expect(mocks.send).toHaveBeenCalledOnce()
    const [chatId, text, options] = mocks.send.mock.calls[0]
    expect(chatId).toBe('chat-1')
    expect(text).toContain('Ціль "Моя ціль" відстає вже 2 місяці.')
    expect(text).toContain('Для тебе підготовлено рекомендацію.')
    expect(text).not.toMatch(/AI|ШІ/i)
    expect(options).toEqual({ reply_markup: { inline_keyboard: [[{
      text: 'Відкрити карту', url: 'https://example.com/dashboard/vision',
    }]] } })
  })
})
