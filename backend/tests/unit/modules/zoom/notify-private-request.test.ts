import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  sendCommerceTicket: vi.fn(),
  sendUserTelegramMessage: vi.fn(),
  prisma: {
    zoomSession: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}))

vi.mock('../../../../src/db/client.js', () => ({ prisma: mocks.prisma }))
vi.mock('../../../../src/modules/zoom/commerce/zoom.commerce-telegram.js', () => ({
  sendCommerceTicket: (...args: unknown[]) => mocks.sendCommerceTicket(...args),
}))
vi.mock('../../../../src/lib/telegram.js', () => ({
  sendUserTelegramMessage: (...args: unknown[]) => mocks.sendUserTelegramMessage(...args),
  sendDedupedTelegramMessage: vi.fn(),
}))
vi.mock('../../../../src/modules/zoom/urls.js', () => ({ buildZoomCalendarUrl: () => 'https://app.example/miniapp/zoom-calendar' }))
vi.mock('../../../../src/modules/zoom/core/zoom.operations.service.js', () => ({ afterZoomOperation: vi.fn() }))

import { notifyPrivateSessionRequest } from '../../../../src/modules/zoom/private/zoom.private-booking.service.js'

const input = { commerceRequestId: 'request-1', sessionId: 'session-1', userId: 'user-1' }

describe('notifyPrivateSessionRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.prisma.zoomSession.findUnique.mockResolvedValue({ scheduledAt: new Date(), topic: 'Індивідуальна сесія' })
    mocks.prisma.user.findUnique.mockResolvedValue({ telegramChatId: 'chat-1', telegramLinks: [] })
  })

  it('logs a failed coach ticket loudly, still confirms to the user and rethrows', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.sendCommerceTicket.mockRejectedValue(new Error('TEST_COACH_RUNTIME_MISSING requestId=request-1'))

    await expect(notifyPrivateSessionRequest(input)).rejects.toThrow('TEST_COACH_RUNTIME_MISSING')

    expect(error).toHaveBeenCalledWith('[COACH_TICKET_DELIVERY_FAILED]', expect.objectContaining({ commerceRequestId: 'request-1' }))
    expect(mocks.sendUserTelegramMessage).toHaveBeenCalledTimes(1)
    error.mockRestore()
  })

  it('does not log a failure when the ticket is delivered', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.sendCommerceTicket.mockResolvedValue(true)

    await expect(notifyPrivateSessionRequest(input)).resolves.toBeUndefined()

    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })
})
