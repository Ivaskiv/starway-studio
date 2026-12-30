import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isAllowed: vi.fn(),
  resolveDecision: vi.fn(),
  renderTelegram: vi.fn(),
}))

vi.mock('../../../../../../src/modules/flow-control/service.js', () => ({ isNotificationAllowedForUser: mocks.isAllowed }))
vi.mock('../../../../../../src/core/decision/decision.resolver.js', () => ({ resolveDecision: mocks.resolveDecision }))
vi.mock('../../../../../../src/modules/telegram-mentor/renderers/decisionTelegram.js', () => ({ renderTelegram: mocks.renderTelegram }))

import { renderDecisionUnlessDailySessionOpen } from '../../../../../../src/modules/telegram-mentor/services/delivery/decision-transport.js'

const ctx = { state: { userId: 'u1' }, from: { first_name: 'Vira' } } as never

describe('daily session opens for the same users who get its reminder', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolveDecision.mockResolvedValue({ decision: { nextAction: 'winback' } })
  })

  it('opens the session without the decision engine when the reminder is allowed', async () => {
    mocks.isAllowed.mockResolvedValue(true)
    expect(await renderDecisionUnlessDailySessionOpen(ctx, 'evening')).toBe(false)
    expect(mocks.resolveDecision).not.toHaveBeenCalled()
  })

  it('falls back to the decision engine and renders it when the reminder is not allowed', async () => {
    mocks.isAllowed.mockResolvedValue(false)
    expect(await renderDecisionUnlessDailySessionOpen(ctx, 'morning')).toBe(true)
    expect(mocks.resolveDecision).toHaveBeenCalledWith('u1', 'morning_requested', undefined)
    expect(mocks.renderTelegram).toHaveBeenCalledOnce()
  })
})
