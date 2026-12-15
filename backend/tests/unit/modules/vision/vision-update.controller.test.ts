import { describe, expect, it, vi } from 'vitest'
import type { Response, NextFunction } from 'express'
import type { AuthenticatedRequest } from '@/types/globalTypes.js'

const state = vi.hoisted(() => ({ update: vi.fn(), event: vi.fn(), userState: vi.fn() }))
vi.mock('@/modules/vision/service.js', () => ({ createVisionStatement: vi.fn(), getLatestVision: vi.fn(), updateVisionStatement: state.update }))
vi.mock('@/modules/events/service.js', () => ({ trackEvent: state.event }))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: state.userState }))

describe('vision update controller', () => {
  it('returns the saved vision and 200 after the existing service succeeds', async () => {
    const saved = { id: 'vision', statement: 'Оновлене бачення' }
    state.update.mockResolvedValue(saved)
    state.userState.mockResolvedValue(null)
    state.event.mockResolvedValue(undefined)
    const status = vi.fn().mockReturnThis(), json = vi.fn().mockReturnThis(), next = vi.fn()
    const { updateVision } = await import('@/modules/vision/controller.js')
    const req = { user: { id: 'owner' }, body: { id: 'vision', idealLife: 'Нове', noLongerNormal: 'Старе', pointB: 'Мета' } } as unknown as AuthenticatedRequest
    await updateVision(req, { status, json } as unknown as Response, next as NextFunction)
    expect(state.update).toHaveBeenCalledWith('vision', { idealLife: 'Нове', noLongerNormal: 'Старе', pointB: 'Мета' })
    expect(status).toHaveBeenCalledWith(200)
    expect(json).toHaveBeenCalledWith(saved)
    expect(next).not.toHaveBeenCalled()
  })
})
