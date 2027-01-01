import express from 'express'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Server } from 'node:http'
const mock = vi.hoisted(() => ({ findUnique: vi.fn(), findMany: vi.fn(), send: vi.fn() }))
vi.mock('../../../../src/db/client.js', () => ({ prisma: { user: { findUnique: mock.findUnique, findMany: mock.findMany } } }))
vi.mock('../../../../src/lib/telegram.js', () => ({ coachBot: { telegram: { sendMessage: mock.send } }, sendUserTelegramMessage: vi.fn() }))
vi.mock('../../../../src/bot/handlers/coach/web-map-reply.js', () => ({ createWebMapReplyRequest: vi.fn().mockResolvedValue('abcdefghijklmnopqrstuv'), setWebMapQuestionMessage: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../../../src/modules/web-map/web-map.service.js', () => ({}))
vi.mock('../../../../src/modules/web-map/utils/mappers.js', () => ({}))
vi.mock('../../../../src/modules/access/guard.js', () => ({ requireClientAccess: (_req: unknown, _res: unknown, next: () => void) => next() }))
vi.mock('../../../../src/modules/auth/middleware/auth.js', () => ({ authenticate: (req: any, res: any, next: () => void) => { if (req.headers.authorization !== 'Bearer test') return res.status(401).json({ error: 'unauthorized' }); req.user = { id: 'authenticated-user' }; next() } }))
import router from '../../../../src/modules/web-map/web-map.router.js'

describe('coach question HTTP route', () => {
  let server: Server
  let url: string
  beforeAll(async () => {
    const app = express()
    app.use(express.json(), router)
    server = await new Promise<Server>(resolve => { const running = app.listen(0, '127.0.0.1', () => resolve(running)) })
    url = `http://127.0.0.1:${(server.address() as any).port}/coach-question`
  })
  afterAll(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
  it('requires authentication and routes an authenticated HTTP request to its expert', async () => {
    mock.findUnique.mockResolvedValue({ expertId: 'assigned', firstName: 'Test', lastName: null })
    mock.findMany.mockResolvedValue([{ id: 'coach', telegramLinks: [{ chatId: 'assigned-chat' }] }])
    mock.send.mockResolvedValue({ message_id: 1 })
    const anonymous = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: 'test', privacyConsent: true }) })
    expect(anonymous.status).toBe(401)
    const result = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer test' }, body: JSON.stringify({ message: 'test', expertId: 'other', privacyConsent: true }) })
    expect(result.status).toBe(200)
    expect(await result.json()).toEqual({ success: true })
    expect(mock.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'authenticated-user' } }))
    expect(mock.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { expertId: 'assigned', role: 'EXPERT', deletedAt: null, telegramEnabled: true } }))
    expect(mock.send).toHaveBeenCalledWith('assigned-chat', expect.stringContaining('test'), expect.objectContaining({ reply_markup: expect.any(Object) }))
  })
})
