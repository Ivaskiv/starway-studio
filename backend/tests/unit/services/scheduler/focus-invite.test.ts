import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  user: { findMany: vi.fn() }, zoomSession: { findFirst: vi.fn() },
}))
const sendFocusInvite = vi.hoisted(() => vi.fn())
const hasFocus = vi.hoisted(() => vi.fn())
vi.mock('@/db/client.js', () => ({ prisma: db }))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: { sendFocusInvite } }))
vi.mock('@/modules/subscriptions/payments/focus-access.js', () => ({ hasActiveFocusSubscription: hasFocus }))

import { moveToDaytime } from '@/lib/notifications/daytime.js'
import { buildFocusInvite, focusInviteCron } from '@/services/scheduler/focusInvite.js'

const now = new Date('2027-01-02T10:00:00Z')
const practiceAt = new Date('2027-01-04T17:00:00Z')

describe('invitations are not sent at night', () => {
  it('keeps the daytime and moves the night to 10:00 in Kyiv', () => {
    const at = (value: string) => moveToDaytime(new Date(value)).toISOString()
    expect(at('2027-01-02T12:30:00Z')).toBe('2027-01-02T12:30:00.000Z')
    expect(at('2027-01-02T01:15:00Z')).toBe('2027-01-02T08:00:00.000Z')
    expect(at('2027-01-02T21:40:00Z')).toBe('2027-01-03T08:00:00.000Z')
    expect(at('2027-07-02T19:00:00Z')).toBe('2027-07-03T07:00:00.000Z')
  })
})

describe('weekly FOCUS invitation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.zoomSession.findFirst.mockResolvedValue({ scheduledAt: practiceAt })
    db.user.findMany.mockResolvedValue([{ id: 'a', firstName: 'Ірина', testResultType: 'GOAL' }, { id: 'paid', firstName: 'Оля', testResultType: 'STATE' }])
    hasFocus.mockImplementation(async (id: string) => id === 'paid')
    sendFocusInvite.mockResolvedValue(true)
  })

  it('reaches nobody until the coach approves the text', async () => {
    expect(await focusInviteCron({ now, approved: false })).toBe(0)
    expect(db.user.findMany).not.toHaveBeenCalled()
  })

  it('goes only to people without FOCUS and names the real practice', async () => {
    expect(await focusInviteCron({ now, approved: true })).toBe(1)
    expect(sendFocusInvite.mock.calls.map(call => call[0])).toEqual(['a'])
  })

  it('stays quiet when there is no practice ahead', async () => {
    db.zoomSession.findFirst.mockResolvedValue(null)
    expect(await focusInviteCron({ now, approved: true })).toBe(0)
    expect(sendFocusInvite).not.toHaveBeenCalled()
  })

  it('shows date, Kyiv time and the own result, and leads to the existing buttons', () => {
    const message = buildFocusInvite({ firstName: 'Ірина', resultKey: 'goal', practiceAt })
    expect(message.body).toContain('Ірина, понеділок, 4 січня о 19:00 за Києвом')
    expect(message.body).toContain('ЦІЛЬ')
    expect(message.ctaActions?.map(action => action.url)).toEqual(['show_inside_GOAL', 'open_focus_payment'])
    expect(message.body).not.toMatch(/\bAI\b|ШІ|undefined/)
  })
})
