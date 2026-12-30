import { prisma } from '../../../db/client.js'

export const FOCUS_PRODUCT_CODES = ['focus', 'FOCUS'] as const
const FOCUS_INCLUDED_PRODUCT_CODES = ['absystem', 'absystem_ai'] as const
export const EXCHANGE_PRICE = 200

export type UserAccessState = {
  state: 'FOCUS_ACTIVE' | 'TEST_FOCUS_ACTIVE' | 'FREE_WEEK1' | 'PREMIUM' | 'NO_ACCESS'
  isActive: boolean
  hasFocus: boolean
  expiresAt: Date | null
}

export type ZoomExchangeAccessPolicy = {
  state: 'FOCUS_ACTIVE' | 'NO_ACCESS'
  isFree: boolean
  price: number | null
  message: string
  promo: {
    title: string
    body: string
    benefits: string[]
  }
}

// Test access is intentionally separate from real ProductSubscription rows.
export function canSimulateFocus(user: { role: string; deletedAt: Date | null } | null): boolean {
  return process.env.NODE_ENV === 'development'
    && ['true', '1'].includes(process.env.TEST_PAYMENT_ENABLED?.trim() ?? '')
    && user?.role === 'SUPERADMIN' && !user.deletedAt
}

// A super admin always has FOCUS access, even when no subscription row exists or the test one has expired.
export function hasPermanentFocusAccess(user: { role: string; deletedAt: Date | null } | null): boolean {
  return user?.role === 'SUPERADMIN' && !user.deletedAt
}

export const focusSimulationId = (userId: string) => `focus-simulation:${userId}`

export async function getConfiguredFocusProduct() {
  return prisma.product.findFirst({
    where: {
      code: { equals: 'focus', mode: 'insensitive' },
    },
    select: { id: true, code: true },
  })
}

export async function hasActiveFocusSubscription(userId: string): Promise<boolean> {
  const accessState = await getUserAccessState(userId)
  // A simulated calendar entitlement must never become a paid subscription
  // for checkout, lifecycle or customer notification decisions.
  return accessState.state === 'FOCUS_ACTIVE' && accessState.hasFocus
}

export function buildActiveFocusSubscriptionWhere(now: Date): ProductSubscriptionWhere {
  return {
    OR: [
      {
        status: { in: ['active', 'paid'] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      {
        status: 'trial' as const,
        trialEndsAt: { gt: now },
      },
    ],
  }
}

function noAccess(expiresAt: Date | null = null): UserAccessState {
  return {
    state: 'NO_ACCESS',
    isActive: false,
    hasFocus: false,
    expiresAt,
  }
}

function focusActive(expiresAt: Date | null): UserAccessState {
  return {
    state: 'FOCUS_ACTIVE',
    isActive: true,
    hasFocus: true,
    expiresAt,
  }
}

function freeWeekOneActive(expiresAt: Date): UserAccessState {
  return {
    state: 'FREE_WEEK1',
    isActive: true,
    hasFocus: false,
    expiresAt,
  }
}

function trialZoomActive(expiresAt: Date): UserAccessState {
  return {
    state: 'PREMIUM',
    isActive: false,
    hasFocus: false,
    expiresAt,
  }
}

/**
 * Canonical FOCUS entitlement resolver.
 *
 * ProductSubscription is the only source of truth for paid access.
 * User.focusPaid, lifecycleState, funnelStage and the legacy Subscription table
 * are projections only and must never grant or deny access.
 */
export async function getUserAccessState(userId: string): Promise<UserAccessState> {
  const now = new Date()
  const focusIncludedProductFilters = FOCUS_INCLUDED_PRODUCT_CODES.map((code) => ({
    product: {
      code: { equals: code, mode: 'insensitive' as const },
    },
  }))
  const relevantProductFilter = {
    userId,
    OR: [
      {
        product: {
          code: { equals: 'focus', mode: 'insensitive' as const },
        },
      },
      {
        product: {
          code: { equals: 'trial_zoom', mode: 'insensitive' as const },
        },
      },
      ...focusIncludedProductFilters,
    ],
  }
  const focusProductFilter = {
    userId,
    product: {
      code: { equals: 'focus', mode: 'insensitive' as const },
    },
  }
  const trialZoomProductFilter = {
    userId,
    product: {
      code: { equals: 'trial_zoom', mode: 'insensitive' as const },
    },
  }
  const focusIncludedProductFilter = {
    userId,
    AND: [
      {
        OR: focusIncludedProductFilters,
      },
      {
        status: { in: ['active', 'paid'] },
      },
      {
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    ],
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      telegramUserId: true,
      telegramChatId: true,
      role: true,
      testCompletedAt: true,
      deletedAt: true,
    },
  })

  async function resolveFreeWeekOneAccess(): Promise<UserAccessState | null> {
    if (!user?.testCompletedAt || user.deletedAt) {
      return null
    }

    const firstWeekEndsAt = new Date(user.testCompletedAt)
    firstWeekEndsAt.setUTCDate(firstWeekEndsAt.getUTCDate() + 7)

    if (firstWeekEndsAt.getTime() <= now.getTime()) {
      return null
    }

    const attendedZoom = await prisma.zoomSessionAttendee.findFirst({
      where: {
        userId,
        attended: true,
      },
      select: {
        id: true,
      },
    })

    if (attendedZoom) {
      return null
    }

    return freeWeekOneActive(firstWeekEndsAt)
  }

  const activeSubscription = await prisma.productSubscription.findFirst({
    where: {
      ...focusProductFilter,
      ...buildActiveFocusSubscriptionWhere(now),
    },
    select: {
      status: true,
      paidAt: true,
      expiresAt: true,
      trialEndsAt: true,
      product: {
        select: {
          code: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  const activeTrialZoomSubscription = await prisma.productSubscription.findFirst({
    where: {
      ...trialZoomProductFilter,
      status: 'trial',
      trialEndsAt: { gt: now },
    },
    select: {
      status: true,
      paidAt: true,
      expiresAt: true,
      trialEndsAt: true,
      product: {
        select: {
          code: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  const activeIncludedSubscription = await prisma.productSubscription.findFirst({
    where: focusIncludedProductFilter,
    select: {
      status: true,
      paidAt: true,
      expiresAt: true,
      trialEndsAt: true,
      product: {
        select: {
          code: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  const subscription =
    activeSubscription ??
    activeIncludedSubscription ??
    activeTrialZoomSubscription ??
    (await prisma.productSubscription.findFirst({
      where: relevantProductFilter,
      select: {
        status: true,
        paidAt: true,
        expiresAt: true,
        trialEndsAt: true,
        product: {
          select: {
            code: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }))

  const subscriptionRows = await prisma.productSubscription.findMany({
    where: relevantProductFilter,
    select: {
      status: true,
      paidAt: true,
      expiresAt: true,
      trialEndsAt: true,
      product: {
        select: {
          code: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  if (!activeSubscription && !activeIncludedSubscription && canSimulateFocus(user)) {
    const simulation = await prisma.event.findUnique({ where: { id: focusSimulationId(userId) } })
    if (simulation?.userId === userId && simulation.type === 'FOCUS_TEST_ACTIVATION' && simulation.source === 'internal_test') {
      return { state: 'TEST_FOCUS_ACTIVE', isActive: true, hasFocus: true, expiresAt: null }
    }
  }

  if (!activeSubscription && !activeIncludedSubscription && hasPermanentFocusAccess(user)) {
    return focusActive(null)
  }

  const logResult = (result: UserAccessState) => {
    return result
  }

  if (!subscription) {
    const freeWeekOneAccess = await resolveFreeWeekOneAccess()
    return freeWeekOneAccess ? logResult(freeWeekOneAccess) : logResult(noAccess())
  }

  const status = String(subscription.status ?? '').trim().toLowerCase()
  const productCode = String(subscription.product.code ?? '').trim().toLowerCase()
  const productProvidesFocus =
    productCode === 'focus' ||
    FOCUS_INCLUDED_PRODUCT_CODES.includes(productCode as (typeof FOCUS_INCLUDED_PRODUCT_CODES)[number])

  if (status === 'trial') {
    if (!subscription.trialEndsAt) return logResult(noAccess())
    if (productCode === 'trial_zoom') {
      return logResult(
        subscription.trialEndsAt.getTime() > now.getTime()
          ? trialZoomActive(subscription.trialEndsAt)
          : noAccess(subscription.trialEndsAt),
      )
    }
    return logResult(
      productCode === 'focus' && subscription.trialEndsAt.getTime() > now.getTime()
        ? focusActive(subscription.trialEndsAt)
        : noAccess(subscription.trialEndsAt),
    )
  }

  if (status !== 'active' && status !== 'paid') {
    const freeWeekOneAccess = await resolveFreeWeekOneAccess()
    return freeWeekOneAccess
      ? logResult(freeWeekOneAccess)
      : logResult(noAccess(subscription.expiresAt ?? null))
  }

  if (subscription.expiresAt && subscription.expiresAt.getTime() <= now.getTime()) {
    const freeWeekOneAccess = await resolveFreeWeekOneAccess()
    return freeWeekOneAccess
      ? logResult(freeWeekOneAccess)
      : logResult(noAccess(subscription.expiresAt))
  }

  return logResult(productProvidesFocus ? focusActive(subscription.expiresAt ?? null) : noAccess(subscription.expiresAt ?? null))
}

export async function getZoomExchangeAccessPolicy(userId: string): Promise<ZoomExchangeAccessPolicy> {
  const access = await getUserAccessState(userId)
  const promo = {
    title: 'Ти можеш зробити це безкоштовно у ФОКУС',
    body: 'І отримати:',
    benefits: [
      'всі Zoom-практики',
      'нагадування',
      'підтримку',
    ],
  }

  if (access.state === 'FOCUS_ACTIVE') {
    return {
      state: access.state,
      isFree: true,
      price: null,
      message: 'Обмін доступний безкоштовно для учасників ФОКУС',
      promo,
    }
  }

  return {
    state: 'NO_ACCESS',
    isFree: false,
    price: EXCHANGE_PRICE,
    message: 'Обмін доступний для учасників ФОКУС або за оплату',
    promo,
  }
}
type ProductSubscriptionWhere = NonNullable<Parameters<typeof prisma.productSubscription.findFirst>[0]>['where']
