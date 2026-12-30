import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockUserFindUnique = vi.fn()
const mockProductSubscriptionFindFirst = vi.fn()
const mockProductSubscriptionFindMany = vi.fn()
const mockZoomSessionAttendeeFindFirst = vi.fn()

vi.mock('@/db/client.js', () => ({
  prisma: {
    user: {
      findUnique: (...args: unknown[]) => mockUserFindUnique(...args),
    },
    productSubscription: {
      findFirst: (...args: unknown[]) => mockProductSubscriptionFindFirst(...args),
      findMany: (...args: unknown[]) => mockProductSubscriptionFindMany(...args),
    },
    zoomSessionAttendee: {
      findFirst: (...args: unknown[]) => mockZoomSessionAttendeeFindFirst(...args),
    },
  },
}))

import { getUserAccessState } from '@/modules/subscriptions/payments/focus-access.js'

describe('getUserAccessState', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-02T12:00:00.000Z'))
    vi.clearAllMocks()
    mockUserFindUnique.mockResolvedValue({
      id: 'user-1',
      telegramUserId: '100',
      telegramChatId: '100',
      testCompletedAt: null,
      deletedAt: null,
    })
    mockProductSubscriptionFindMany.mockResolvedValue([])
    mockZoomSessionAttendeeFindFirst.mockResolvedValue(null)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('prefers an older active subscription over a newer cancelled one', async () => {
    const activeRow = {
      status: 'active',
      paidAt: new Date('2026-07-01T00:00:00.000Z'),
      expiresAt: new Date('2026-08-20T00:00:00.000Z'),
      trialEndsAt: null,
      product: { code: 'focus' },
    }

    mockProductSubscriptionFindFirst
      .mockResolvedValueOnce(activeRow)
    mockProductSubscriptionFindMany.mockResolvedValue([
      {
        status: 'cancelled',
        paidAt: new Date('2026-07-10T00:00:00.000Z'),
        expiresAt: new Date('2026-07-15T00:00:00.000Z'),
        trialEndsAt: null,
        product: { code: 'focus' },
      },
      activeRow,
    ])

    const result = await getUserAccessState('user-1')

    expect(result).toMatchObject({
      state: 'FOCUS_ACTIVE',
      isActive: true,
      hasFocus: true,
      expiresAt: new Date('2026-08-20T00:00:00.000Z'),
    })
    expect(mockProductSubscriptionFindFirst).toHaveBeenCalledTimes(3)
  })

  it('falls back to the latest subscription when no active row exists', async () => {
    mockProductSubscriptionFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        status: 'cancelled',
        paidAt: null,
        expiresAt: new Date('2026-07-15T00:00:00.000Z'),
        trialEndsAt: null,
        product: { code: 'focus' },
      })

    const result = await getUserAccessState('user-1')

    expect(result).toMatchObject({
      state: 'NO_ACCESS',
      isActive: false,
      hasFocus: false,
      expiresAt: new Date('2026-07-15T00:00:00.000Z'),
    })
    expect(mockProductSubscriptionFindFirst).toHaveBeenCalledTimes(3)
  })

  it('keeps FOCUS access for a super admin without any subscription row', async () => {
    mockUserFindUnique.mockResolvedValue({
      id: 'admin-1',
      telegramUserId: '1',
      telegramChatId: '1',
      role: 'SUPERADMIN',
      testCompletedAt: null,
      deletedAt: null,
    })
    mockProductSubscriptionFindFirst.mockResolvedValue(null)

    await expect(getUserAccessState('admin-1')).resolves.toMatchObject({ state: 'FOCUS_ACTIVE', hasFocus: true, isActive: true })
  })

  it('does not extend permanent FOCUS access to a deleted super admin or a regular user', async () => {
    mockProductSubscriptionFindFirst.mockResolvedValue(null)
    mockUserFindUnique.mockResolvedValue({ id: 'a', telegramUserId: '1', telegramChatId: '1', role: 'SUPERADMIN', testCompletedAt: null, deletedAt: new Date('2026-07-01T00:00:00.000Z') })
    await expect(getUserAccessState('a')).resolves.toMatchObject({ state: 'NO_ACCESS', hasFocus: false })
    mockUserFindUnique.mockResolvedValue({ id: 'b', telegramUserId: '1', telegramChatId: '1', role: 'USER', testCompletedAt: null, deletedAt: null })
    await expect(getUserAccessState('b')).resolves.toMatchObject({ state: 'NO_ACCESS', hasFocus: false })
  })

  it('returns NO_ACCESS when there are no subscriptions', async () => {
    mockProductSubscriptionFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)

    const result = await getUserAccessState('user-1')

    expect(result).toEqual({
      state: 'NO_ACCESS',
      isActive: false,
      hasFocus: false,
      expiresAt: null,
    })
  })

  it('grants FREE_WEEK1 to a completed-test user without paid access or attended zoom', async () => {
    mockUserFindUnique.mockResolvedValue({
      id: 'user-1',
      telegramUserId: '100',
      telegramChatId: '100',
      testCompletedAt: new Date('2026-08-01T10:00:00.000Z'),
      deletedAt: null,
    })
    mockProductSubscriptionFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)

    const result = await getUserAccessState('user-1')

    expect(result).toEqual({
      state: 'FREE_WEEK1',
      isActive: true,
      hasFocus: false,
      expiresAt: new Date('2026-08-08T10:00:00.000Z'),
    })
  })

  it('does not grant FREE_WEEK1 after the first attended zoom', async () => {
    mockUserFindUnique.mockResolvedValue({
      id: 'user-1',
      telegramUserId: '100',
      telegramChatId: '100',
      testCompletedAt: new Date('2026-08-01T10:00:00.000Z'),
      deletedAt: null,
    })
    mockProductSubscriptionFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
    mockZoomSessionAttendeeFindFirst.mockResolvedValue({ id: 'att-1' })

    const result = await getUserAccessState('user-1')

    expect(result).toEqual({
      state: 'NO_ACCESS',
      isActive: false,
      hasFocus: false,
      expiresAt: null,
    })
  })

  it('treats an active trial as Focus access', async () => {
    mockProductSubscriptionFindFirst.mockResolvedValueOnce({
      status: 'trial',
      paidAt: null,
      expiresAt: null,
      trialEndsAt: new Date('2026-08-05T00:00:00.000Z'),
      product: { code: 'focus' },
    })

    const result = await getUserAccessState('user-1')

    expect(result).toMatchObject({
      state: 'FOCUS_ACTIVE',
      isActive: true,
      hasFocus: true,
      expiresAt: new Date('2026-08-05T00:00:00.000Z'),
    })
  })

  it('treats an active absystem subscription as Focus access for Zoom entitlement', async () => {
    mockProductSubscriptionFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        status: 'active',
        paidAt: new Date('2026-07-20T00:00:00.000Z'),
        expiresAt: new Date('2026-08-20T00:00:00.000Z'),
        trialEndsAt: null,
        product: { code: 'absystem' },
      })
    mockProductSubscriptionFindMany.mockResolvedValue([
      {
        status: 'active',
        paidAt: new Date('2026-07-20T00:00:00.000Z'),
        expiresAt: new Date('2026-08-20T00:00:00.000Z'),
        trialEndsAt: null,
        product: { code: 'absystem' },
      },
    ])

    const result = await getUserAccessState('user-1')

    expect(result).toEqual({
      state: 'FOCUS_ACTIVE',
      isActive: true,
      hasFocus: true,
      expiresAt: new Date('2026-08-20T00:00:00.000Z'),
    })
  })

  it('treats an active trial_zoom entitlement as limited premium Zoom access without full focus', async () => {
    mockProductSubscriptionFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        status: 'trial',
        paidAt: new Date('2026-07-31T12:00:00.000Z'),
        expiresAt: null,
        trialEndsAt: new Date('2026-08-03T20:59:59.999Z'),
        product: { code: 'trial_zoom' },
      })
    mockProductSubscriptionFindMany.mockResolvedValue([
      {
        status: 'trial',
        paidAt: new Date('2026-07-31T12:00:00.000Z'),
        expiresAt: null,
        trialEndsAt: new Date('2026-08-03T20:59:59.999Z'),
        product: { code: 'trial_zoom' },
      },
    ])

    const result = await getUserAccessState('user-1')

    expect(result).toEqual({
      state: 'PREMIUM',
      isActive: false,
      hasFocus: false,
      expiresAt: new Date('2026-08-03T20:59:59.999Z'),
    })
  })
})
