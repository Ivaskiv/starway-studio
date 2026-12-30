import { prisma } from '../../../db/client.js'
import { sendDedupedTelegramMessage } from '../../../lib/telegram.js'
import { stankeyManifest } from '@/products/stankey/product.manifest.js'
import { stankeyContent } from '@/products/stankey/config/stankey.content.js'
import { absystemButtons } from '@/products/absystem/config/content.js'
import { getTelegramProductContext } from '@/content/telegram.product-context.js'
import { createWayForPayCheckout, type StankeyPlanId } from '../../subscriptions/payments/wayforpay/checkout.js'
import type { Context } from 'telegraf'
import type { InlineKeyboardMarkup } from 'telegraf/types'
import { planMessage } from '../conversation/delivery/planDelivery.js'

type BillingMarkup = InlineKeyboardMarkup

const billingCopy = stankeyContent.telegram.billing
const CURRENCY_SYMBOLS: Record<string, string> = { UAH: '₴' }

function formatAmount(amount: number, currency: string): string {
  return `${new Intl.NumberFormat('uk-UA').format(amount)} ${CURRENCY_SYMBOLS[currency] ?? currency}`
}

// Saving of the quarterly plan versus the same number of single months, derived from the manifest.
function resolveQuarterlySaving(): { planId: StankeyPlanId; title: string; saving: number } | null {
  const plans = stankeyManifest.pricing.plans
  const monthly = plans.find((plan) => plan.id === 'monthly')
  const quarterly = plans.find((plan) => plan.id === 'quarterly')
  if (!monthly || !quarterly || !monthly.durationDays || !quarterly.durationDays) return null
  const saving = monthly.price * (quarterly.durationDays / monthly.durationDays) - quarterly.price
  return saving > 0 ? { planId: quarterly.id, title: quarterly.title, saving } : null
}

function buildPlansKeyboard(): BillingMarkup {
  const currency = stankeyManifest.pricing.currency
  const better = resolveQuarterlySaving()
  const rows: BillingMarkup['inline_keyboard'] = stankeyManifest.pricing.plans.map((plan) => ([
    {
      text: `${plan.title} · ${formatAmount(plan.price, currency)}${better?.planId === plan.id ? ` · ${billingCopy.betterTag}` : ''}`,
      callback_data: `pay_stankey_${plan.id}`,
    },
  ]))
  rows.push([{ text: stankeyContent.telegram.buttons.notNow, callback_data: 'dismiss_task' }])
  return { inline_keyboard: rows }
}

// A button tap updates the message in place; a message that cannot be edited falls back to a new one.
async function showBillingScreen(ctx: Context, transition: string, text: string, markup: BillingMarkup) {
  if (ctx.callbackQuery?.message) {
    try {
      await planMessage(ctx, 'ctx.editMessageText', transition, text, markup)
      return
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      if (reason.includes('message is not modified')) return
    }
  }
  await planMessage(ctx, 'ctx.reply', transition, text, markup)
}

export async function handleBillingPaywall(ctx: Context, _userId: string) {
  const better = resolveQuarterlySaving()
  const currency = stankeyManifest.pricing.currency
  const lines = [
    `<b>${absystemButtons.restoreAccess}</b>`,
    '',
    ...billingCopy.paywallLines,
    ...(better ? ['', billingCopy.savingLine(better.title, formatAmount(better.saving, currency))] : []),
  ]
  await showBillingScreen(ctx, 'billing_paywall', lines.join('\n'), buildPlansKeyboard())
}

export async function handleBillingCheckout(ctx: Context, userId: string, planId: StankeyPlanId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  })

  const checkout = await createWayForPayCheckout({
    user: {
      id: userId,
      email: user?.email ?? null,
    },
    product: {
      id: stankeyManifest.productId,
      title: stankeyManifest.title,
    },
    plan: planId,
  })

  const planTitle = stankeyManifest.pricing.plans.find((plan) => plan.id === checkout.planId)?.title ?? ''
  await showBillingScreen(
    ctx,
    'billing_checkout',
    billingCopy.checkoutLines(planTitle, formatAmount(checkout.amount, checkout.currency)).join('\n'),
    {
      inline_keyboard: [
        [{ text: billingCopy.goToPay, url: checkout.checkoutUrl }],
        [{ text: billingCopy.changePlan, callback_data: 'open_paid_checkout' }],
      ],
    },
  )

  return checkout
}

export async function sendBillingSuccessTelegramMessage(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      telegramChatId: true,
      telegramLinks: {
        where: { isActive: true, chatId: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { chatId: true },
      },
    },
  })

  const chatId = user?.telegramChatId ?? user?.telegramLinks[0]?.chatId ?? null
  if (!chatId) {
    return false
  }

  return sendDedupedTelegramMessage(
    chatId,
    getTelegramProductContext('stankey').copy.activation.join('\n'),
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: billingCopy.openStarway, callback_data: 'open_course' }],
        ],
      },
    },
  )
}
