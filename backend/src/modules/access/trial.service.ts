import { prisma } from '../../db/client.js'
import type { Prisma } from '@starway/db/prisma-client'
import type { AccessUserSnapshot } from './snapshot.service.js'
import { getJournalDayAnchor } from '../daily-cycle/helpers.js'

export type AbsystemEntitlementState =
  | 'DEVELOPER' | 'PAID' | 'LEGACY_ACTIVE' | 'ELIGIBLE'
  | 'TRIAL_ACTIVE' | 'TRIAL_EXPIRED' | 'NOT_ELIGIBLE'

export type AbsystemEntitlement = {
  state: AbsystemEntitlementState
  reason: string
  canStartTrial: boolean
  canAccessDailyCycle: boolean
  canGenerateMicrotasks: boolean
  canGenerateAnalysis: boolean
  trialStartedAt: Date | null
  trialEndsAt: Date | null
  trialDay: number | null
}

function getTrialEndAt(startedAt: Date): Date {
  const day = getJournalDayAnchor(startedAt)
  const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 3)
  let candidate = midnight
  const format = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Kyiv', timeZoneName: 'shortOffset' })
  for (let attempt = 0; attempt < 2; attempt++) {
    const offset = format.formatToParts(new Date(candidate)).find(part => part.type === 'timeZoneName')?.value
    const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(offset ?? '')
    if (!match) throw new Error('invalid_journal_timezone_offset')
    const minutes = (Number(match[2]) * 60 + Number(match[3] ?? 0)) * (match[1] === '+' ? 1 : -1)
    candidate = midnight - minutes * 60_000
  }
  return new Date(candidate)
}

// Journal days are anchored at noon UTC by the existing Kyiv date helper.
// This measures calendar-day boundaries, including DST changes, not 72 hours.
export function resolveAbsystemEntitlement(input: {
  now: Date
  isDeveloper: boolean
  isPaid: boolean
  hasPaidHistory: boolean
  legacyExpiresAt: Date | null
  focusActivatedAt: Date | null
  trialStartedAt: Date | null
  trialEndsAt: Date | null
}): AbsystemEntitlement {
  const { now, trialStartedAt, trialEndsAt } = input
  let state: AbsystemEntitlementState
  let trialDay: number | null = null
  if (input.isDeveloper) state = 'DEVELOPER'
  else if (input.isPaid) state = 'PAID'
  else if (input.legacyExpiresAt && input.legacyExpiresAt > now && !trialStartedAt) state = 'LEGACY_ACTIVE'
  else if (input.hasPaidHistory) state = 'TRIAL_EXPIRED'
  else if (trialStartedAt) {
    const days = Math.floor((getJournalDayAnchor(now).getTime() - getJournalDayAnchor(trialStartedAt).getTime()) / 86_400_000)
    trialDay = Math.max(1, days + 1)
    state = days >= 0 && days < 3 ? 'TRIAL_ACTIVE' : 'TRIAL_EXPIRED'
  } else if (input.focusActivatedAt && now.getTime() >= input.focusActivatedAt.getTime() + 7 * 86_400_000) state = 'ELIGIBLE'
  else state = 'NOT_ELIGIBLE'
  const enabled = state === 'DEVELOPER' || state === 'PAID' || state === 'LEGACY_ACTIVE' || state === 'TRIAL_ACTIVE'
  return {
    state,
    reason: state.toLowerCase(),
    canStartTrial: state === 'ELIGIBLE',
    canAccessDailyCycle: enabled || state === 'ELIGIBLE',
    canGenerateMicrotasks: enabled,
    canGenerateAnalysis: enabled,
    trialStartedAt,
    trialEndsAt: trialStartedAt ? getTrialEndAt(trialStartedAt) : trialEndsAt,
    trialDay,
  }
}

export function hasActiveAbsystemAiEntitlement(
  user: Pick<
    AccessUserSnapshot,
    'absystemAiActive' | 'absystemTrialExpiresAt'
  >,
  now: Date,
) {
  return user.absystemAiActive || (
    !!user.absystemTrialExpiresAt &&
    user.absystemTrialExpiresAt > now
  )
}

export type AbsystemTrialActivationResult =
  | 'ACTIVATED'
  | 'ALREADY_ACTIVE'
  | 'PAID_ACCESS_EXISTS'
  | 'NO_CHANGE'
  | 'USER_NOT_FOUND'

export const LEGACY_FOCUS_GIFT_MANUAL_NOTE = 'Legacy Gift Focus until 20.07.2027'

function addAbsystemTrialDays(attendedAt: Date) {
  return new Date(attendedAt.getTime() + 30 * 24 * 60 * 60 * 1000)
}

export async function resolveLegacyGiftFocus(params: {
  userId: string
  now?: Date
  tx?: Prisma.TransactionClient
}): Promise<{
  isLegacyGift: boolean
  focusExpiresAt: Date | null
}> {
  const { userId, tx } = params
  const now = params.now ?? new Date()
  const db = tx ?? prisma

  const focusSubscription = await db.productSubscription.findFirst({
    where: {
      userId,
      product: {
        code: { equals: 'focus', mode: 'insensitive' },
      },
      status: { in: ['active', 'paid', 'trial'] },
      OR: [
        { expiresAt: null },
        { expiresAt: { gte: now } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    select: {
      expiresAt: true,
      manuallyGrantedBy: true,
      manualGrantNote: true,
    },
  })

  return {
    isLegacyGift: focusSubscription?.manuallyGrantedBy === 'admin_manual'
      && focusSubscription?.manualGrantNote === LEGACY_FOCUS_GIFT_MANUAL_NOTE
      && !!focusSubscription.expiresAt,
    focusExpiresAt: focusSubscription?.expiresAt ?? null,
  }
}

export async function activateAbsystemTrialAfterFirstZoom(params: {
  userId: string
  attendedAt: Date
  tx?: Prisma.TransactionClient
}): Promise<{
  status: AbsystemTrialActivationResult
  startsAt: Date
  expiresAt: Date
}> {
  const { userId, attendedAt, tx } = params
  const db = tx ?? prisma
  const expiresAt = addAbsystemTrialDays(attendedAt)
  const now = new Date()

  const [user, activePaidSubscription] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        absystemAiActive: true,
        absystemTrialExpiresAt: true,
        absystemGrantSource: true,
      },
    }),
    db.productSubscription.findFirst({
      where: {
        userId,
        product: {
          code: { in: ['absystem_ai', 'absystem'] },
        },
        status: { in: ['active', 'paid'] },
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: now } },
        ],
      },
      select: {
        id: true,
        expiresAt: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  if (!user) {
    return {
      status: 'USER_NOT_FOUND',
      startsAt: attendedAt,
      expiresAt,
    }
  }

  if (activePaidSubscription || user.absystemAiActive) {
    return {
      status: 'PAID_ACCESS_EXISTS',
      startsAt: attendedAt,
      expiresAt,
    }
  }

  if (user.absystemTrialExpiresAt) {
    return {
      status: user.absystemTrialExpiresAt > now ? 'ALREADY_ACTIVE' : 'NO_CHANGE',
      startsAt: attendedAt,
      expiresAt: user.absystemTrialExpiresAt,
    }
  }

  await db.user.update({
    where: { id: userId },
    data: {
      absystemAiActive: false,
      absystemTrialExpiresAt: expiresAt,
      absystemGrantSource: 'post_zoom',
    },
  })

  return {
    status: 'ACTIVATED',
    startsAt: attendedAt,
    expiresAt,
  }
}
