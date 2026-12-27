import type { Response } from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ applyReward: vi.fn() }))

vi.mock('../../../../src/modules/gamification/service.ts', () => ({
  getProfile: vi.fn(),
  getStreakSummary: vi.fn(),
  getSummary: vi.fn(),
  applyReward: mocks.applyReward,
}))
vi.mock('../../../../src/modules/events/service.ts', () => ({ trackEvent: vi.fn() }))
vi.mock('../../../../src/modules/telegram-mentor/handlers/start.ts', () => ({ resolveUserState: vi.fn() }))

import { postEventHandler } from '../../../../src/modules/gamification/controller.ts'

function createResponse() {
  const res = { status: vi.fn(), json: vi.fn() }
  res.status.mockReturnValue(res)
  res.json.mockReturnValue(res)
  return res
}

describe('gamification events endpoint', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each(['DAILY_COMPLETED', 'AI_MESSAGE_SENT', 'TASK_COMPLETED'])('never grants a reward for a client-sent %s', (event) => {
    const res = createResponse()
    postEventHandler({ user: { id: 'u1' }, body: { event } } as never, res as unknown as Response)
    expect(res.status).toHaveBeenCalledWith(410)
    expect(res.json).toHaveBeenCalledWith({ error: 'gamification_events_server_side_only' })
    expect(mocks.applyReward).not.toHaveBeenCalled()
  })

  it('keeps rejecting unauthenticated callers with 401', () => {
    const res = createResponse()
    postEventHandler({ body: { event: 'DAILY_COMPLETED' } } as never, res as unknown as Response)
    expect(res.status).toHaveBeenCalledWith(401)
  })
})
