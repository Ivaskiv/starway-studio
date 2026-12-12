import type { Response } from 'express'
import { prisma } from '../../db/client.js'
import type { AuthenticatedRequest } from '../../types/globalTypes.js'
import { trackEvent } from '../events/service.js'
import { getAccessControlState } from '../access/service.js'
import { resolveUserLifecycle, syncLifecycleForUser } from '../flow-control/service.js'
import { getUserFunnelStage } from '../../lib/funnel/getUserFunnelStage.js'
import { getCrossChannelUserState } from './crossChannelState.service.js'
import { getUserAccessState } from '../subscriptions/payments/focus-access.js'
import {
  getAbTestProgressFromUiSettings,
  getSettingsObject,
  getUiSettings,
} from '../../products/ab-system/telegram/progress.js'
import { getAbTestResultDefinition, interpolateFirstName } from '../../products/ab-system/content/abTest.results.js'

const DEFAULT_STATE = 'NEW'
const DEFAULT_STEP = 'LINK_TELEGRAM'

const RESULT_KEYS = new Set(['state', 'goal', 'choice', 'decision', 'action'])

function toResultKey(value: string | null | undefined): 'state' | 'goal' | 'choice' | 'decision' | 'action' | null {
  const normalized = String(value ?? '').trim().toLowerCase()
  return RESULT_KEYS.has(normalized)
    ? normalized as 'state' | 'goal' | 'choice' | 'decision' | 'action'
    : null
}

function lifecycleLabel(value: string | null | undefined): string {
  switch (value) {
    case 'TEST_DONE': return 'Результат тесту збережено'
    case 'FOCUS_PAID': return 'ФОКУС активний'
    case 'ZOOM_MEMBER': return 'Практики Zoom доступні'
    case 'TEST_IN_PROGRESS': return 'Тест триває'
    case 'NEW_USER': return 'Початок шляху'
    default: return 'Твій поточний етап'
  }
}

function activeStatus(status: string | null | undefined): boolean {
  return ['active', 'paid', 'trial'].includes(String(status ?? '').toLowerCase())
}

/**
 * Self-scoped Mini App journey read model.  It deliberately does not accept a
 * user id: the authenticated Telegram/JWT subject is its sole data owner.
 */
export async function getUserJourney(req: AuthenticatedRequest, res: Response) {
  const userId = req.user?.id
  if (!userId) return res.status(401).json({ error: 'unauthorized' })

  const [user, focusAccess, productSubscriptions, courseEnrollments, zoomAttendees, instagramEvent] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        createdAt: true,
        telegramLinkedAt: true,
        lifecycleState: true,
        firstName: true,
        testResultType: true,
        testStartedAt: true,
        testCompletedAt: true,
        settings: true,
      },
    }),
    getUserAccessState(userId),
    prisma.productSubscription.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: {
        status: true,
        createdAt: true,
        paidAt: true,
        trialEndsAt: true,
        expiresAt: true,
        product: { select: { code: true, name: true } },
      },
    }),
    prisma.courseEnrollment.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true, completedAt: true, course: { select: { name: true } } },
    }),
    prisma.zoomSessionAttendee.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: {
        createdAt: true,
        updatedAt: true,
        attended: true,
        session: { select: { topic: true, scheduledAt: true } },
      },
    }),
    prisma.event.findFirst({
      where: {
        userId,
        OR: [
          { source: { contains: 'instagram', mode: 'insensitive' } },
          { type: { contains: 'instagram', mode: 'insensitive' } },
        ],
      },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    }),
  ])

  if (!user) return res.status(404).json({ error: 'user_not_found' })

  const uiSettings = getUiSettings(getSettingsObject(user.settings).ui)
  const testProgress = getAbTestProgressFromUiSettings(uiSettings)
  const resultKey = toResultKey(user.testResultType ?? testProgress.result_key)
  const result = resultKey ? getAbTestResultDefinition(resultKey) : null
  const hasAbsystem = productSubscriptions.some((item) =>
    activeStatus(item.status) && ['absystem', 'absystem_ai'].includes(item.product.code.toLowerCase()),
  )
  const activeCourses = courseEnrollments.filter((item) => !item.completedAt)
  const history = [
    instagramEvent
      ? { type: 'instagram', title: 'Перший перехід з Instagram', at: instagramEvent.createdAt.toISOString() }
      : null,
    user.telegramLinkedAt
      ? { type: 'telegram', title: 'Реєстрація у Telegram', at: user.telegramLinkedAt.toISOString() }
      : null,
    user.testStartedAt
      ? { type: 'test_started', title: 'Тест 8Q розпочато', at: user.testStartedAt.toISOString() }
      : null,
    user.testCompletedAt
      ? { type: 'test_completed', title: 'Тест 8Q завершено', at: user.testCompletedAt.toISOString() }
      : null,
    result && user.testCompletedAt
      ? { type: 'result', title: `Результат: ${result.title}`, at: user.testCompletedAt.toISOString() }
      : null,
    ...productSubscriptions.flatMap((item) => {
      const code = item.product.code.toLowerCase()
      if (!['focus', 'absystem', 'absystem_ai'].includes(code) || !activeStatus(item.status)) return []
      return [{
        type: code === 'focus' ? 'focus' : 'absystem',
        title: code === 'focus' ? 'ФОКУС активовано' : 'ABSystem активовано',
        at: (item.paidAt ?? item.createdAt).toISOString(),
      }]
    }),
    ...courseEnrollments.flatMap((item) => [
      { type: 'course', title: `Відкрито матеріал: ${item.course.name}`, at: item.createdAt.toISOString() },
      ...(item.completedAt
        ? [{ type: 'course_completed', title: `Матеріал завершено: ${item.course.name}`, at: item.completedAt.toISOString() }]
        : []),
    ]),
    ...zoomAttendees.flatMap((item) => [
      { type: 'zoom_booking', title: `Запис на Zoom: ${item.session.topic}`, at: item.createdAt.toISOString() },
      ...(item.attended
        ? [{ type: 'zoom_attended', title: `Участь у Zoom підтверджено: ${item.session.topic}`, at: item.updatedAt.toISOString() }]
        : []),
    ]),
  ].filter((item): item is { type: string; title: string; at: string } => Boolean(item))
    .sort((left, right) => left.at.localeCompare(right.at))

  const nextAction = !focusAccess.hasFocus && result
    ? { label: 'ОБРАТИ ФОРМАТ У ФОКУСІ', href: '/miniapp/profile?panel=subscription' }
    : focusAccess.hasFocus
      ? { label: 'ВІДКРИТИ КАЛЕНДАР', href: '/miniapp/zoom-calendar?zoomRole=user' }
      : null

  return res.json({
    current: {
      lifecycle: lifecycleLabel(user.lifecycleState),
      result: result
        ? { title: result.title, explanation: interpolateFirstName(result.msg1, user.firstName).replace(/\*\*/g, '') }
        : null,
    },
    nextAction,
    history,
    missingInstagramFirstTouch: !instagramEvent,
    access: {
      focus: focusAccess.hasFocus ? 'активний' : 'не активний',
      absystem: hasAbsystem ? 'активний' : 'не активний',
      zoom: zoomAttendees.length > 0
        ? `записів: ${zoomAttendees.length}`
        : focusAccess.isActive ? 'доступний' : 'доступ не зафіксовано',
      materials: activeCourses.length > 0
        ? `доступно: ${activeCourses.length}`
        : courseEnrollments.length > 0 ? 'завершено' : 'доступ не зафіксовано',
    },
  })
}

export async function getUserState(req: AuthenticatedRequest, res: Response) {
  const userId = req.user?.id

  if (!userId) {
    return res.status(401).json({ error: 'unauthorized' })
  }

  const [user, accessControl, crossChannelState] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        currentState: true,
        currentStep: true,
      },
    }),
    getAccessControlState(userId),
    getCrossChannelUserState(userId),
  ])

  if (!user) {
    return res.status(404).json({ error: 'user_not_found' })
  }

  await syncLifecycleForUser(userId).catch(() => null)
  const lifecycle = await resolveUserLifecycle(userId)
  const funnelStage = await getUserFunnelStage(userId)
  const state = lifecycle.state === 'trial'
    ? (user.currentState ?? 'TRIAL_DAY_1')
    : lifecycle.state === 'paid'
      ? 'ACTIVE'
      : lifecycle.state === 'expired'
        ? 'INACTIVE'
        : (user.currentState ?? DEFAULT_STATE)
  const step = lifecycle.state === 'trial' || lifecycle.state === 'paid'
    ? 'START_FLOW'
    : lifecycle.state === 'expired'
      ? 'PAYWALL'
      : (user.currentStep ?? DEFAULT_STEP)
  await trackEvent({
    userId,
    type: 'web_user_state_viewed',
    source: 'web',
    state,
    payload: {
      step,
    },
  })

  return res.json({
    state,
    step,
    currentState: lifecycle.state,
    currentStep: lifecycle.currentStep,
    funnelStage,
    subscriptionStatus: lifecycle.subscriptionStatus,
    accessControl,
    lifecycle,
    crossChannelState,
  })
}
