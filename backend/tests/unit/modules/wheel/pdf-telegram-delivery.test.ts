import { beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'

const state = vi.hoisted(() => ({ user: vi.fn(), link: vi.fn(), wheel: vi.fn(), send: vi.fn(), verify: vi.fn(), pdf: vi.fn(), ai: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { user: { findUnique: state.user }, telegramLink: { findFirst: state.link }, userBalanceEntry: { findFirst: state.wheel, findMany: async () => [] }, event: { findUnique: async () => null } } }))
vi.mock('@/lib/telegram.js', () => ({ bot: { telegram: { sendDocument: state.send } } }))
vi.mock('@/modules/auth/telegram.js', () => ({ verifyTelegramInitData: state.verify }))
vi.mock('@/modules/telegram-mentor/runtime/botConfig.js', () => ({ requireTelegramBotConfig: () => ({ token: 'test-token' }) }))
vi.mock('@/modules/wheel/pdf.js', () => ({ createWheelPDF: state.pdf }))
vi.mock('@/modules/wheel/insights.js', () => ({ describeWheel: state.ai }))

describe('private Wheel PDF Telegram delivery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.verify.mockReturnValue({ id: '123' })
    state.user.mockResolvedValue({ telegramUserId: '123', telegramChatId: '123' })
    state.link.mockResolvedValue({ id: 'link' })
    state.wheel.mockResolvedValue({ scores: {}, user: { firstName: 'Test' }, createdAt: new Date('2026-01-01') })
    state.pdf.mockResolvedValue(Buffer.from('pdf'))
    state.ai.mockResolvedValue({})
    state.send.mockResolvedValue({ from: { is_bot: true, username: 'actual_sender_bot' } })
  })
  const request = () => ({ user: { id: 'owner' }, params: { id: 'wheel' }, headers: { 'x-telegram-init-data': 'signed' }, body: { chatId: 'attacker' } }) as any
  const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }) as any
  it('delivers only to verified linked owner, ignoring supplied destination', async () => {
    const { sendWheelPdfToTelegramHandler } = await import('@/modules/wheel/controller.js')
    const res = response()
    await sendWheelPdfToTelegramHandler(request(), res)
    expect(state.wheel).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'wheel', userId: 'owner' } }))
    expect(state.link).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'owner', chatId: '123', isActive: true } }))
    expect(state.send).toHaveBeenCalledWith('123', expect.objectContaining({ source: Buffer.from('pdf') }))
    expect(res.json).toHaveBeenCalledWith({ success: true, botUsername: 'actual_sender_bot' })
  })
  it('does not invent a sender when Telegram does not return a bot username', async () => {
    const { sendWheelPdfToTelegramHandler } = await import('@/modules/wheel/controller.js')
    state.send.mockResolvedValueOnce({})
    const res = response(); await sendWheelPdfToTelegramHandler(request(), res)
    expect(res.json).toHaveBeenCalledWith({ success: true })
  })
  it('rejects mismatched or unlinked identity and cross-owner Wheel', async () => {
    const { sendWheelPdfToTelegramHandler } = await import('@/modules/wheel/controller.js')
    state.user.mockResolvedValueOnce({ telegramUserId: '123', telegramChatId: '-999' })
    const wrong = response(); await sendWheelPdfToTelegramHandler(request(), wrong)
    expect(wrong.status).toHaveBeenCalledWith(403)
    state.link.mockResolvedValueOnce(null)
    const unlinked = response(); await sendWheelPdfToTelegramHandler(request(), unlinked)
    expect(unlinked.status).toHaveBeenCalledWith(403)
    state.wheel.mockResolvedValueOnce(null)
    const other = response(); await sendWheelPdfToTelegramHandler(request(), other)
    expect(other.status).toHaveBeenCalledWith(404)
    expect(state.send).not.toHaveBeenCalled()
  })
  it('does not claim success after Telegram failure', async () => {
    const { sendWheelPdfToTelegramHandler } = await import('@/modules/wheel/controller.js')
    state.send.mockRejectedValueOnce(new Error('failed'))
    const res = response(); await sendWheelPdfToTelegramHandler(request(), res)
    expect(res.status).toHaveBeenCalledWith(502)
    expect(res.json).not.toHaveBeenCalledWith({ success: true })
  })
  it('rejects an invalid Telegram session without sending', async () => {
    const { sendWheelPdfToTelegramHandler } = await import('@/modules/wheel/controller.js')
    state.verify.mockImplementationOnce(() => { throw new Error('invalid signature') })
    const res = response(); await sendWheelPdfToTelegramHandler(request(), res)
    expect(res.status).toHaveBeenCalledWith(401)
    expect(state.send).not.toHaveBeenCalled()
  })
  it('rejects a request without authentication at the HTTP boundary', async () => {
    vi.stubEnv('JWT_ACCESS_SECRET', 'test-only-access-secret')
    vi.stubEnv('JWT_REFRESH_SECRET', 'test-only-refresh-secret')
    const { default: router } = await import('@/modules/wheel/routes.js')
    const app = express()
    app.use('/wheel', router)
    const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
      const running = app.listen(0, '127.0.0.1', () => resolve(running))
    })
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('missing server address')
      const result = await fetch(`http://127.0.0.1:${address.port}/wheel/other/pdf/telegram`, { method: 'POST' })
      expect(result.status).toBe(401)
      expect(state.send).not.toHaveBeenCalled()
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
      vi.unstubAllEnvs()
    }
  })
})
