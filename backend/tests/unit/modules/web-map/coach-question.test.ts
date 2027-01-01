import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), send: vi.fn(), userSend: vi.fn(), events: new Map<string, any>() }))
vi.mock('../../../../src/db/client.js', () => ({ prisma: { user: { findUnique: mocks.findUnique, findMany: mocks.findMany, findFirst: mocks.findFirst }, event: { create: async ({ data }: any) => { const event = { ...data, createdAt: new Date() }; mocks.events.set(data.id, event); return event }, findUnique: async ({ where }: any) => mocks.events.get(where.id) ?? null, update: async ({ where, data }: any) => { const event = { ...mocks.events.get(where.id), ...data }; mocks.events.set(where.id, event); return event } } } }))
vi.mock('../../../../src/lib/telegram.js', () => ({ bot: { telegram: { sendMessage: mocks.userSend } }, coachBot: { telegram: { sendMessage: mocks.send } }, sendUserTelegramMessage: vi.fn() }))
vi.mock('../../../../src/modules/web-map/web-map.service.js', () => ({}))
vi.mock('../../../../src/modules/web-map/utils/mappers.js', () => ({}))
import { sendCoachQuestionHandler } from '../../../../src/modules/web-map/web-map.controller.js'

function response() {
  const res = { status: vi.fn(), json: vi.fn() }
  res.status.mockReturnValue(res)
  return res
}
function request(message: unknown = 'Питання') { return { user: { id: 'f0e2d890-578f-4d61-9a31-10b0cefee932' }, body: { message, expertId: 'other', privacyConsent: true } } as any }

describe('WEB map coach question', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('TEST_COACH_MENTOR_TELEGRAM_ID', '')
    mocks.events.clear()
    mocks.findUnique.mockResolvedValue({ expertId: 'owner', firstName: 'User', lastName: null })
    mocks.findMany.mockResolvedValue([{ id: 'coach', telegramLinks: [{ chatId: 'owner-chat' }], telegramChatId: null, telegramUserId: null }])
    mocks.send.mockResolvedValue({ message_id: 1 })
  })
  it('routes only to the authenticated sender’s assigned expert', async () => {
    const res = response()
    await sendCoachQuestionHandler(request(), res as any)
    expect(mocks.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'f0e2d890-578f-4d61-9a31-10b0cefee932' } }))
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { expertId: 'owner', role: 'EXPERT', deletedAt: null, telegramEnabled: true } }))
    expect(mocks.send).toHaveBeenCalledWith('owner-chat', expect.stringContaining('Питання'), { reply_markup: { inline_keyboard: [[{ text: 'ВІДПОВІСТИ', callback_data: expect.stringMatching(/^wmr:[A-Za-z0-9_-]{22}$/) }]] } })
    expect(mocks.send.mock.calls[0][1]).toBe('НОВЕ ЗАПИТАННЯ\n\nКлієнт: User\nДжерело: WEB-Карта\n\nПитання')
    expect(mocks.send.mock.calls[0][1]).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)
    expect(mocks.userSend).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(200)
  })
  it('sends the question to the coach and a copy to the configured coach chat', async () => {
    vi.stubEnv('TEST_COACH_MENTOR_TELEGRAM_ID', '777')
    mocks.findFirst.mockResolvedValue({ id: 'admin', role: 'SUPERADMIN', activeRole: 'USER', expertId: null })
    const res = response()
    await sendCoachQuestionHandler(request(), res as any)
    expect(mocks.send.mock.calls.map(([chatId]) => chatId)).toEqual(['owner-chat', '777'])
    expect(mocks.events.size).toBe(1)
    expect([...mocks.events.values()][0]).toMatchObject({ state: 'DELIVERED', payload: { copies: [{ coachId: 'coach', chatId: 'owner-chat', messageId: 1 }, { coachId: 'admin', chatId: '777', messageId: 1 }] } })
    expect(res.status).toHaveBeenCalledWith(200)
  })
  it('keeps the question delivered when only the copy fails', async () => {
    vi.stubEnv('TEST_COACH_MENTOR_TELEGRAM_ID', '777')
    mocks.findFirst.mockResolvedValue({ id: 'admin', role: 'SUPERADMIN', activeRole: 'USER', expertId: null })
    mocks.send.mockResolvedValueOnce({ message_id: 1 }).mockRejectedValueOnce(new Error('blocked'))
    const res = response()
    await sendCoachQuestionHandler(request(), res as any)
    expect(res.status).toHaveBeenCalledWith(200)
  })
  it('never sends a copy to a configured chat that belongs to a client', async () => {
    vi.stubEnv('TEST_COACH_MENTOR_TELEGRAM_ID', '777')
    mocks.findFirst.mockResolvedValue({ id: 'client', role: 'USER', activeRole: 'USER', expertId: null })
    await sendCoachQuestionHandler(request(), response() as any)
    expect(mocks.send.mock.calls.map(([chatId]) => chatId)).toEqual(['owner-chat'])
  })
  it('sends nothing without the privacy consent', async () => {
    const req = request()
    req.body.privacyConsent = false
    const res = response()
    await sendCoachQuestionHandler(req, res as any)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ error: 'privacy_consent_required' })
    expect(mocks.events.size).toBe(0)
    expect(mocks.send).not.toHaveBeenCalled()
  })
  it('offers AI only for explicit consent', async () => {
    const req = request()
    req.body.aiConsent = true
    await sendCoachQuestionHandler(req, response() as any)
    expect(mocks.send.mock.calls[0][2].reply_markup.inline_keyboard[0]).toEqual([
      { text: 'ВІДПОВІСТИ', callback_data: expect.stringMatching(/^wmr:/) },
      { text: 'ПІДГОТУВАТИ ВІДПОВІДЬ', callback_data: expect.stringMatching(/^wma:/) },
    ])
  })
  it('persists independent questions and consent before delivery', async () => {
    mocks.send.mockImplementation(async () => {
      const pending = [...mocks.events.values()].filter(event => event.state === 'PENDING')
      expect(pending).toHaveLength(1)
      return { message_id: mocks.events.size }
    })
    await sendCoachQuestionHandler(request('Q1'), response() as any)
    const second = request('Q2')
    second.body.aiConsent = true
    await sendCoachQuestionHandler(second, response() as any)
    const events = [...mocks.events.values()]
    expect(events).toHaveLength(2)
    expect(events[0].id).not.toBe(events[1].id)
    expect(events.map(event => [event.payload.question, event.payload.aiConsent, event.payload.copies[0].messageId, event.state])).toEqual([
      ['Q1', false, 1, 'DELIVERED'], ['Q2', true, 2, 'DELIVERED'],
    ])
  })
  it('fails closed when the assigned coach has no chat with the test coach bot', async () => {
    mocks.send.mockRejectedValueOnce({ response: { error_code: 400, description: 'Bad Request: chat not found' } })
    const res = response()
    await sendCoachQuestionHandler(request(), res as any)
    expect(res.status).toHaveBeenCalledWith(502)
    expect(res.json).toHaveBeenCalledWith({ error: 'coach_delivery_failed' })
    expect(mocks.userSend).not.toHaveBeenCalled()
    expect([...mocks.events.values()]).toEqual([expect.objectContaining({ state: 'PENDING' })])
  })
  it('retains the pending question if Telegram delivery is ambiguous', async () => {
    mocks.send.mockRejectedValueOnce(new Error('timeout'))
    const res = response()
    await sendCoachQuestionHandler(request(), res as any)
    expect(res.status).toHaveBeenCalledWith(502)
    expect([...mocks.events.values()]).toEqual([expect.objectContaining({ state: 'PENDING', payload: expect.objectContaining({ question: 'Питання', aiConsent: false }) })])
  })
  it('fails closed for missing or ambiguous recipients', async () => {
    for (const recipients of [[], [{ telegramLinks: [], telegramChatId: null, telegramUserId: null }], [{}, {}]]) {
      mocks.findMany.mockResolvedValueOnce(recipients)
      const res = response()
      await sendCoachQuestionHandler(request(), res as any)
      expect(res.status).toHaveBeenCalledWith(404)
    }
    expect(mocks.send).not.toHaveBeenCalled()
  })
  it('rejects empty messages and reports transport failure', async () => {
    const invalid = response()
    await sendCoachQuestionHandler(request('  '), invalid as any)
    expect(invalid.status).toHaveBeenCalledWith(400)
    mocks.send.mockRejectedValueOnce(new Error('transport'))
    const failed = response()
    await sendCoachQuestionHandler(request(), failed as any)
    expect(failed.status).toHaveBeenCalledWith(502)
  })
  it('blocks a simultaneous duplicate submission', async () => {
    let finish!: () => void
    mocks.send.mockReturnValueOnce(new Promise<{ message_id: number }>(resolve => { finish = () => resolve({ message_id: 1 }) }))
    const first = sendCoachQuestionHandler(request(), response() as any)
    while (!finish) await Promise.resolve()
    const second = response()
    await sendCoachQuestionHandler(request(), second as any)
    expect(second.status).toHaveBeenCalledWith(409)
    finish()
    await first
    expect(mocks.send).toHaveBeenCalledTimes(1)
  })
  it('logs only the Telegram error code and permits another submission', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      mocks.send.mockRejectedValueOnce({ response: { error_code: 403, description: 'secret chat and message' }, token: 'secret token' })
      const failed = response()
      await sendCoachQuestionHandler(request(), failed as any)
      expect(failed.status).toHaveBeenCalledWith(502)
      expect(log).toHaveBeenCalledWith('[web-map] coach question Telegram send failed', { errorCode: 403 })
      const retry = response()
      await sendCoachQuestionHandler(request(), retry as any)
      expect(retry.status).toHaveBeenCalledWith(200)
    } finally { log.mockRestore() }
  })
})
