import { prisma } from '../../../db/client.js'
import { processEcosystemPayment } from '../../../modules/subscriptions/payments/business/processing.js'
import { sendTrialZoomPaymentSuccessTelegramMessage } from '../../../modules/subscriptions/payments/callback/notifications.js'

export async function resolvePaymentAdminTarget(rawCallbackData: string): Promise<{
  userId: string
  orderReference: string | null
  productCode: string | null
  amount: number
  currency: string
} | null> {
  const parts = rawCallbackData.split(':')
  const firstPayloadPart = parts[2] ?? ''
  const secondPayloadPart = parts[3] ?? ''

  if (!firstPayloadPart || firstPayloadPart === 'missing_checkout_token') {
    return null
  }

  if (secondPayloadPart) {
    const legacyCheckout = await prisma.checkoutSession.findFirst({
      where: {
        userId: firstPayloadPart,
        orderReference: secondPayloadPart,
      },
      select: {
        userId: true,
        orderReference: true,
        productCode: true,
        amount: true,
        currency: true,
      },
    })

    return (
      legacyCheckout ?? {
        userId: firstPayloadPart,
        orderReference: secondPayloadPart,
        productCode: null,
        amount: 0,
        currency: 'UAH',
      }
    )
  }

  return prisma.checkoutSession.findUnique({
    where: { token: firstPayloadPart },
    select: {
      userId: true,
      orderReference: true,
      productCode: true,
      amount: true,
      currency: true,
    },
  })
}

export type FocusPaymentIssueVerification =
  | {
      status: 'CONFIRMED'
      userId: string
      checkoutId: string
    }
  | {
      status: 'NOT_CONFIRMED'
      userId: string
      checkoutId: string
    }
  | {
      status: 'STALE'
    }

/**
 * Resolves the deny action against the canonical checkout and the records
 * written only after WayForPay signature verification. This is intentionally
 * read-only: an OPS review must never alter payment or entitlement state.
 */
export async function verifyFocusPaymentIssue(rawCallbackData: string): Promise<FocusPaymentIssueVerification> {
  const target = await resolvePaymentAdminTarget(rawCallbackData)
  if (!target?.userId || !target.orderReference) {
    return { status: 'STALE' }
  }

  const checkout = await prisma.checkoutSession.findFirst({
    where: {
      userId: target.userId,
      orderReference: target.orderReference,
    },
    select: {
      id: true,
      userId: true,
      orderReference: true,
      amount: true,
      currency: true,
      productCode: true,
    },
  })

  if (!checkout || checkout.productCode.trim().toLowerCase() !== 'focus') {
    return { status: 'STALE' }
  }

  const [payment, capture] = await Promise.all([
    prisma.paymentLog.findUnique({
      where: { orderReference: checkout.orderReference },
      select: { userId: true, status: true, processedAt: true },
    }),
    prisma.wayForPayCapture.findUnique({
      where: { orderReference: checkout.orderReference },
      select: { signedAmount: true, currency: true, providerStatus: true },
    }),
  ])

  const paymentConfirmed =
    payment?.userId === checkout.userId &&
    payment.status === 'SUCCESS' &&
    payment.processedAt !== null
  const captureConfirmed =
    capture?.providerStatus === 'Approved' &&
    Number(capture.signedAmount) === checkout.amount &&
    capture.currency === checkout.currency

  return {
    status: paymentConfirmed || captureConfirmed ? 'CONFIRMED' : 'NOT_CONFIRMED',
    userId: checkout.userId,
    checkoutId: checkout.id,
  }
}

export async function activateTrialZoomFromValidatedPayment(input: {
  userId: string
  orderReference: string
  amount: number
  currency: string
}): Promise<{ success: boolean; alreadyActive: boolean; message: string }> {
  const payment = await prisma.paymentLog.findUnique({
    where: { orderReference: input.orderReference },
    select: { id: true, status: true },
  })

  if (!payment || payment.status !== 'SUCCESS') {
    return {
      success: false,
      alreadyActive: false,
      message: 'PAYMENT_EVIDENCE_NOT_VALIDATED',
    }
  }

  const existingTrial = await prisma.productSubscription.findFirst({
    where: {
      userId: input.userId,
      status: 'trial',
      trialEndsAt: { gt: new Date() },
      product: {
        is: {
          code: { equals: 'trial_zoom', mode: 'insensitive' },
        },
      },
    },
    select: { id: true },
  })

  if (existingTrial) {
    return {
      success: true,
      alreadyActive: true,
      message: 'TRIAL_ALREADY_ACTIVE',
    }
  }

  const result = await processEcosystemPayment(
    'trial_zoom',
    'single',
    input.userId,
    {
      amount: input.amount,
      currency: input.currency,
      payRef: input.orderReference,
      orderReference: input.orderReference,
    }
  )

  if (result.status !== 'approved') {
    return {
      success: false,
      alreadyActive: false,
      message: result.reason ?? 'TRIAL_ZOOM_ACTIVATION_FAILED',
    }
  }

  await sendTrialZoomPaymentSuccessTelegramMessage({
    userId: input.userId,
    orderReference: input.orderReference,
  }).catch(() => undefined)

  return {
    success: true,
    alreadyActive: false,
    message: 'TRIAL_ZOOM_ACTIVATED',
  }
}
