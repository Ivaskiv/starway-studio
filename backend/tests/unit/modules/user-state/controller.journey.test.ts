import { beforeEach, describe, expect, it, vi } from 'vitest'

const userFindUnique = vi.fn()
const productSubscriptionFindMany = vi.fn()
const courseEnrollmentFindMany = vi.fn()
const zoomSessionAttendeeFindMany = vi.fn()
const eventFindFirst = vi.fn()
const getUserAccessState = vi.fn()

vi.mock('@/db/client.js', () => ({
  prisma: {
    user: { findUnique: (...args: unknown[]) => userFindUnique(...args) },
    productSubscription: { findMany: (...args: unknown[]) => productSubscriptionFindMany(...args) },
    courseEnrollment: { findMany: (...args: unknown[]) => courseEnrollmentFindMany(...args) },
    zoomSessionAttendee: { findMany: (...args: unknown[]) => zoomSessionAttendeeFindMany(...args) },
    event: { findFirst: (...args: unknown[]) => eventFindFirst(...args) },
  },
}))

vi.mock('@/modules/subscriptions/payments/focus-access.js', () => ({
  getUserAccessState: (...args: unknown[]) => getUserAccessState(...args),
}))

vi.mock('@/products/ab-system/telegram/progress.js', () => ({
  getSettingsObject: (value: unknown) => value ?? {},
  getUiSettings: (value: unknown) => value ?? {},
  getAbTestProgressFromUiSettings: () => ({ result_key: 'state' }),
}))

vi.mock('@/products/ab-system/content/abTest.results.js', () => ({
  getAbTestResultDefinition: () => ({ title: 'СТАН', msg1: 'Збережене пояснення результату.' }),
  interpolateFirstName: (value: string) => value,
}))

describe('GET /api/user-journey read model', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userFindUnique.mockResolvedValue({
      lifecycleState: 'TEST_DONE',
      testResultType: 'state',
      testStartedAt: new Date('2026-10-12T16:28:00.000Z'),
      testCompletedAt: new Date('2026-10-12T16:41:00.000Z'),
      telegramLinkedAt: new Date('2026-10-12T16:20:00.000Z'),
      settings: {},
    })
    getUserAccessState.mockResolvedValue({ hasFocus: false, isActive: false })
    productSubscriptionFindMany.mockResolvedValue([])
    courseEnrollmentFindMany.mockResolvedValue([])
    zoomSessionAttendeeFindMany.mockResolvedValue([])
    eventFindFirst.mockResolvedValue(null)
  })

  it('uses only the authenticated owner, preserves saved result, and never writes history', async () => {
    const { getUserJourney } = await import('@/modules/user-state/controller.ts')
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as any

    await getUserJourney({ user: { id: 'owner' }, query: { userId: 'other-user' } } as any, res)

    expect(userFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'owner' } }))
    expect(productSubscriptionFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'owner' } }))
    expect(eventFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId: 'owner' }) }))
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      current: expect.objectContaining({ result: { title: 'СТАН', explanation: 'Збережене пояснення результату.' } }),
      nextAction: { label: 'ОБРАТИ ФОРМАТ У ФОКУСІ', href: '/miniapp/profile?panel=subscription' },
      missingInstagramFirstTouch: true,
      history: expect.arrayContaining([
        expect.objectContaining({ title: 'Реєстрація у Telegram' }),
        expect.objectContaining({ title: 'Тест 8Q завершено' }),
      ]),
    }))
  })

  it('rejects an unauthenticated request before any read', async () => {
    const { getUserJourney } = await import('@/modules/user-state/controller.ts')
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as any

    await getUserJourney({} as any, res)

    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith({ error: 'unauthorized' })
    expect(userFindUnique).not.toHaveBeenCalled()
  })
})
