import { AB_TEST_ACTIONS } from '@/packages/abTestActions.js'
import {
  handleAbTestCallback,
  markAbTestPaymentSuccess,
} from '@/products/ab-system/telegram/service.js'

import { prisma } from '../../../db/client.js'
import { bot } from '../../../lib/telegram.js'
import { replyWithTelegramMessage } from '../../../lib/telegram/messageFormatter.js'
import { replyWithOffers, TEST_OFFERS_COMMAND } from '../../../services/notifications/testOffers.js'
import {
  buildUserReminderSamples,
  mayTestReminders,
  replyWithSamples,
  TEST_REMINDERS_COMMAND,
} from '../../../services/notifications/testReminders.js'
import { logger } from '../../../utils/logger.js'
import { isProductionRuntime } from '../runtime/botConfig.js'
import { switchLocalTestPersona } from '../../../scripts/user-sync-test-state.js'
import {
  registerPipelineCommands,
} from '../../content-pipeline/pipeline.controller.js'
import {
  resendFocusAccessTelegramMessage,
} from '../../subscriptions/payments/callback/notifications.js'
import {
  hasActiveFocusSubscription,
} from '../../subscriptions/payments/focus-access.js'
import {
  conversationOrchestrator,
  planAck,
  planMessage,
} from '../conversation/delivery/planDelivery.js'
import type {
  OrchestratedContext,
} from '../conversation/types.js'
import { guard } from '../core/guard.middleware.js'
import {
  resolveLinkedUserIdFromContext,
} from '../core/state.service.js'
import { handleEvening } from '../handlers/evening.js'
import { handleMorning } from '../handlers/morning.js'
import { handlePrivacy } from '../handlers/privacy.js'
import {
  getAccessAwareAppReplyMarkupForContext,
  handleStart,
} from '../handlers/start.js'
import { handleStatus } from '../handlers/status.js'
import { registerCallbackHandler } from './callback.js'
import { registerChannelHandlers } from './channel.js'
import { registerMessageHandlers } from './messages.js'
import { buildTelegramDebugStateMessages } from '../runtime/parity.js'
import { registerZoomAdminHandlers } from './zoom-admin.js'
import { registerZoomMenuAfterHandlerEnforcement } from '../../../interactive/telegramConsumerStartup.js'
import { BOT_FALLBACK } from '@/products/absystem/config/botFallbacks.js'

let mentorBotRegistered = false
const processedUpdates = new Set<number>()
const TEST_ROLE_ACTION_PATTERN = /^test-role:(USER|EXPERT|ADMIN|SUPERADMIN)$/u

async function resolveLocalTestRoleOwner(ctx: OrchestratedContext) {
  const resolvedUserId =
    String((ctx.state as { userId?: string | null }).userId ?? '').trim()
    || String((await resolveLinkedUserIdFromContext(ctx).catch(() => null)) ?? '').trim()

  if (!resolvedUserId) {
    return null
  }

  const user = await prisma.user.findUnique({
    where: { id: resolvedUserId },
    select: { id: true, role: true, activeRole: true },
  })

  if (!user || user.role !== 'SUPERADMIN') {
    return null
  }

  return user
}

function buildTestRoleMarkup() {
  return {
    inline_keyboard: [
      [
        { text: 'USER', callback_data: 'test-role:USER' },
        { text: 'EXPERT', callback_data: 'test-role:EXPERT' },
      ],
      [
        { text: 'ADMIN', callback_data: 'test-role:ADMIN' },
        { text: 'SUPERADMIN', callback_data: 'test-role:SUPERADMIN' },
      ],
    ],
  }
}

async function showLocalTestRoleMenu(ctx: OrchestratedContext): Promise<void> {
  const user = await resolveLocalTestRoleOwner(ctx)
  if (!user) {
    await planMessage(
      ctx,
      'ctx.reply',
      'telegram_test_role_unavailable',
      'Тестова роль недоступна для цього акаунта.',
    )
    return
  }

  const currentRole = String(user.activeRole ?? user.role).trim() || user.role
  await planMessage(
    ctx,
    'ctx.reply',
    'telegram_test_role_menu',
    `Test role: ${currentRole}`,
    { inline_keyboard: buildTestRoleMarkup() },
  )
}

interface MentorBotRegistrationOptions {
  product?: string
}

export async function registerMentorBot(
  _options?: MentorBotRegistrationOptions,
): Promise<void> {
  if (mentorBotRegistered) return
   mentorBotRegistered = true

   bot.use(async (ctx, next) => {
   conversationOrchestrator.patchContext(ctx as OrchestratedContext)
   await next()
   })

   bot.use(async (ctx, next) => {
   const updateId = ctx.update.update_id
   if (processedUpdates.has(updateId)) {
   return
   }

   processedUpdates.add(updateId)
   setTimeout(() => processedUpdates.delete(updateId), 30_000)
   await next()
   })

   bot.use(async (ctx, next) => {
   const resolvedUserId = await resolveLinkedUserIdFromContext(ctx)
   ;(
   ctx.state as { userId?: string | null; userIdResolved?: boolean }
   ).userId = resolvedUserId
   ;(
   ctx.state as { userId?: string | null; userIdResolved?: boolean }
   ).userIdResolved = true
   await next()
   })

   registerZoomMenuAfterHandlerEnforcement(bot, { zoomRole: 'user' })

   bot.command('start', async (ctx) => {
   await handleStart(ctx)
   })

  if (!isProductionRuntime()) {
   bot.command('test-role', async (ctx) => {
   await showLocalTestRoleMenu(ctx as OrchestratedContext)
   })

   bot.action(TEST_ROLE_ACTION_PATTERN, async (ctx) => {
   const requestedRole = String(ctx.match?.[1] ?? '').trim()
   if (
   requestedRole !== 'USER'
   && requestedRole !== 'EXPERT'
   && requestedRole !== 'ADMIN'
   && requestedRole !== 'SUPERADMIN'
   ) {
   await planAck(
   ctx,
   'ctx.answerCbQuery',
   'telegram_test_role_invalid',
   'Невідома тестова роль',
   ).catch(() => undefined)
   return
   }

   const user = await resolveLocalTestRoleOwner(ctx as OrchestratedContext)
   if (!user) {
   await planAck(
   ctx,
   'ctx.answerCbQuery',
   'telegram_test_role_denied',
   'Тестова роль недоступна',
   ).catch(() => undefined)
   return
   }

   await switchLocalTestPersona({
   telegramId: String(ctx.from?.id ?? '').trim(),
   testRole: requestedRole,
   })

   await planAck(
   ctx,
   'ctx.answerCbQuery',
   'telegram_test_role_switched',
   `Активна роль: ${requestedRole}`,
   ).catch(() => undefined)
   await showLocalTestRoleMenu(ctx as OrchestratedContext)
   })
  }

   bot.command(TEST_REMINDERS_COMMAND, async (ctx) => {
   if (!(await mayTestReminders(ctx, { testAccounts: true }))) return
   await replyWithSamples(ctx, await buildUserReminderSamples())
   })

   bot.command(TEST_OFFERS_COMMAND, async (ctx) => {
   if (!(await mayTestReminders(ctx, { testAccounts: true }))) return
   await replyWithOffers(ctx)
   })

   bot.use(guard)

   bot.command('morning', async (ctx) => {
   await handleMorning(ctx)
   })
   bot.command('evening', async (ctx) => {
   await handleEvening(ctx)
   })
   bot.command('status', async (ctx) => {
   await handleStatus(ctx)
   })
   bot.command('privacy', async (ctx) => {
   await handlePrivacy(ctx)
   })

  bot.command('debug_state', async (ctx) => {
   if (process.env.NODE_ENV === 'production') {
   await planMessage(
   ctx,
   'ctx.reply',
   'telegram_debug_state_unavailable',
   'Команда недоступна у production середовищі.',
   undefined,
   'HTML'
   )
   return
   }

   const userId = String((ctx.state as { userId?: string | null }).userId ?? '').trim()
   if (!userId) {
   await planMessage(
   ctx,
   'ctx.reply',
   'telegram_debug_state_missing_user',
   'Не вдалося визначити користувача для debug snapshot.',
   undefined,
   'HTML'
   )
   return
   }

   const chunks = await buildTelegramDebugStateMessages(userId)
   for (let index = 0; index < chunks.length; index += 1) {
   await planMessage(
   ctx,
   'ctx.reply',
   `telegram_debug_state_${index + 1}`,
   chunks[index],
   undefined,
   'HTML'
   )
   }
   })

  bot.command('resend_block12', async (ctx) => {
   if (process.env.NODE_ENV === 'production') {
   await replyWithTelegramMessage(ctx, 'Команда доступна лише в dev середовищі.')
   return
   }
   const commandText =
   'message' in ctx && ctx.message && 'text' in ctx.message
   ? String(ctx.message.text ?? '').trim()
   : ''
   const [, rawTelegramId] = commandText.split(/\s+/, 2)

   if (rawTelegramId) {
   const telegramId = rawTelegramId.trim()
   const targetUser = await prisma.user.findFirst({
   where: {
   OR: [
   { telegramUserId: telegramId },
   { telegramChatId: telegramId },
   { telegramLinks: { some: { chatId: telegramId } } },
   ],
   },
   select: { id: true },
   })
   if (!targetUser) {
   await replyWithTelegramMessage(ctx, `Користувача з telegram id ${telegramId} не знайдено.`)
   return
   }
   const hasActiveFocus = await hasActiveFocusSubscription(targetUser.id)
   if (!hasActiveFocus) {
   await replyWithTelegramMessage(ctx, `Для ${telegramId} підписка ФОКУС неактивна.`)
   return
   }
   await markAbTestPaymentSuccess(targetUser.id)
   await resendFocusAccessTelegramMessage(targetUser.id)
   await replyWithTelegramMessage(ctx, ` Block 12 відправлено користувачу ${telegramId}.`)
   return
   }

   const resent = await handleAbTestCallback(
   ctx,
   AB_TEST_ACTIONS.FOCUS_ALREADY_PAID
   )
   if (!resent) {
   await replyWithTelegramMessage(ctx,
   BOT_FALLBACK.paymentDetailsResend
   )
   return
   }
   await replyWithTelegramMessage(ctx, ' Block 12 повторно надіслано.')
   })

  registerPipelineCommands(bot)

  registerZoomAdminHandlers()
  registerMessageHandlers()
  registerCallbackHandler()
  registerChannelHandlers()

  bot.catch((err, ctx) => {
      void (async () => {
        logger.error('[telegram-thin-client:catch]', err)
        const errorMessage = err instanceof Error ? err.message : String(err)
        const isCallbackUpdate =
          'callbackQuery' in ctx &&
          Boolean(ctx.callbackQuery)
        const isTimeoutError = errorMessage.includes('Promise timed out after')

        if (isCallbackUpdate || isTimeoutError) {
          return
        }
        const replyMarkup = await getAccessAwareAppReplyMarkupForContext(ctx)
        await planMessage(
          ctx,
          'ctx.reply',
          'telegram_global_catch',
          BOT_FALLBACK.action,
          replyMarkup
        ).catch(() => undefined)
      })()
    })
}
