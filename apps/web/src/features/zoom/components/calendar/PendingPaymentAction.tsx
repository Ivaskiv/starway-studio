import { openExternalPaymentUrl } from '@/features/subscription/utils/openExternalPaymentUrl'

import { PENDING_PAYMENT_TEXT } from '../../content/statusHints'
import type { ZoomCalendarSession } from '../../zoom.types'
import { formatIndividualTime } from '../../utils/userPanelPresentation'
import { PRIMARY_BOOKING_BUTTON_CLASS } from './booking-ui'

function formatAmount(session: ZoomCalendarSession): string | null {
  if (!session.priceCents) return null
  const currency = session.currency ?? 'EUR'
  const sign = currency === 'EUR' ? '€' : currency === 'UAH' ? 'грн' : currency
  return `${new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(session.priceCents / 100)} ${sign}`
}

/** The approved session waits for payment: the card says so, until when, and leads straight to the checkout. */
export function PendingPaymentAction({ session, now = Date.now() }: { session: ZoomCalendarSession; now?: number }) {
  if (
    session.commerceStatus !== 'APPROVED_PENDING_PAYMENT'
    || !session.isMyPendingPayment
    || session.status !== 'SCHEDULED'
  ) return null

  const deadline = session.paymentDeadline ? Date.parse(session.paymentDeadline) : null
  const isLate = (deadline !== null && deadline <= now) || Date.parse(session.scheduledAt) <= now
  const amount = formatAmount(session)
  const { checkoutUrl } = session

  return (
    <div className="mt-1.5 rounded-xl border border-amber-300/30 bg-amber-400/10 p-3" data-pending-payment={session.id}>
      <p className="text-xs font-semibold text-amber-100">{isLate ? PENDING_PAYMENT_TEXT.late : PENDING_PAYMENT_TEXT.title}</p>
      {!isLate && deadline !== null && (
        <p className="mt-0.5 text-xs text-amber-100/75">{PENDING_PAYMENT_TEXT.until(formatIndividualTime(new Date(deadline).toISOString()))}</p>
      )}
      {!isLate && checkoutUrl && (
        <button
          type="button"
          onClick={() => openExternalPaymentUrl(checkoutUrl)}
          className={`mt-2 min-h-11 w-full text-sm ${PRIMARY_BOOKING_BUTTON_CLASS}`}
        >
          {PENDING_PAYMENT_TEXT.pay(amount)}
        </button>
      )}
    </div>
  )
}
