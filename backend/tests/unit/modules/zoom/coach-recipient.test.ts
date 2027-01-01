import { afterEach, describe, expect, it, vi } from 'vitest'

const findFirst = vi.hoisted(() => vi.fn())
vi.mock('../../../../src/db/client.js', () => ({ prisma: { user: { findFirst } } }))

import { resolveCoachChatId } from '../../../../src/modules/zoom/shared/zoom.coach-recipient.js'

afterEach(() => { vi.unstubAllEnvs(); findFirst.mockReset() })

describe('coach message recipient', () => {
  it('uses the configured coach chat first', async () => {
    vi.stubEnv('TEST_COACH_MENTOR_TELEGRAM_ID', '33')
    expect(await resolveCoachChatId('expert')).toBe('33')
    expect(findFirst).not.toHaveBeenCalled()
  })

  it('falls back only to staff of the expert, never to a client', async () => {
    vi.stubEnv('TEST_COACH_MENTOR_TELEGRAM_ID', '')
    findFirst.mockResolvedValue({ telegramChatId: null, telegramLinks: [{ chatId: '44' }] })
    expect(await resolveCoachChatId('expert')).toBe('44')
    expect(findFirst.mock.calls[0]?.[0].where).toMatchObject({ expertId: 'expert', role: { in: ['EXPERT', 'SUPERADMIN'] } })
  })
})
