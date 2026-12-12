import type { Context } from 'telegraf'
import { prisma } from '../../../db/client.js'
import { getUserAccessState } from '../../subscriptions/payments/focus-access.js'
import { loadAbTestProgress } from '@/products/ab-system/telegram/progress.js'
import { welcomeMessage } from './abTest.start.js'
import { buildHomeScreen } from './homeScreen.builder.js'
import {
  resolveEffectiveStartLifecycleState,
  resolveLinkedUserIdFromContext,
  type StartUserSnapshot,
} from './start.js'
import { planMessage } from '../conversation/delivery/planDelivery.js'

const PRIVACY_TITLE = '<b>ПРИВАТНІСТЬ У STARWAY</b>'
const LEGACY_PRIVACY_TITLE = '<b>Політика конфіденційності чат-бота</b>'
const PRIVACY_CONTACT = 'nadyastarway@gmail.com'

function isPrivacyScreenText(text: string | undefined): boolean {
  const message = String(text ?? '')
  return message.includes(PRIVACY_TITLE) || message.includes(LEGACY_PRIVACY_TITLE)
}

async function buildPreviousMenuPayload(ctx: Context, userId: string | null) {
  if (!userId) {
    return welcomeMessage()
  }

  const snapshot = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      activeRole: true,
      lifecycleState: true,
      testStartedAt: true,
      testCompletedAt: true,
      offerShownAt: true,
      testResultType: true,
      updatedAt: true,
      firstName: true,
    },
  })

  const [accessState, progress] = await Promise.all([
    getUserAccessState(userId).catch(() => null),
    loadAbTestProgress(userId).catch(() => null),
  ])

  const effectiveSnapshot: StartUserSnapshot = {
    ...snapshot,
    lifecycleState: resolveEffectiveStartLifecycleState({
      lifecycleState: snapshot.lifecycleState,
      accessState,
      testResultType: snapshot.testResultType,
      progress: progress
        ? {
            status: progress.status,
            result_key: progress.result_key ?? null,
          }
        : null,
    }),
  }

  return buildHomeScreen(effectiveSnapshot, ctx)
}

export async function handlePrivacy(ctx: Context) {
  try {
    const text = [
      PRIVACY_TITLE,
      '',
      'Це коротке повідомлення про обробку даних у STARWAY. Повна публічна політика ще проходить юридичну перевірку.',
      '',
      '<b>ЯКІ ДАНІ ВИКОРИСТОВУЄМО</b>',
      'Відомості, які ви надаєте в боті або сервісі, дані Telegram-взаємодії, а також дані, потрібні для облікового запису, доступу до функцій, підтримки та оплат, якщо ви ними користуєтеся.',
      '',
      '<b>ДЛЯ ЧОГО</b>',
      'Щоб надавати функції STARWAY, перевіряти доступ, зберігати ваші підтверджені дані, забезпечувати безпеку та відповідати на звернення підтримки.',
      '',
      '<b>НЕОБОВ’ЯЗКОВИЙ AI-ПЛАН</b>',
      'Якщо AI-формування місячного плану стане доступним, перед окремим запитом буде показано, який мінімальний планувальний контекст може бути передано OpenAI. Це повідомлення не означає, що AI-передача вже активована.',
      '',
      '<b>ЗВЕРНЕННЯ ЩОДО ДАНИХ</b>',
      `Щоб попросити доступ, виправлення або видалення даних, напишіть: <a href="mailto:${PRIVACY_CONTACT}">${PRIVACY_CONTACT}</a>.`,
    ].join('\n')

    await planMessage(ctx, 'ctx.reply', 'privacy_policy', text, undefined, 'HTML')
  } catch (error) {
    console.error('[TelegramMentor] privacy error:', error)
    const payload = await buildPreviousMenuPayload(
      ctx,
      await resolveLinkedUserIdFromContext(ctx),
    ).catch(() => welcomeMessage())
    await planMessage(
      ctx,
      'ctx.reply',
      'privacy_policy_fallback_menu',
      payload.text,
      payload.reply_markup,
      payload.parseMode,
    )
  }
}

export async function handlePrivacyBack(ctx: Context): Promise<void> {
  const callbackMessage =
    ctx.callbackQuery && 'message' in ctx.callbackQuery
      ? ctx.callbackQuery.message
      : undefined
  const callbackText =
    callbackMessage
      ? 'text' in callbackMessage
        ? callbackMessage.text
        : undefined
      : undefined

  if (!isPrivacyScreenText(callbackText)) {
    return
  }

  const payload = await buildPreviousMenuPayload(
    ctx,
    await resolveLinkedUserIdFromContext(ctx),
  )

  try {
    await ctx.editMessageText?.(payload.text, {
      parse_mode: payload.parseMode ?? 'HTML',
      reply_markup: payload.reply_markup,
    })
    return
  } catch (error) {
    console.warn('[TelegramMentor] privacy back edit failed:', error)
  }

  await planMessage(
    ctx,
    'ctx.reply',
    'privacy_back_restore_menu',
    payload.text,
    payload.reply_markup,
    payload.parseMode,
  )
}
