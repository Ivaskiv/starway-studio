import { getCommerceCheckoutUrl, hasPaidIndividualParticipation, isLegacyIndividualSession } from '../../modules/zoom/commerce/zoom.commerce-request.service.js'
import { deliverIndividualPaymentReminder } from '../../modules/zoom/commerce/zoom.commerce-telegram.js'
import { resolveReminderCtaText, resolveReminderCtaUrl, resolveReminderMessageBody } from '../../modules/zoom/notifications/zoom.reminders.content.js'
import { isGroupPracticeRequest } from '../../modules/zoom/shared/zoom.session-selection.js'
import { NotificationChannel, type Prisma, type Notification, NotificationStatus, NotificationType, type NotificationJob, type User, } from '@starway/db/prisma-client'
import { prisma } from '../../db/client.js'
import { trackEvent } from '../../modules/events/service.js'
import { resolveUserState } from '../../modules/telegram-mentor/handlers/start.js'
import { NotificationEvent } from './NotificationEvent.js'
import { notificationDeliveryLayer } from './delivery/NotificationDeliveryLayer.js'
import { replacePreviousTelegramReminders } from './delivery/TelegramReminderReplacer.js'
import { isReplaceableReminderType } from './domain/reminderReplacement.js'
import { buildNotificationData, getNotificationDuplicateWindowStart, isCriticalNotificationTemplate, resolveNotificationTemplateKey, resolveNotificationType, resolveCrossChannelNotificationKey, } from './domain/notificationPolicy.js'
import { notificationPreferenceRepository } from './repositories/NotificationPreferenceRepository.js'
import { notificationJobService } from './services/NotificationJobService.js'
import { isNotificationRoleAllowed } from './domain/notificationRoleRules.js'
import { isNotificationAllowedForUser } from '../../modules/flow-control/service.js'
import { buildNotificationContent, type AbTestFollowupTimerId } from '../../lib/notifications/templates.js'
import { canSendCrossChannelNotification, markCrossChannelNotificationSent, } from '../../modules/user-state/crossChannelState.service.js'
import { buildFlowTimerAnalytics, resolveFlowTimerContext, shouldSkipFlowTimerDelivery, } from '../../core/state-machine/flowTimingFoundation.js'
import { buildRuntimeTelemetry, claimRuntimeJobReplay, } from '../../core/runtime/idempotency.js'
import { FOCUS_DOJIM_TIMER_IDS } from '../../modules/subscriptions/payments/business/types.js'
import { hasActiveFocusSubscription } from '../../modules/subscriptions/payments/focus-access.js'
import type { EventPayload } from './NotificationService.foundation.js'
import { isJsonObject, toJsonObject, asString, asNumber, DAILY_LIMIT, startOfDay, endOfDay, toPersistedJobPayload } from './NotificationService.foundation.js'
import { loadDeliveryUser } from './NotificationService.telegram.js'
import { NotificationServiceBase } from './NotificationService.base.js'
import { deliverOwnerlessGroupReport, deliverUnfinishedGroupReport } from '../scheduler/zoom.js'
import {
  deliverFocusPaymentOnboardingJob,
  isFocusPaymentOnboardingJobPayload,
  resolveFirstConfirmedFocusPayment,
  resolveFocusFirstLeadAt,
} from '../../modules/subscriptions/payments/callback/focus-onboarding.js'

const FOCUS_TO_AI_FIRST_LEAD_CONTEXT = 'focus_weekly_lifecycle'

function hasValidTelegramRecipient(user: Awaited<ReturnType<typeof loadDeliveryUser>>): boolean {
  if (!user) return false

  const destination = user.telegramLinks[0]?.chatId ?? user.telegramChatId ?? user.telegramUserId
  return /^[1-9]\d*$/.test(String(destination ?? '').trim())
}

function hasValidFocusToAiFirstLeadContext(payload: Prisma.JsonObject): boolean {
  return payload.acquisition_context === FOCUS_TO_AI_FIRST_LEAD_CONTEXT
    && typeof payload.first_focus_payment_id === 'string'
    && typeof payload.focus_subscription_id === 'string'
    && typeof payload.first_focus_activation_at === 'string'
    && Number.isFinite(new Date(payload.first_focus_activation_at).getTime())
    && !payload.flow_timer_id && !payload.flowTimerId
    && !payload.zoomCommerceEvent && !payload.kind
}

async function isFocusToAiFirstLeadEligibleAtDelivery(input: {
  userId: string
  user: Awaited<ReturnType<typeof loadDeliveryUser>>
  payload: Prisma.JsonObject
}): Promise<boolean> {
  if (!hasValidTelegramRecipient(input.user) || !hasValidFocusToAiFirstLeadContext(input.payload)) {
    return false
  }

  const now = new Date()
  const identity = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { id: true, deletedAt: true, telegramEnabled: true, role: true, activeRole: true },
  })
  if (!identity || identity.deletedAt || !identity.telegramEnabled ||
      !isNotificationRoleAllowed(NotificationEvent.FOCUS_TO_AI_FIRST_LEAD, identity.role, identity.activeRole)) return false
  const first = await resolveFirstConfirmedFocusPayment(input.userId)
  if (!first?.processedAt || first.id !== input.payload.first_focus_payment_id ||
      first.processedAt.toISOString() !== input.payload.first_focus_activation_at) return false
  const eligibleAt = resolveFocusFirstLeadAt(first.processedAt)
  if (now < eligibleAt) return false
  const activeFocus = await prisma.productSubscription.findFirst({
    where: {
      id: input.payload.focus_subscription_id as string,
      userId: input.userId,
      product: { code: { equals: 'focus', mode: 'insensitive' } },
      status: { in: ['active', 'paid'] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: { id: true },
  })
  if (!activeFocus) return false

  const activePaidAi = await prisma.productSubscription.findFirst({
    where: {
      userId: input.userId,
      product: { code: { in: ['absystem_ai', 'absystem'], mode: 'insensitive' } },
      status: { in: ['active', 'paid'] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: { id: true },
  })

  return !activePaidAi
}

export abstract class NotificationServiceQueue extends NotificationServiceBase {
  async scheduleDailyCycleOnce(event: NotificationEvent.DAILY_MORNING_DUE | NotificationEvent.DAILY_EVENING_DUE, userId: string, runAt: Date, localDate: string, timezone: string): Promise<NotificationJob> {
    const idempotencyKey = `daily-cycle:${userId}:${localDate}:${event}`
    return notificationJobService.enqueueOnce(resolveNotificationType(event), {
      event, userId, payload: { idempotencyKey, dailyDeliveryKey: `${event}:${localDate}`, dailyLocalDate: localDate, dailyTimezone: timezone },
    }, runAt, idempotencyKey)
  }
  async enqueueJob(event: NotificationEvent, userId: string, runAt: Date, payload?: EventPayload): Promise<NotificationJob> {
    const normalizedPayload = toJsonObject(payload)
    const flow = resolveFlowTimerContext({ trigger_event: event, payload: normalizedPayload })
    const runtime = buildRuntimeTelemetry({
      scope: 'notification_job',
      type: event,
      source: 'web',
      userId,
      state: asString(normalizedPayload.lifecycle_stage ?? normalizedPayload.lifecycleStage) ?? null,
      tenantId: asString(normalizedPayload.tenant_id ?? normalizedPayload.tenantId) ?? null,
      requestFingerprint: asString(normalizedPayload.request_fingerprint ?? normalizedPayload.requestFingerprint) ?? null,
      runtimeStage: flow.timer?.source_stage ?? 'notification',
      orchestrationPath: ['notifications', event],
      retryAttempt: asNumber(normalizedPayload.retry_attempt ?? normalizedPayload.retryAttempt) ?? 0,
      replayReason: asString(normalizedPayload.replay_reason ?? normalizedPayload.replayReason) ?? null,
      executionLatencyMs: asNumber(normalizedPayload.execution_latency_ms ?? normalizedPayload.executionLatencyMs) ?? null,
      queueLatencyMs: asNumber(normalizedPayload.queue_latency_ms ?? normalizedPayload.queueLatencyMs) ?? null,
      deliveryLatencyMs: asNumber(normalizedPayload.delivery_latency_ms ?? normalizedPayload.deliveryLatencyMs) ?? null,
      handlerDurationMs: asNumber(normalizedPayload.handler_duration_ms ?? normalizedPayload.handlerDurationMs) ?? null,
      failureClassification: asString(normalizedPayload.failure_classification ?? normalizedPayload.failureClassification) ?? null,
    })

    const replay = await claimRuntimeJobReplay({
      scope: 'notification_job',
      type: resolveNotificationType(event),
      source: 'web',
      userId,
      state: asString(normalizedPayload.lifecycle_stage ?? normalizedPayload.lifecycleStage) ?? null,
      tenantId: asString(normalizedPayload.tenant_id ?? normalizedPayload.tenantId) ?? null,
      requestFingerprint: runtime.request_id,
      payload: {
        ...normalizedPayload,
        runtime,
      } satisfies Prisma.JsonValue,
      ttlMs: Math.max(15 * 60_000, (flow.timer?.delay_ms ?? 0) + 5 * 60_000),
    })

    if (replay.duplicate) {
      const existing = await prisma.notificationJob.findFirst({
        where: {
          type: resolveNotificationType(event),
          createdAt: { gte: new Date(Date.now() - Math.max(15 * 60_000, (flow.timer?.delay_ms ?? 0) + 5 * 60_000)) },
          payload: {
            path: ['runtime', 'idempotency_key'],
            equals: replay.key,
          },
        },
        orderBy: { createdAt: 'desc' },
      }).catch(() => null)

      if (existing) {
        return existing
      }

      return this.buildImmediateJob(event, userId, {
        ...normalizedPayload,
        runtime,
        duplicate: true,
      })
    }

    if (flow.timer) {
      await trackEvent({
        userId,
        type: 'FLOW_TRIGGERED',
        source: 'web',
        state: asString(normalizedPayload.lifecycle_stage ?? normalizedPayload.lifecycleStage) ?? null,
        payload: buildFlowTimerAnalytics({
          timer: flow.timer,
          lifecycleStage: asString(normalizedPayload.lifecycle_stage ?? normalizedPayload.lifecycleStage),
          delayMs: asNumber(normalizedPayload.delay_ms ?? normalizedPayload.delayMs),
        }),
      }).catch(() => undefined)
    }
    return notificationJobService.enqueue(resolveNotificationType(event), {
      event,
      userId,
      payload: {
        ...normalizedPayload,
        ...(flow.timer ? buildFlowTimerAnalytics({
          timer: flow.timer,
          lifecycleStage: asString(normalizedPayload.lifecycle_stage ?? normalizedPayload.lifecycleStage),
          delayMs: asNumber(normalizedPayload.delay_ms ?? normalizedPayload.delayMs),
        }) : {}),
        runtime,
      },
    }, runAt)
  }

  async processJob(job: NotificationJob): Promise<void> {
    const envelope = toJsonObject(job.payload)
    if (envelope.event === 'OPS_OWNERLESS_GROUP_REPORT') {
      const sessionId = asString(toJsonObject(envelope.payload).sessionId)
      if (!sessionId) throw new Error('ownerless_group_report_payload_invalid')
      await deliverOwnerlessGroupReport(sessionId)
      return
    }
    const persisted = toPersistedJobPayload(job.payload)
    const payload = toJsonObject(persisted.payload)
    if (persisted.event === NotificationEvent.COACH_GROUP_REPORT_REMINDER) {
      const sessionId = asString(payload.sessionId)
      const expertId = asString(payload.expertId)
      if (!sessionId || !expertId || !persisted.userId) throw new Error('coach_group_report_payload_invalid')
      await deliverUnfinishedGroupReport({ sessionId, expertId, coachId: persisted.userId })
      return
    }
    if (persisted.event === NotificationEvent.FOCUS_TO_AI_FIRST_LEAD && !hasValidFocusToAiFirstLeadContext(payload)) return
    if (isFocusPaymentOnboardingJobPayload(payload)) {
      await deliverFocusPaymentOnboardingJob(payload)
      return
    }
    if (payload.zoomCommerceEvent === 'PAYMENT_REMINDER_10M') {
      const requestId = asString(payload.zoomCommerceRequestId)
      const expectedDeadline = asString(payload.paymentDeadline)
      if (!requestId || !expectedDeadline) {
        throw new Error('zoom_commerce_payment_reminder_payload_invalid')
      }
      await deliverIndividualPaymentReminder({ requestId, expectedDeadline })
      return
    }
    const zoomTimer = asString(payload.flow_timer_id ?? payload.flowTimerId)
    if (zoomTimer === 'ZOOM_REMINDER_2H' || zoomTimer === 'ZOOM_REMINDER_5M') {
      const sessionId = asString(payload.sessionId ?? payload.session_id)
      const session = sessionId ? await prisma.zoomSession.findUnique({ where: { id: sessionId } }) : null
      if (!session || session.status !== 'SCHEDULED') {
        console.info('[notifications] skipped zoom reminder by session status', {
          sessionId,
          status: session?.status ?? 'MISSING',
          timerId: zoomTimer,
          userId: persisted.userId,
          scheduledAt: asString(payload.scheduledAt) ?? job.runAt.toISOString(),
        })
        return
      }
      if (isLegacyIndividualSession(session)) {
        const requestId = asString(payload.individual_payment_request_id)
        if (requestId) {
          const paymentUrl = await getCommerceCheckoutUrl(requestId, persisted.userId)
          if (!paymentUrl || session.scheduledAt <= new Date()) return
          payload.payment_url = paymentUrl
        } else if (!await hasPaidIndividualParticipation(persisted.userId, session.id)) {
          const coach = session.expertId ? await prisma.user.findFirst({ where: {
            id: persisted.userId, expertId: session.expertId, role: { in: ['EXPERT', 'SUPERADMIN'] }, deletedAt: null,
          }, select: { id: true } }) : null
          if (!coach) return
        }
      }
      if (!payload.individual_payment_request_id) {
        payload.message_body = resolveReminderMessageBody(zoomTimer, session, session.type === 'GROUP' && isGroupPracticeRequest(session.requests))
        payload.cta_text = zoomTimer === 'ZOOM_REMINDER_2H' ? 'ДЕТАЛІ СЕСІЇ' : resolveReminderCtaText(zoomTimer, session)
        payload.cta_url = resolveReminderCtaUrl(zoomTimer, session)
      }
    }
    // Individual checkout reminders are transactional, independent of the FOCUS funnel.
    if (payload.individual_payment_request_id && zoomTimer === 'ZOOM_REMINDER_2H') {
      const user = await loadDeliveryUser(persisted.userId)
      if (!user) throw new Error('notification_user_not_found')
      const message = await this.buildMessage(persisted.event, user, payload)
      const sent = await notificationDeliveryLayer.sendTelegram(user, message)
      await this.createNotification({
        userId: user.id, type: resolveNotificationType(persisted.event),
        title: message.title, body: message.body,
        data: buildNotificationData(persisted.event, payload, message),
        templateKey: zoomTimer, channel: NotificationChannel.TELEGRAM,
        status: sent ? NotificationStatus.SENT : NotificationStatus.FAILED,
        sentAt: sent ? new Date() : null,
      })
      if (!sent) throw new Error('notification_delivery_failed')
      return
    }
    const flow = resolveFlowTimerContext({
      trigger_event: persisted.event,
      timer_id: asString(payload.flow_timer_id ?? payload.flowTimerId) as Parameters<typeof resolveFlowTimerContext>[0]['timer_id'] ?? null,
      payload,
    })
    const isFocusDojim = Boolean(
      flow.timer?.id && FOCUS_DOJIM_TIMER_IDS.includes(flow.timer.id as (typeof FOCUS_DOJIM_TIMER_IDS)[number])
    )
    if (isFocusDojim && persisted.userId) {
      // ProductSubscription is the only source of truth for paid access.
      // User.focusPaid is a projection and is never cleared on expiry.
      const focusStatus = await prisma.user.findUnique({
        where: { id: persisted.userId },
        select: { telegramEnabled: true },
      }).catch(() => null)
      const hasActiveFocus = focusStatus
        ? await hasActiveFocusSubscription(persisted.userId).catch(() => null)
        : null
      // An unknown entitlement skips the sales message instead of sending it.
      if (!focusStatus || hasActiveFocus !== false || !focusStatus.telegramEnabled) {
        console.info('[notifications] skipped focus dojims by payment guard', {
          event: persisted.event,
          userId: persisted.userId,
          hasActiveFocus,
          telegramEnabled: focusStatus?.telegramEnabled ?? null,
          timerId: flow.timer?.id ?? null,
        })
        return
      }
    }
    if (!(await isNotificationAllowedForUser(persisted.event, persisted.userId))) {
      console.info('[notifications] skipped queued job by lifecycle guard', {
        event: persisted.event,
        userId: persisted.userId,
      })
      if (flow.timer) {
        await trackEvent({
          userId: persisted.userId,
          type: 'FLOW_SKIPPED',
          source: 'web',
          state: null,
          payload: buildFlowTimerAnalytics({
            timer: flow.timer,
            reason: 'state_changed',
            currentState: null,
          }),
        }).catch(() => undefined)
      }
      return
    }
    const crossChannelKey = resolveCrossChannelNotificationKey(persisted.event, payload)
    const queuedReminder = typeof payload.idempotencyKey === 'string' && (
      persisted.event === NotificationEvent.DAILY_MORNING_DUE
      || persisted.event === NotificationEvent.DAILY_EVENING_DUE
      || persisted.event === NotificationEvent.SUBSCRIPTION_EXPIRING
    )
    if (!(await canSendCrossChannelNotification(persisted.userId, crossChannelKey))) {
      console.info('[notifications] skipped queued job by cross-channel state', {
        event: persisted.event,
        userId: persisted.userId,
      })
      if (flow.timer) {
        await trackEvent({
          userId: persisted.userId,
          type: 'FLOW_SKIPPED',
          source: 'web',
          state: null,
          payload: buildFlowTimerAnalytics({
            timer: flow.timer,
            reason: 'state_changed',
            currentState: null,
          }),
        }).catch(() => undefined)
      }
      return
    }
    const user = await loadDeliveryUser(persisted.userId)

    if (!user) {
      throw new Error('notification_user_not_found')
    }

    if (persisted.event === NotificationEvent.FOCUS_TO_AI_FIRST_LEAD) {
      if (!(await isFocusToAiFirstLeadEligibleAtDelivery({
        userId: persisted.userId,
        user,
        payload,
      }))) {
        console.info('[notifications] skipped focus-to-ai first lead by delivery guard', {
          userId: persisted.userId,
        })
        return
      }
    }

    const currentState = await resolveUserState(persisted.userId).catch(() => null)
    const flowGuardState =
      persisted.event === NotificationEvent.AB_TEST_FOLLOWUP
        ? asString(
            payload.ab_test_stage ??
            payload.lifecycle_stage ??
            payload.abTestStage ??
            payload.lifecycleStage,
          ) ?? currentState
        : currentState
    const readinessLevel = asString(payload.readiness_level ?? payload.readinessLevel)
      ?? (isJsonObject(payload.behavioral) && isJsonObject(payload.behavioral.readiness)
        ? asString(payload.behavioral.readiness.level)
        : null)
    const paymentSuccessSeen = flow.timer?.id.startsWith('PAYMENT_REMINDER') || flow.timer?.id.startsWith('RESULT_')
      ? Boolean(await prisma.event.findFirst({
          where: {
            userId: persisted.userId,
            type: 'payment_success',
            ...(typeof payload.productId === 'string'
              ? { payload: { path: ['productId'], equals: payload.productId } }
              : {}),
          },
          select: { id: true },
        }).catch(() => null))
      : false
    const zoomAttendanceSeen = flow.timer?.id.startsWith('PLATFORM_INVITE_AFTER_ZOOM') || flow.timer?.id.startsWith('ZOOM_REMINDER')
      ? Boolean(await prisma.event.findFirst({
          where: {
            userId: persisted.userId,
            type: 'ZOOM_ATTENDED',
          },
          select: { id: true },
        }).catch(() => null))
      : false
    const activeUser = Boolean(flowGuardState && !String(flowGuardState).toLowerCase().includes('retention'))

    if (flow.timer) {
      const guard = shouldSkipFlowTimerDelivery({
        currentState: flowGuardState,
        timer: flow.timer,
        payload,
        hasPaymentSuccess: paymentSuccessSeen,
        hasZoomAttendance: zoomAttendanceSeen,
        isActiveUser: activeUser,
        readinessLevel,
      })

      if (!guard.ok) {
        await trackEvent({
          userId: persisted.userId,
          type: 'FLOW_SKIPPED',
          source: 'web',
          state: flowGuardState,
          payload: buildFlowTimerAnalytics({
            timer: flow.timer,
            reason: guard.reason ?? 'state_changed',
            currentState: flowGuardState,
          }),
        }).catch(() => undefined)
        return
      }
    }

    if (await this.shouldSuppressMentorNotification(persisted.event, user.id)) {
      console.info('[notifications] skipped: mentor access inactive', {
        event: persisted.event,
        userId: user.id,
      })
      if (flow.timer) {
        await trackEvent({
          userId: persisted.userId,
          type: 'FLOW_SKIPPED',
          source: 'web',
          state: currentState,
          payload: buildFlowTimerAnalytics({
            timer: flow.timer,
            reason: 'active_user_retention_flow',
            currentState,
          }),
        }).catch(() => undefined)
      }
      return
    }

    const type = resolveNotificationType(persisted.event)
    const templateKey = resolveNotificationTemplateKey(persisted.event, payload)
    const preferences = await notificationPreferenceRepository.ensureForUser(user.id)
    if (queuedReminder && !this.isEventEnabledByPreferences(persisted.event, preferences)) return
    const message = await this.buildMessage(persisted.event, user, payload)
    const dayStart = startOfDay()
    const dayEnd = endOfDay()

    if (persisted.event === NotificationEvent.AI_INACTIVE) {
      const actionableToday = await prisma.notification.findFirst({
        where: {
          userId: user.id,
          channel: NotificationChannel.TELEGRAM,
          createdAt: { gte: dayStart, lt: dayEnd },
          OR: [
            { type: NotificationType.DAILY_MORNING },
            { type: NotificationType.DAILY_EVENING },
            { templateKey: { startsWith: 'session_handoff_' } },
            { templateKey: { startsWith: 'microtask_' } },
            { templateKey: { startsWith: 'task_nudge_' } },
          ],
        },
        select: { id: true },
      })

      if (actionableToday) {
        console.info('[notifications] skipped: AI_INACTIVE conflicts with actionable reminder', {
          userId: user.id,
        })
        return
      }
    }

    const inAppDuplicate = await prisma.notification.findFirst({
      where: {
        userId: user.id,
        channel: NotificationChannel.IN_APP,
        templateKey,
        createdAt: { gte: dayStart, lt: dayEnd },
      },
      orderBy: { createdAt: 'desc' },
    })

    if (!inAppDuplicate) {
      await this.createNotification({
        userId: user.id,
        type,
        title: message.title,
        body: message.body,
        data: buildNotificationData(persisted.event, payload, message),
        templateKey,
        channel: NotificationChannel.IN_APP,
        status: NotificationStatus.SENT,
      })
      await notificationDeliveryLayer.sendInApp(user, message)
      if (!queuedReminder) await markCrossChannelNotificationSent(user.id, crossChannelKey, 'site')
    }

    if (!preferences.telegramEnabled) {
      if (queuedReminder) await markCrossChannelNotificationSent(user.id, crossChannelKey, 'site')
      return
    }

    if (!this.isEventEnabledByPreferences(persisted.event, preferences)) {
      if (queuedReminder) await markCrossChannelNotificationSent(user.id, crossChannelKey, 'site')
      return
    }

    const duplicateWindowStart = getNotificationDuplicateWindowStart(persisted.event)

    const telegramDuplicate = await prisma.notification.findFirst({
      where: {
        userId: user.id,
        channel: NotificationChannel.TELEGRAM,
        templateKey,
        ...(queuedReminder ? { status: NotificationStatus.SENT } : {}),
        createdAt: {
          gte: duplicateWindowStart,
          lt: dayEnd,
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    if (telegramDuplicate) {
      console.info('[notifications] telegram skipped: duplicate', {
        event: persisted.event,
        userId: user.id,
        templateKey,
      })
      if (flow.timer) {
        await trackEvent({
          userId: persisted.userId,
          type: 'FLOW_SKIPPED',
          source: 'web',
          state: currentState,
          payload: buildFlowTimerAnalytics({
            timer: flow.timer,
            reason: 'duplicate_reminder',
            currentState,
          }),
        }).catch(() => undefined)
      }
      return
    }

    if (!isCriticalNotificationTemplate(templateKey)) {
      const todayCount = await prisma.notification.count({
        where: {
          userId: user.id,
          channel: NotificationChannel.TELEGRAM,
          createdAt: { gte: dayStart, lt: dayEnd },
        },
      })
      if (todayCount >= DAILY_LIMIT) {
        console.info('[notifications] telegram skipped: daily limit reached', {
          event: persisted.event,
          userId: user.id,
          templateKey,
          todayCount,
        })
        if (flow.timer) {
          await trackEvent({
            userId: persisted.userId,
            type: 'FLOW_SKIPPED',
            source: 'web',
            state: currentState,
            payload: buildFlowTimerAnalytics({
              timer: flow.timer,
              reason: 'duplicate_reminder',
              currentState,
            }),
          }).catch(() => undefined)
        }
        return
      }
    }

    const flowTimerId = persisted.event === NotificationEvent.AB_TEST_FOLLOWUP
      ? asString(payload?.flow_timer_id ?? payload?.flowTimerId)
      : null
    const replaceable = isReplaceableReminderType(type)
    const deliveredMessageIds: string[] = []
    const sent = persisted.event === NotificationEvent.AB_TEST_FOLLOWUP
      && flowTimerId
      && FOCUS_DOJIM_TIMER_IDS.includes(flowTimerId as (typeof FOCUS_DOJIM_TIMER_IDS)[number])
      ? await this.sendFocusDojimTelegramSequence({
        user,
        message,
        flowTimerId: flowTimerId as AbTestFollowupTimerId,
        payload,
      })
      : replaceable
        ? await notificationDeliveryLayer.sendTelegram(user, message, {
          onDelivered: (receipt) => {
            if (receipt.messageId) deliveredMessageIds.push(receipt.messageId)
          },
        })
        : await notificationDeliveryLayer.sendTelegram(user, message)

    const telegramRecord = await this.createNotification({
      userId: user.id,
      type,
      title: message.title,
      body: message.body,
      data: {
        ...buildNotificationData(persisted.event, payload, message),
        ...(deliveredMessageIds.length ? { telegramMessageIds: deliveredMessageIds } : {}),
      },
      templateKey,
      channel: NotificationChannel.TELEGRAM,
      status: sent ? NotificationStatus.SENT : NotificationStatus.FAILED,
      sentAt: sent ? new Date() : null,
    })

    if (!sent) {
      throw new Error('notification_delivery_failed')
    }

    if (replaceable && telegramRecord?.id) {
      // The new reminder is already delivered; clearing older ones must never fail the job.
      await replacePreviousTelegramReminders({ user, currentNotificationId: telegramRecord.id }).catch((error: unknown) => {
        console.warn('[notifications] previous reminders were not replaced', {
          userId: user.id,
          reason: error instanceof Error ? error.name : 'unknown_error',
        })
      })
    }

    await markCrossChannelNotificationSent(user.id, crossChannelKey, 'telegram')

    if (flow.timer) {
      await trackEvent({
        userId: persisted.userId,
        type: 'FLOW_COMPLETED',
        source: 'web',
        state: currentState,
        payload: buildFlowTimerAnalytics({
          timer: flow.timer,
          resultingEvent: persisted.event,
          resultingTransition: flow.rule?.next_expected_transition ?? null,
        }),
      }).catch(() => undefined)
    }

    console.info('[notifications] telegram sent', {
      event: persisted.event,
      userId: user.id,
      templateKey,
    })
  }
}
