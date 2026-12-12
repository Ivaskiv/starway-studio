import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ find: vi.fn(), pdf: vi.fn(), ai: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { userBalanceEntry: { findFirst: state.find } } }))
vi.mock('@/modules/wheel/pdf.js', () => ({ createWheelPDF: state.pdf }))
vi.mock('@/modules/wheel/ai.js', () => ({ generateWheelInsights: state.ai }))

describe('Wheel PDF owner isolation', () => {
  it('does not generate a PDF when the requested record belongs to someone else', async () => {
    const { generateWheelPDFHandler } = await import('@/modules/wheel/controller.js')
    state.find.mockResolvedValue(null)
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await generateWheelPDFHandler({ user: { id: 'owner-a' }, params: { id: 'other-wheel' } } as any, res)
    expect(state.find).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'other-wheel', userId: 'owner-a' } }))
    expect(res.status).toHaveBeenCalledWith(404)
    expect(state.ai).not.toHaveBeenCalled()
    expect(state.pdf).not.toHaveBeenCalled()
  })
})
