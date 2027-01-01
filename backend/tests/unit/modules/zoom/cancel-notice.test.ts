import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ request: null as any, events: new Set<string>(), send: vi.fn(), sendUser: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: {
  zoomCommerceRequest: { findUnique: async () => mocks.request },
  event: {
    findUnique: async ({ where }: any) => mocks.events.has(where.id) ? { id: where.id } : null,
    create: async ({ data }: any) => { mocks.events.add(data.id) },
  },
} }))
vi.mock('@/lib/telegram.js', () => ({ coachBot: 'coach-bot', sendDedupedTelegramMessage: mocks.send, sendUserTelegramMessage: mocks.sendUser }))
vi.mock('@/modules/zoom/shared/zoom.coach-recipient.js', () => ({ resolveCoachChatId: async () => '42' }))

import { notifyClientRequestRejected, notifyCoachRequestCancelled } from '@/modules/zoom/commerce/zoom.cancel-notice.ts'

beforeEach(() => {
  vi.clearAllMocks(); mocks.events.clear()
  mocks.request = { kind: 'INDIVIDUAL', status: 'CANCELLED', expertId: 'e', requesterUserId: 'u',
    scheduledAt: new Date('2027-01-02T13:00:00Z'), requester: { firstName: 'V3', lastName: null } }
})

it('tells the coach once, through the coach bot', async () => {
  await notifyCoachRequestCancelled('r')
  await notifyCoachRequestCancelled('r')
  expect(mocks.send).toHaveBeenCalledOnce()
  const [chatId, text, , bot] = mocks.send.mock.calls[0]!
  expect([chatId, bot]).toEqual(['42', 'coach-bot'])
  expect(text).toMatch(/V3[\s\S]*15:00/)
})

it('stays silent for a request that is still open and never throws', async () => {
  mocks.request.status = 'REQUESTED'
  await notifyCoachRequestCancelled('r')
  expect(mocks.send).not.toHaveBeenCalled()
  mocks.request.status = 'CANCELLED'
  mocks.send.mockRejectedValue(new Error('telegram'))
  await expect(notifyCoachRequestCancelled('r')).resolves.toBeUndefined()
})

it('tells the client once that the coach declined and offers another time', async () => {
  mocks.request = { ...mocks.request, status: 'REJECTED', requester: { telegramChatId: '7', telegramLinks: [] } }
  mocks.sendUser.mockResolvedValueOnce(false).mockResolvedValue(true)
  await notifyClientRequestRejected('r') // not delivered: the next attempt may try again
  await notifyClientRequestRejected('r')
  await notifyClientRequestRejected('r')
  expect(mocks.sendUser).toHaveBeenCalledTimes(2)
  const [chatId, text, options] = mocks.sendUser.mock.calls[1]!
  expect(chatId).toBe('7')
  expect(text).toMatch(/Відповідь на твій запит[\s\S]*15:00[\s\S]*не зможе провести сесію/)
  expect(JSON.stringify(options)).toContain('change=r')
  expect(mocks.send).not.toHaveBeenCalled()
})

it('does not write to the client while the request is open', async () => {
  mocks.request = { ...mocks.request, status: 'REQUESTED', requester: { telegramChatId: '7', telegramLinks: [] } }
  await notifyClientRequestRejected('r')
  expect(mocks.sendUser).not.toHaveBeenCalled()
})
