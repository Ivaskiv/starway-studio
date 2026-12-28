import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  rows: [] as any[],
  trackEvent: vi.fn(async () => undefined),
  grantReward: vi.fn(async () => ({ granted: true })),
  prisma: {
    zoomSessionAttendee: { findMany: vi.fn() },
    zoomSession: { findUnique: vi.fn(async () => ({ scheduledAt: new Date('2026-12-28T10:00:00Z') })) },
    notificationPreference: { findUnique: vi.fn(async () => null) },
  },
}))

vi.mock('../../../../src/db/client.js', () => ({ prisma: m.prisma }))
vi.mock('../../../../src/modules/events/service.js', () => ({ trackEvent: m.trackEvent }))
vi.mock('../../../../src/modules/gamification/service.js', () => ({ grantReward: m.grantReward, applyRewardInTransaction: vi.fn() }))

import { findConclusionCandidates, savePracticeConclusion } from '../../../../src/modules/zoom/attendance/zoom.practice-conclusion.js'

const row = (id: string, type = 'GROUP') => ({ session: { id, topic: `Тема ${id}`, type, requests: [], scheduledAt: new Date('2026-12-28T10:00:00Z') } })
const now = new Date('2026-12-28T18:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  m.prisma.zoomSessionAttendee.findMany.mockImplementation(async () => m.rows)
  m.rows = [row('s1')]
})

describe('practice conclusion', () => {
  it('offers only attended group practices', async () => {
    m.rows = [row('s1'), row('s2', 'INDIVIDUAL')]
    expect((await findConclusionCandidates('u1', now)).map(item => item.sessionId)).toEqual(['s1'])
  })

  it('stores the text in the audit event and creates one zero-point badge for a linked practice', async () => {
    const result = await savePracticeConclusion({ userId: 'u1', sessionId: 's1', text: '  Мій інсайт  ', now })
    expect(result).toEqual({ linked: true, badgeCreated: true })
    expect(m.trackEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'PRACTICE_CONCLUSION_SAVED', payload: { sessionId: 's1', text: 'Мій інсайт', linked: true } }))
    expect(m.grantReward).toHaveBeenCalledWith('u1', { xp: 0 }, { awardKey: 'conclusion:2026-12-28:s1' })
  })

  it('does not duplicate the badge for a repeated conclusion', async () => {
    m.grantReward.mockResolvedValueOnce({ granted: false })
    expect(await savePracticeConclusion({ userId: 'u1', sessionId: 's1', text: 'ще раз', now })).toEqual({ linked: true, badgeCreated: false })
  })

  it('keeps a conclusion without a practice as a general note without a badge', async () => {
    const result = await savePracticeConclusion({ userId: 'u1', sessionId: null, text: 'загальне', now })
    expect(result).toEqual({ linked: false, badgeCreated: false })
    expect(m.grantReward).not.toHaveBeenCalled()
  })

  it('does not link a practice the user did not attend', async () => {
    m.rows = []
    const result = await savePracticeConclusion({ userId: 'u1', sessionId: 'foreign', text: 'текст', now })
    expect(result.linked).toBe(false)
    expect(m.grantReward).not.toHaveBeenCalled()
  })

  it('rejects an empty conclusion', async () => {
    await expect(savePracticeConclusion({ userId: 'u1', sessionId: 's1', text: '   ', now })).rejects.toThrow('CONCLUSION_EMPTY')
  })
})
