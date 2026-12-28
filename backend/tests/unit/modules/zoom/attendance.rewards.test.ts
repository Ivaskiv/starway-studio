import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  const state = { attendee: null as any, session: null as any, timezone: null as string | null, award: null as any }
  const tx = {
    $queryRaw: vi.fn(),
    zoomSession: {
      findUnique: vi.fn(async () => state.session),
      update: vi.fn(async ({ data }: any) => { state.session = { ...state.session, postSessionReport: data.postSessionReport }; return state.session }),
    },
    zoomSessionAttendee: {
      findUnique: vi.fn(async () => state.attendee),
      update: vi.fn(async ({ data }: any) => { state.attendee = { ...state.attendee, ...data }; return state.attendee }),
    },
    notificationPreference: { findUnique: vi.fn(async () => (state.timezone ? { timezone: state.timezone } : null)) },
  }
  return {
    state, tx,
    grantReward: vi.fn(async () => ({ granted: true })),
    applyRewardInTransaction: vi.fn(async () => ({})),
    prisma: {
      $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx),
      zoomSessionAttendee: { findUnique: vi.fn(async () => state.attendee) },
      notificationPreference: { findUnique: vi.fn(async () => (state.timezone ? { timezone: state.timezone } : null)) },
      gamificationAward: { findUnique: vi.fn(async () => state.award) },
    },
  }
})

vi.mock('../../../../src/db/client.js', () => ({ prisma: m.prisma }))
vi.mock('../../../../src/modules/gamification/service.js', () => ({ grantReward: m.grantReward, applyRewardInTransaction: m.applyRewardInTransaction }))

import { correctAttendance, localDay, rewardVerifiedAttendance } from '../../../../src/modules/zoom/attendance/zoom.attendance.rewards.js'

const owner = { userId: 'coach', role: 'EXPERT', expertId: 'e1' }
const group = { type: 'GROUP', requests: [], scheduledAt: new Date('2026-12-29T03:00:00Z'), expertId: 'e1', postSessionReport: null }

beforeEach(() => {
  vi.clearAllMocks()
  m.state.session = { ...group }
  m.state.attendee = { id: 'a1', sessionId: 's1', userId: 'u1', attended: true, session: group }
  m.state.timezone = null
  m.state.award = null
})

describe('group practice points', () => {
  it('gives 20 points for a confirmed attendance, once per session, at most two practices per day', async () => {
    expect(await rewardVerifiedAttendance('s1', 'u1')).toBe('granted')
    expect(m.grantReward).toHaveBeenCalledWith('u1', { xp: 20 }, { awardKey: 'practice:2026-12-29:s1', limit: { prefix: 'practice:2026-12-29:', max: 2 } })
  })

  it('gives nothing when the attendance is not confirmed', async () => {
    m.state.attendee = { ...m.state.attendee, attended: false }
    expect(await rewardVerifiedAttendance('s1', 'u1')).toBe('skipped')
    expect(m.grantReward).not.toHaveBeenCalled()
  })

  it('uses the local day of the user, not the server day', async () => {
    m.state.timezone = 'America/New_York'
    await rewardVerifiedAttendance('s1', 'u1')
    expect(m.grantReward.mock.calls[0][2]).toMatchObject({ awardKey: 'practice:2026-12-28:s1' })
    expect(localDay(new Date('2026-12-29T03:00:00Z'), 'bad/zone')).toBe('2026-12-29')
  })

  it('reports a repeated event as skipped', async () => {
    m.grantReward.mockResolvedValueOnce({ granted: false })
    expect(await rewardVerifiedAttendance('s1', 'u1')).toBe('skipped')
  })
})

describe('individual session', () => {
  it('gives 0 points and only a journal badge', async () => {
    const individual = { ...group, type: 'INDIVIDUAL' }
    m.state.attendee = { ...m.state.attendee, session: individual }
    await rewardVerifiedAttendance('s1', 'u1')
    expect(m.grantReward).toHaveBeenCalledWith('u1', { xp: 0 }, { awardKey: 'individual:2026-12-29:s1' })
  })
})

describe('attendance correction', () => {
  const base = { sessionId: 's1', userId: 'u1', attended: false, note: 'Був поза Zoom', actor: owner }

  it('requires the owner expert or an admin', async () => {
    await expect(correctAttendance({ ...base, actor: { userId: 'x', role: 'USER', expertId: null } })).rejects.toThrow('FORBIDDEN')
    await expect(correctAttendance({ ...base, actor: { userId: 'x', role: 'EXPERT', expertId: 'other' } })).rejects.toThrow('FORBIDDEN')
    await expect(correctAttendance({ ...base, actor: { userId: 'a', role: 'ADMIN' } })).resolves.toMatchObject({ changed: true })
  })

  it('requires a note', async () => {
    await expect(correctAttendance({ ...base, note: '  ' })).rejects.toThrow('NOTE_REQUIRED')
  })

  it('stores the correction history and reverses the practice points without erasing the original row', async () => {
    m.state.award = { xp: 20 }
    const result = await correctAttendance(base)
    expect(result.changed).toBe(true)
    const log = (m.state.session.postSessionReport as { attendanceCorrections: Array<Record<string, unknown>> }).attendanceCorrections
    expect(log).toHaveLength(1)
    expect(log[0]).toMatchObject({ userId: 'u1', from: true, to: false, note: 'Був поза Zoom', actorId: 'coach' })
    expect(m.applyRewardInTransaction).toHaveBeenCalledWith(expect.anything(), 'u1', { xp: -20 }, { awardKey: 'practice-revoke:2026-12-29:s1' })
  })

  it('does not create a second entry or a second reversal for the same correction', async () => {
    m.state.award = { xp: 20 }
    await correctAttendance(base)
    const again = await correctAttendance(base)
    expect(again).toEqual({ changed: false, entry: null })
    expect((m.state.session.postSessionReport as { attendanceCorrections: unknown[] }).attendanceCorrections).toHaveLength(1)
    expect(m.applyRewardInTransaction).toHaveBeenCalledTimes(1)
  })

  it('grants the points when a missed attendance is confirmed by the coach', async () => {
    m.state.attendee = { ...m.state.attendee, attended: false }
    const confirmed = { ...base, attended: true }
    m.prisma.zoomSessionAttendee.findUnique.mockImplementationOnce(async () => ({ ...m.state.attendee, attended: true, session: group }) as never)
    await correctAttendance(confirmed)
    expect(m.grantReward).toHaveBeenCalledWith('u1', { xp: 20 }, expect.objectContaining({ awardKey: 'practice:2026-12-29:s1' }))
  })
})
