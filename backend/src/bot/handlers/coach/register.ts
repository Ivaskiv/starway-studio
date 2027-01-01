import type { Context, Telegraf } from 'telegraf'

import {
  AI_OPERATOR_ACTIONS,
  isCoachDialogueAwaiting,
  isCoachPostEditingActive,
  runCoachOperatorAction,
  runCoachStartDay,
  submitCoachDialogues,
  submitCoachEditedPost,
} from '../../../modules/ai-operator/operator.service.js'
import {
  notifyUserFocusPaymentIssueDenied,
  sendFocusPaymentSuccessTelegramMessageByOrder,
} from '../../../modules/subscriptions/payments/callback/notifications.js'
import { activateProductSubscription } from '../../../modules/subscriptions/payments/activation.js'
import { handleStart } from '../../../modules/telegram-mentor/handlers/start.js'
import { isProductionRuntime } from '../../../modules/telegram-mentor/runtime/botConfig.js'
import { registerZoomMenuAfterHandlerEnforcement } from '../../../interactive/telegramConsumerStartup.js'
import {
  approveRequest as approveZoomCommerceRequest,
  rejectRequest as rejectZoomCommerceRequest,
} from '../../../modules/zoom/commerce/zoom.commerce-request.service.js'
import { notifyClientRequestRejected } from '../../../modules/zoom/commerce/zoom.cancel-notice.js'
import { notifyAssignedPrivateSession } from '../../../modules/zoom/private/zoom.private-booking.service.js'
import {
  buildIndividualTicketKeyboard,
  buildIndividualTicketText,
  resolveCoachIndividualTicket,
  sendCoachRequestedPaymentReminder,
  type IndividualTicketStatus,
} from '../../../modules/zoom/commerce/zoom.commerce-telegram.js'
import { switchLocalTestPersona } from '../../../scripts/user-sync-test-state.js'
import {
  removeTelegramReplyKeyboard,
  replyWithTelegramMessage,
} from '../../../lib/telegram/messageFormatter.js'
import {
  mayTestReminders,
  replyWithCoachSamples,
  TEST_REMINDERS_COMMAND,
} from '../../../services/notifications/testReminders.js'
import { findWorkingDayOptions, formatProposalDay, proposeWorkingDay } from '../../../modules/zoom/commerce/zoom.day-proposal.js'
import { getKyivDateKey } from '../../../modules/zoom/shared/zoom.session-selection.js'
import { describeTicketError } from './ticketErrors.js'
import { coachBotContent } from '../../content/coachBot.content.js'
import {
  handleCoachAudioCommand,
  handleCoachNotifyCommand,
  handleCoachPaymentsCommand,
  PARTICIPANTS_UPCOMING_CALLBACK,
  handleCoachUsersCommand,
  validateCoachContentCatalog,
} from '../coach-content/index.js'

import { analyticsHandler } from './analytics.js'
import { registerWebMapReplyHandlers } from './web-map-reply.js'
import {
  hoursMenuHandler,
  nextWeekDoneHandler,
  nextWeekMenuHandler,
  nextWeekNoopHandler,
  scheduleMenuHandler,
  scheduleToggleHandler,
  toggleDayHandler,
  toggleHourHandler,
} from './schedule.js'
import {
  checkCoachAccess,
  isStarwayOpsChat,
  resolveCoachAccessProfileByTelegramId,
  resolveLinkedCoachUserByTelegramId,
  resolveCoachUserId,
} from './access.js'
import {
  getCommandPayload,
  withCoachRuntimeProtection,
} from './runtime.js'
import {
  MENU_AGENTS_PATTERN,
  MENU_ANALYTICS_PATTERN,
  MENU_CONDUCT_PATTERN,
  MENU_LIBRARY_PATTERN,
  MENU_NOTIFICATIONS_PATTERN,
  MENU_PAYMENTS_PATTERN,
  MENU_SETTINGS_PATTERN,
  showCoachAgentsMenu,
  showCoachMenu,
  showCoachSettingsBack,
  showCoachSystemMenu,
} from './menu.js'
import {
  activateTrialZoomFromValidatedPayment,
  resolvePaymentAdminTarget,
  verifyFocusPaymentIssue,
} from './payments.js'
import { withRuntimeAdvisoryLock } from '../../../core/runtime/idempotency.js'
import { enqueueRuntimeOutboxItem } from '../../../core/runtime/outbox.js'
import {
  confirmCoachZoomSession,
  showCoachNewZoomPrompt,
} from './zoom.js'
import { registerCoachZoomRescheduleTelegramHandlers } from './reschedule-telegram.js'

const TEST_ROLE_COMMAND_PATTERN = /^\/test-role(?:@\w+)?$/iu
const TEST_ROLE_ACTION_PATTERN = /^coach:test-role:(USER|EXPERT|ADMIN|SUPERADMIN)$/u
const TEST_ROLE_OWNER_ROLE = 'SUPERADMIN'

async function resolveCoachTestRoleOwner(ctx: Parameters<RegisteredHandler>[0]) {
  const telegramUserId = String(ctx.from?.id ?? '').trim()
  if (!telegramUserId) {
    return null
  }

  const linkedUser = await resolveLinkedCoachUserByTelegramId(telegramUserId)
  if (!linkedUser || linkedUser.role !== TEST_ROLE_OWNER_ROLE) {
    return null
  }

  return linkedUser
}

function buildTestRoleReplyMarkup() {
  return {
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'USER', callback_data: 'coach:test-role:USER' },
          { text: 'EXPERT', callback_data: 'coach:test-role:EXPERT' },
        ],
        [
          { text: 'ADMIN', callback_data: 'coach:test-role:ADMIN' },
          { text: 'SUPERADMIN', callback_data: 'coach:test-role:SUPERADMIN' },
        ],
      ],
    },
  }
}

async function showTestRoleMenu(ctx: Parameters<RegisteredHandler>[0]) {
  const linkedUser = await resolveCoachTestRoleOwner(ctx)
  if (!linkedUser) {
    await replyWithTelegramMessage(ctx, 'Тестова роль недоступна для цього акаунта.')
    return
  }

  const currentRole = String(linkedUser.activeRole ?? linkedUser.role).trim() || linkedUser.role
  await replyWithTelegramMessage(ctx, `Test role: ${currentRole}`, buildTestRoleReplyMarkup())
}

async function maybeHandleUserPersonaStart(ctx: Parameters<RegisteredHandler>[0]): Promise<boolean> {
  if (isProductionRuntime()) {
    return false
  }

  const linkedUser = await resolveCoachTestRoleOwner(ctx)
  if (!linkedUser) {
    return false
  }

  if ((linkedUser.activeRole ?? linkedUser.role) !== 'USER') {
    return false
  }

  await removeTelegramReplyKeyboard(ctx)
  await handleStart(ctx)
  return true
}

/** Replaces the buttons and the status on the same card, so it never says "waiting" after a decision. */
async function showIndividualTicketDecision(
  ctx: Context,
  requestId: string,
  status: IndividualTicketStatus,
): Promise<void> {
  const text = await buildIndividualTicketText(requestId, status).catch(() => null)
  const edited = text
    ? await ctx.editMessageText(text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: [] } })
      .then(() => true, () => false)
    : false
  if (!edited) await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => undefined)
}

type RegisteredHandler = (ctx: any) => Promise<unknown> | unknown

async function resolveOpsPaymentIssueMessage(ctx: any, text: string): Promise<boolean> {
  try {
    await ctx.editMessageText(text, { reply_markup: { inline_keyboard: [] } })
    return true
  } catch {
    try {
      await replyWithTelegramMessage(ctx, text)
      return true
    } catch {
      return false
    }
  }
}

export function registerCoachBotHandlers(telegramBot: Telegraf): void {
  validateCoachContentCatalog()

  registerWebMapReplyHandlers(telegramBot)
  registerZoomMenuAfterHandlerEnforcement(telegramBot, { zoomRole: 'coach' })
  registerCoachZoomRescheduleTelegramHandlers(telegramBot)

  telegramBot.use(async (ctx, next) => {
    if (!ctx.message || !('text' in ctx.message)) {
      return next()
    }
    if (!(await checkCoachAccess(ctx))) {
      return next()
    }

    const userId = await resolveCoachUserId(ctx)
    if (!userId) {
      return next()
    }

    const text = String(ctx.message.text ?? '').trim()
    if (!text) {
      return next()
    }

    if (await isCoachPostEditingActive(userId)) {
      const step = await submitCoachEditedPost(userId, text)
      await replyWithTelegramMessage(ctx, step.text, {
        parse_mode: 'HTML',
        ...(step.buttons.length
          ? { reply_markup: { inline_keyboard: step.buttons } }
          : {}),
      })
      return
    }

    if (!(await isCoachDialogueAwaiting(userId))) {
      return next()
    }

    const step = await submitCoachDialogues(userId, text)
    await replyWithTelegramMessage(ctx, step.text, {
      parse_mode: 'HTML',
      ...(step.buttons.length
        ? { reply_markup: { inline_keyboard: step.buttons } }
        : {}),
    })
    return
  })

  telegramBot.start(
    withCoachRuntimeProtection('start', async (ctx) => {
      if (await maybeHandleUserPersonaStart(ctx)) {
        return
      }

      const isCoach = await checkCoachAccess(ctx)
      if (!isCoach) {
        await replyWithTelegramMessage(ctx, coachBotContent.access.denied)
        return
      }
      await removeTelegramReplyKeyboard(ctx)
      await showCoachMenu(ctx, { suppressRepeatedWeeklyDigest: true })
    })
  )
  telegramBot.command(
    TEST_REMINDERS_COMMAND,
    withCoachRuntimeProtection('command:test-reminders', async (ctx) => {
      if (!(await mayTestReminders(ctx))) return
      await replyWithCoachSamples(ctx)
    })
  )
  if (!isProductionRuntime()) {
    telegramBot.hears(
      TEST_ROLE_COMMAND_PATTERN,
      withCoachRuntimeProtection('command:test-role', async (ctx) => {
        await showTestRoleMenu(ctx)
      })
    )
    telegramBot.action(
      TEST_ROLE_ACTION_PATTERN,
      withCoachRuntimeProtection('action:coach:test-role', async (ctx) => {
        const requestedRole = String(ctx.match?.[1] ?? '').trim()
        if (
          requestedRole !== 'USER'
          && requestedRole !== 'EXPERT'
          && requestedRole !== 'ADMIN'
          && requestedRole !== 'SUPERADMIN'
        ) {
          await ctx.answerCbQuery().catch(() => undefined)
          return
        }

        const linkedUser = await resolveCoachTestRoleOwner(ctx)
        if (!linkedUser) {
          await ctx.answerCbQuery('Тестова роль недоступна').catch(() => undefined)
          return
        }

        const report = await switchLocalTestPersona({
          telegramId: String(ctx.from?.id ?? '').trim(),
          testRole: requestedRole,
        })

        await ctx.answerCbQuery(`Активна роль: ${report.activeRole}`).catch(() => undefined)
        await showTestRoleMenu(ctx)
      })
    )
  }
  telegramBot.hears(
    /^\/schedule(?:@\w+)?(?:\s+(.*))?$/iu,
    withCoachRuntimeProtection('command:schedule', async (ctx) => {
      const isCoach = await checkCoachAccess(ctx)
      if (!isCoach) return

      const payload = getCommandPayload(ctx).toLowerCase()
      if (payload.startsWith('add')) {
        await nextWeekMenuHandler(ctx)
        return
      }

      await scheduleMenuHandler(ctx)
    })
  )
  telegramBot.hears(
    /^\/start-day(?:@\w+)?$/iu,
    withCoachRuntimeProtection('command:start-day', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return

      const userId = await resolveCoachUserId(ctx)
      if (!userId) {
        await replyWithTelegramMessage(ctx, 'Не вдалося визначити профіль коуча.')
        return
      }

      const step = await runCoachStartDay(userId)
      await replyWithTelegramMessage(ctx, step.text, {
        parse_mode: 'HTML',
        ...(step.buttons.length
          ? { reply_markup: { inline_keyboard: step.buttons } }
          : {}),
      })
    })
  )
  telegramBot.action(
    'coach:schedule',
    withCoachRuntimeProtection('action:coach:schedule', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return scheduleMenuHandler(ctx)
    })
  )
  telegramBot.action(
    /^coach:slot:/,
    withCoachRuntimeProtection('action:coach:slot', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return scheduleToggleHandler(ctx)
    })
  )
  telegramBot.action(
    'coach:next_week',
    withCoachRuntimeProtection('action:coach:next_week', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return nextWeekMenuHandler(ctx)
    })
  )
  telegramBot.action(
    /^coach:nw:day:/,
    withCoachRuntimeProtection('action:coach:nw:day', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return toggleDayHandler(ctx)
    })
  )
  telegramBot.action(
    'coach:nw:hours',
    withCoachRuntimeProtection('action:coach:nw:hours', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return hoursMenuHandler(ctx)
    })
  )
  telegramBot.action(
    /^coach:nw:hour:/,
    withCoachRuntimeProtection('action:coach:nw:hour', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return toggleHourHandler(ctx)
    })
  )
  telegramBot.action(
    'coach:nw:done',
    withCoachRuntimeProtection('action:coach:nw:done', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return nextWeekDoneHandler(ctx)
    })
  )
  telegramBot.action(
    /^coach:nw:(label):/,
    withCoachRuntimeProtection('action:coach:nw:label', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return nextWeekNoopHandler(ctx)
    })
  )
  telegramBot.action(
    'coach:settings:back',
    withCoachRuntimeProtection('action:coach:settings:back', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return showCoachSettingsBack(ctx)
    })
  )
  telegramBot.action(
    'coach:analytics',
    withCoachRuntimeProtection('action:coach:analytics', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return analyticsHandler(ctx)
    })
  )
  telegramBot.action(
    'coach:participants',
    withCoachRuntimeProtection('action:coach:participants', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return handleCoachUsersCommand(ctx, '')
    })
  )
  telegramBot.action(
    PARTICIPANTS_UPCOMING_CALLBACK,
    withCoachRuntimeProtection('action:coach:participants:upcoming', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      return handleCoachUsersCommand(ctx, 'upcoming')
    })
  )
  telegramBot.action(
    /^coach:notifications(?::.*)?$/,
    withCoachRuntimeProtection('action:coach:notifications', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
      const raw = 'data' in ctx.callbackQuery ? String(ctx.callbackQuery.data ?? '') : ''
      const payload = raw.replace(/^coach:notifications:?/, '').trim()
      return handleCoachNotifyCommand(ctx, payload)
    })
  )
  telegramBot.action(
    'content_os:start_planning',
    withCoachRuntimeProtection(
      'action:content_os:start_planning',
      async (ctx) => {
        if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()
        await ctx.answerCbQuery('Починаємо планування').catch(() => undefined)
        await replyWithTelegramMessage(ctx,
          [
            '📍 Зараз: Аналіз тижня',
            '⬜ Далі: Бізнес-сигнали → Інсайти → Тема → Контент-план',
            '',
            'Ми аналізуємо минулий тиждень і плануємо новий?',
            'Або одразу плануємо — і ти розкажеш що було по ходу?',
          ].join('\n')
        )
      }
    )
  )


  telegramBot.action(
    /^aiop:/,
    withCoachRuntimeProtection('action:ai-operator', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return ctx.answerCbQuery()

      const userId = await resolveCoachUserId(ctx)
      if (!userId) {
        await ctx.answerCbQuery('Профіль не знайдено').catch(() => undefined)
        return
      }

      const raw =
        'data' in ctx.callbackQuery ? String(ctx.callbackQuery.data ?? '') : ''
      const action =
        raw as (typeof AI_OPERATOR_ACTIONS)[keyof typeof AI_OPERATOR_ACTIONS]
      const step = await runCoachOperatorAction(userId, action)

      await ctx.answerCbQuery('Оновлено').catch(() => undefined)
      await ctx
        .editMessageText(step.text, {
          parse_mode: 'HTML',
          ...(step.buttons.length
            ? { reply_markup: { inline_keyboard: step.buttons } }
            : {}),
        })
        .catch(() => undefined)
    })
  )
  telegramBot.hears(
    MENU_LIBRARY_PATTERN,
    withCoachRuntimeProtection('menu:audio', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return
      await handleCoachAudioCommand(ctx, '')
    })
  )
  telegramBot.hears(
    MENU_CONDUCT_PATTERN,
    withCoachRuntimeProtection('menu:newZoom', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return
      await showCoachNewZoomPrompt(ctx)
    })
  )
  telegramBot.hears(
    coachBotContent.menu.members,
    withCoachRuntimeProtection('menu:members', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return
      await handleCoachUsersCommand(ctx, '')
    })
  )
  telegramBot.hears(
    MENU_ANALYTICS_PATTERN,
    withCoachRuntimeProtection('menu:analytics', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return
      await analyticsHandler(ctx)
    })
  )
  telegramBot.hears(
    MENU_AGENTS_PATTERN,
    withCoachRuntimeProtection('menu:agents', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return
      await showCoachAgentsMenu(ctx)
    })
  )
  telegramBot.hears(
    MENU_NOTIFICATIONS_PATTERN,
    withCoachRuntimeProtection('menu:notifications', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return
      await handleCoachNotifyCommand(ctx, '')
    })
  )
  telegramBot.hears(
    MENU_PAYMENTS_PATTERN,
    withCoachRuntimeProtection('menu:payments', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return
      await handleCoachPaymentsCommand(ctx)
    })
  )
  telegramBot.hears(
    MENU_SETTINGS_PATTERN,
    withCoachRuntimeProtection('menu:system', async (ctx) => {
      if (!(await checkCoachAccess(ctx))) return
      await showCoachSystemMenu(ctx)
    })
  )
  telegramBot.action(
    /^admin:grant_focus:/,
    withCoachRuntimeProtection('action:admin:grant_focus', async (ctx) => {
      const hasAccess = await checkCoachAccess(ctx)
      if (!hasAccess && !isStarwayOpsChat(ctx)) {
        return ctx.answerCbQuery('Немає доступу').catch(() => undefined)
      }
      const raw =
        'data' in ctx.callbackQuery ? String(ctx.callbackQuery.data ?? '') : ''
      const checkoutTarget = await resolvePaymentAdminTarget(raw)
      if (!checkoutTarget?.userId || !checkoutTarget.orderReference) {
        await ctx
          .answerCbQuery(coachBotContent.paymentAdmin.invalidToken)
          .catch(() => undefined)
        return
      }
      const userId = checkoutTarget.userId
      const orderReference = checkoutTarget.orderReference
      const result = await activateProductSubscription({
        userId,
        productCode: 'focus',
        source: 'coach_manual',
        orderReference,
        planMonths: 1,
        manualNote: 'coach confirmed via telegram',
      })
      if (result.success) {
        await ctx
          .answerCbQuery(coachBotContent.paymentAdmin.accessGranted)
          .catch(() => undefined)
        const alreadyActive = result.message === 'already_active'

        if (!alreadyActive) {
          await sendFocusPaymentSuccessTelegramMessageByOrder({
            userId,
            orderReference: checkoutTarget.orderReference,
          }).catch((error: unknown) => {
            console.error(
              '[coach-start:admin:grant_focus] success sender failed',
              {
                userId,
                orderReference: checkoutTarget.orderReference,
                error: error instanceof Error ? error.message : String(error),
              }
            )
          })
        }

        await replyWithTelegramMessage(ctx,
          alreadyActive
            ? `Доступ до ФОКУСУ вже був активний.\nuserId: ${userId}`
            : `${coachBotContent.paymentAdmin.manualAccessGranted}\nuserId: ${userId}`
        )
        return
      }
      await ctx
        .answerCbQuery(coachBotContent.paymentAdmin.error)
        .catch(() => undefined)
      await replyWithTelegramMessage(ctx,
        `${coachBotContent.paymentAdmin.manualAccessFailed}\nПричина: ${result.message}\nuserId: ${userId}`
      )
    })
  )
  telegramBot.action(
    /^admin:grant_trial_zoom:/,
    withCoachRuntimeProtection('action:admin:grant_trial_zoom', async (ctx) => {
      const hasAccess = await checkCoachAccess(ctx)
      if (!hasAccess && !isStarwayOpsChat(ctx)) {
        return ctx.answerCbQuery('Немає доступу').catch(() => undefined)
      }
      const raw =
        'data' in ctx.callbackQuery ? String(ctx.callbackQuery.data ?? '') : ''
      const checkoutTarget = await resolvePaymentAdminTarget(
        raw.replace('admin:grant_trial_zoom:', 'admin:grant_focus:')
      )
      if (!checkoutTarget?.userId || !checkoutTarget.orderReference) {
        await ctx
          .answerCbQuery(coachBotContent.paymentAdmin.invalidToken)
          .catch(() => undefined)
        return
      }

      const result = await activateTrialZoomFromValidatedPayment({
        userId: checkoutTarget.userId,
        orderReference: checkoutTarget.orderReference,
        amount: checkoutTarget.amount,
        currency: checkoutTarget.currency,
      })

      if (result.success) {
        await ctx
          .answerCbQuery(coachBotContent.paymentAdmin.trialAccessGranted)
          .catch(() => undefined)
        await replyWithTelegramMessage(ctx,
          `${coachBotContent.paymentAdmin.manualTrialAccessGranted}\nuserId: ${checkoutTarget.userId}\norderReference: ${checkoutTarget.orderReference}`
        )
        return
      }

      if (result.message === 'PAYMENT_EVIDENCE_NOT_VALIDATED') {
        await ctx
          .answerCbQuery(coachBotContent.paymentAdmin.askPaymentDetails)
          .catch(() => undefined)
        await replyWithTelegramMessage(ctx,
          `Підтверджена оплата для пробного Zoom не знайдена.\nuserId: ${checkoutTarget.userId}\norderReference: ${checkoutTarget.orderReference}`
        )
        return
      }

      await ctx
        .answerCbQuery(coachBotContent.paymentAdmin.error)
        .catch(() => undefined)
      await replyWithTelegramMessage(ctx,
        `${coachBotContent.paymentAdmin.manualTrialAccessFailed}\nПричина: ${result.message}\nuserId: ${checkoutTarget.userId}`
      )
    })
  )
  telegramBot.action(
    /^admin:deny_focus:/,
    withCoachRuntimeProtection('action:admin:deny_focus', async (ctx) => {
      const hasAccess = await checkCoachAccess(ctx)
      if (!hasAccess) {
        return ctx.answerCbQuery('Немає доступу').catch(() => undefined)
      }
      const raw =
        'data' in ctx.callbackQuery ? String(ctx.callbackQuery.data ?? '') : ''
      const verification = await verifyFocusPaymentIssue(raw)

      if (verification.status === 'STALE') {
        const opsFeedbackDelivered = await resolveOpsPaymentIssueMessage(
          ctx,
          '⚠️ Checkout не знайдено або вже недійсний. Стан доступу не змінювали.',
        )
        await ctx.answerCbQuery(
          opsFeedbackDelivered
            ? 'Checkout не знайдено'
            : 'Checkout не знайдено — OPS повідомлення не доставлено',
        ).catch(() => undefined)
        return
      }

      const claimResult = await withRuntimeAdvisoryLock(
        {
          scope: 'ops_payment_issue',
          type: 'deny_focus_review',
          source: 'telegram',
          userId: verification.userId,
          requestFingerprint: verification.checkoutId,
        },
        () => enqueueRuntimeOutboxItem({
          scope: 'ops_payment_issue',
          type: 'deny_focus_review',
          source: 'telegram',
          userId: verification.userId,
          payload: { checkoutId: verification.checkoutId },
          runtime: {
            requestFingerprint: verification.checkoutId,
            runtimeStage: 'payment_review',
            orchestrationPath: ['ops', 'payment_issue', 'deny_focus'],
          },
        }),
      )
      const claim = claimResult.acquired
        ? claimResult.value
        : { duplicate: true, dedupeKey: verification.checkoutId }

      if (claim.duplicate) {
        const opsFeedbackDelivered = await resolveOpsPaymentIssueMessage(
          ctx,
          'ℹ️ Цю перевірку вже опрацьовано. Стан доступу не змінювали.',
        )
        await ctx.answerCbQuery(
          opsFeedbackDelivered
            ? 'Вже опрацьовано'
            : 'Вже опрацьовано — OPS повідомлення не доставлено',
        ).catch(() => undefined)
        return
      }

      if (verification.status === 'CONFIRMED') {
        const outcome = '✅ Оплата підтверджена. Доступ не змінювали.'
        const opsFeedbackDelivered = await resolveOpsPaymentIssueMessage(ctx, outcome)
        await ctx.answerCbQuery(
          opsFeedbackDelivered ? 'Оплату підтверджено' : 'Оплату підтверджено — OPS повідомлення не доставлено',
        ).catch(() => undefined)
        return
      }

      let userNotified = false
      let userNotificationError: string | null = null
      try {
        userNotified = await notifyUserFocusPaymentIssueDenied(verification.userId)
      } catch (error) {
        userNotificationError = error instanceof Error ? error.message : String(error)
      }

      const outcome = userNotified
        ? '⚠️ Підтвердженої оплати не знайдено. Користувача повідомлено; стан доступу не змінювали.'
        : '⚠️ Підтвердженої оплати не знайдено. Стан доступу не змінювали; користувача не вдалося повідомити.'
      const opsFeedbackDelivered = await resolveOpsPaymentIssueMessage(ctx, outcome)
      await ctx.answerCbQuery(
        userNotified && opsFeedbackDelivered
          ? 'Оплату не підтверджено'
          : 'Оплату не підтверджено — повідомлення не доставлено',
      ).catch(() => undefined)

      if (userNotificationError) {
        console.error('[coach-start:admin:deny_focus] user notification failed', {
          error: userNotificationError,
        })
      }
    })
  )
  telegramBot.action(
    /^czi:(?:[arpb]:[A-Za-z0-9_-]{22}|d:[A-Za-z0-9_-]{22}:\d{4}-\d{2}-\d{2})$/u,
    withCoachRuntimeProtection('action:coach:zoom:individual-ticket', async (ctx) => {
      if (!await checkCoachAccess(ctx)) return ctx.answerCbQuery('Немає доступу')
      const telegramUserId = String(ctx.from?.id ?? '').trim()
      const coach = telegramUserId ? await resolveCoachAccessProfileByTelegramId(telegramUserId) : null
      const raw = 'data' in ctx.callbackQuery ? String(ctx.callbackQuery.data ?? '') : ''
      const match = raw.match(/^czi:([arpbd]):([A-Za-z0-9_-]{22})(?::(\d{4}-\d{2}-\d{2}))?$/u)
      const ticket = match ? await resolveCoachIndividualTicket(match[2]) : null
      // Any staff member of this expert may decide; a super admin may decide for every expert.
      const mayDecide = Boolean(coach && ticket
        && (coach.role === 'SUPERADMIN' || coach.expertId === ticket.expertId))
      if (!ticket || !mayDecide) {
        return ctx.answerCbQuery('Цей запит веде інший коуч.', { show_alert: true })
      }
      try {
        if (match?.[1] === 'b') {
          await ctx.editMessageReplyMarkup(await buildIndividualTicketKeyboard(ticket, match[2]))
          return ctx.answerCbQuery()
        }
        if (match?.[1] === 'p') {
          const options = await findWorkingDayOptions(ticket.requestId)
          if (!options.length) {
            return ctx.answerCbQuery('Найближчі два тижні цей час у робочі дні зайнятий. Можна підтвердити або відхилити.', { show_alert: true })
          }
          await ctx.editMessageReplyMarkup({ inline_keyboard: [
            ...options.map((option) => [{
              text: formatProposalDay(option),
              callback_data: `czi:d:${match[2]}:${getKyivDateKey(option)}`,
            }]),
            [{ text: '← НАЗАД', callback_data: `czi:b:${match[2]}` }],
          ] })
          return ctx.answerCbQuery('Обери робочий день, час лишиться той самий')
        }
        if (match?.[1] === 'd') {
          const proposed = await proposeWorkingDay(ticket.requestId, match[3] ?? '')
          if (!proposed) return ctx.answerCbQuery('Цей день уже зайнятий. Обери інший.', { show_alert: true })
          await showIndividualTicketDecision(ctx, ticket.requestId, 'day_proposed')
          return ctx.answerCbQuery(`Запропоновано: ${formatProposalDay(proposed)}`)
        }
        if (match?.[1] === 'r') {
          await rejectZoomCommerceRequest(ticket.requestId, ticket.expertId)
          await notifyClientRequestRejected(ticket.requestId)
          await showIndividualTicketDecision(ctx, ticket.requestId, 'rejected')
          return ctx.answerCbQuery('Запит відхилено')
        }
        const approval = await approveZoomCommerceRequest(ticket.requestId, ticket.expertId)
        if (approval.request.kind !== 'INDIVIDUAL' || !approval.request.zoomSessionId || !approval.checkoutUrl) {
          return ctx.answerCbQuery('Запит уже оброблено')
        }
        await notifyAssignedPrivateSession({
          commerceRequestId: approval.request.id,
          sessionId: approval.request.zoomSessionId,
          userId: approval.request.requesterUserId,
          checkoutUrl: approval.checkoutUrl,
          origin: 'user_approved',
          notifyCoach: false,
        })
        await showIndividualTicketDecision(ctx, ticket.requestId, 'awaiting_payment')
        return ctx.answerCbQuery('Сесію підтверджено')
      } catch (error) {
        console.error('[coach-ticket] action failed', { requestId: ticket.requestId, action: match?.[1], error })
        const text = describeTicketError(error)
        await ctx.answerCbQuery().catch(() => undefined)
        return replyWithTelegramMessage(ctx, text)
      }
    })
  )
  telegramBot.action(
    /^coach:payrem:([A-Za-z0-9_-]+)$/,
    withCoachRuntimeProtection('action:coach:payrem', async (ctx) => {
      if (!await checkCoachAccess(ctx)) return ctx.answerCbQuery('Немає доступу')
      const telegramUserId = String(ctx.from?.id ?? '').trim()
      const coach = telegramUserId ? await resolveCoachAccessProfileByTelegramId(telegramUserId) : null
      if (!coach?.expertId) return ctx.answerCbQuery('Коуча не знайдено')
      const requestId = String(ctx.match?.[1] ?? '').trim()
      const result = await sendCoachRequestedPaymentReminder({ requestId, expertId: coach.expertId })
      return ctx.answerCbQuery({
        sent: 'Нагадування доставлено',
        already_sent: 'Нагадування вже доставлено',
        unavailable: 'Оплата або слот уже неактивні',
        unknown: 'Результат доставки невідомий — не повторюй дію',
      }[result])
    }),
  )
  telegramBot.action(
    /^coach:zoom:commerce:(approve|reject):(.+)$/,
    withCoachRuntimeProtection('action:coach:zoom:commerce', async (ctx) => {
      if (!await checkCoachAccess(ctx)) return ctx.answerCbQuery()
      const telegramUserId = String(ctx.from?.id ?? '').trim()
      const coach = telegramUserId
        ? await resolveCoachAccessProfileByTelegramId(telegramUserId)
        : null
      if (!coach?.expertId) return ctx.answerCbQuery('Коуча не знайдено')

      const raw = 'data' in ctx.callbackQuery ? String(ctx.callbackQuery.data ?? '') : ''
      const match = raw.match(/^coach:zoom:commerce:(approve|reject):(.+)$/)
      const action = match?.[1]
      const requestId = match?.[2]?.trim()
      if (!action || !requestId) return ctx.answerCbQuery('Запит не знайдено')

      if (action === 'reject') {
        await rejectZoomCommerceRequest(requestId, coach.expertId)
        await notifyClientRequestRejected(requestId)
        await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => undefined)
        return ctx.answerCbQuery('Запит відхилено')
      }

      const approval = await approveZoomCommerceRequest(requestId, coach.expertId)
      if (
        approval.request.kind !== 'INDIVIDUAL'
        || approval.request.status !== 'APPROVED_PENDING_PAYMENT'
        || !approval.request.zoomSessionId
        || !approval.checkoutUrl
      ) throw new Error('individual_checkout_missing_after_approval')

      await notifyAssignedPrivateSession({
        commerceRequestId: approval.request.id,
        sessionId: approval.request.zoomSessionId,
        userId: approval.request.requesterUserId,
        checkoutUrl: approval.checkoutUrl,
        origin: 'user_approved',
      }).catch((error: unknown) => {
        console.error('[coach/zoom commerce approve] notification failed', {
          commerceRequestId: approval.request.id,
          error: error instanceof Error ? error.message : String(error),
        })
      })
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => undefined)
      return ctx.answerCbQuery('Сесію підтверджено')
    })
  )
  telegramBot.action(
    /^coach:zoom:confirm:(.+)$/,
  withCoachRuntimeProtection('action:coach:zoom:confirm', async (ctx) => {
    if (!await checkCoachAccess(ctx)) {
      return ctx.answerCbQuery()
    }

    const raw =
      'data' in ctx.callbackQuery
        ? String(ctx.callbackQuery.data ?? '')
        : ''

    const sessionId = raw.replace('coach:zoom:confirm:', '').trim()

    if (!sessionId) {
      return ctx.answerCbQuery('Сесію не знайдено')
    }

    await confirmCoachZoomSession(ctx, sessionId)
  })
)
  telegramBot.action(
    /^admin:ask_payment_details:/,
    withCoachRuntimeProtection(
      'action:admin:ask_payment_details',
      async (ctx) => {
        const hasAccess = await checkCoachAccess(ctx)
        if (!hasAccess && !isStarwayOpsChat(ctx)) {
          return ctx.answerCbQuery('Немає доступу').catch(() => undefined)
        }
        const raw =
          'data' in ctx.callbackQuery
            ? String(ctx.callbackQuery.data ?? '')
            : ''
        const checkoutTarget = await resolvePaymentAdminTarget(
          raw.replace('admin:ask_payment_details:', 'admin:grant_focus:')
        )
        if (!checkoutTarget?.userId) {
          await ctx
            .answerCbQuery(coachBotContent.paymentAdmin.invalidToken)
            .catch(() => undefined)
          return
        }
        await ctx
          .answerCbQuery(coachBotContent.paymentAdmin.askPaymentDetails)
          .catch(() => undefined)
        await replyWithTelegramMessage(ctx,
          `Запитай у користувача чек або деталі транзакції.\nuserId: ${checkoutTarget.userId}\norderReference: ${checkoutTarget.orderReference ?? 'unknown'}`
        )
      }
    )
  )
}
