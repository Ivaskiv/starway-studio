import { openExternalPaymentUrl } from '@/features/subscription/utils/openExternalPaymentUrl'

import { formatUkrDate } from '../../zoom.utils'

import { PRIMARY_BOOKING_BUTTON_CLASS } from './booking-ui'

import type { SessionCardCtx } from './useSessionCard'

export function SessionCardPendingPayment({ ctx }: { ctx: SessionCardCtx }) {
  const { cancelError, cancelingCommerceRequest, commercePresentation, handleCancelCommerceRequest, onClose, pendingPaymentAmount, pendingPaymentDeadlineLabel, session } = ctx
  return (
    <div className="rounded-2xl border border-amber-300/25 bg-[#0d1117] p-4 shadow-[0_18px_60px_rgba(0,0,0,0.38)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-violet-300">
            {commercePresentation.label}
          </p>
          <h3 className="mt-1 truncate text-[16px] font-semibold text-white">
            {session.topic || 'Zoom-сесія'}
          </h3>
          <p className="mt-1 text-[12px] text-white/55">
            {formatUkrDate(session.scheduledAt)}
            {session.durationMinutes ? ` · ${session.durationMinutes} хв` : ''}
          </p>
          {session.coach && <p className="mt-1 text-[12px] text-white/70">{session.coach.name}</p>}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Закрити"
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-lg text-white/50 transition hover:text-white"
        >
          ×
        </button>
      </div>

      <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-400/[0.08] p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] font-semibold text-amber-200">
            Оплата
          </span>

          {pendingPaymentAmount && (
            <span className="text-[14px] font-bold text-white">
              {pendingPaymentAmount}
            </span>
          )}
        </div>

        <p className="mt-2 text-[12px] leading-relaxed text-white/70">
          Цей час тимчасово заброньований за тобою.
        </p>

        <p className="mt-1 text-[11px] leading-relaxed text-amber-100/75">
          Після цього бронювання автоматично скасується, а час стане доступним для інших.
        </p>

        {pendingPaymentDeadlineLabel && (
          <p className="mt-2 text-[11px] font-semibold text-amber-100">
            Заверши оплату до {pendingPaymentDeadlineLabel}.
          </p>
        )}
      </div>

      {session.goalText && (
        <div className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
          <p className="text-[10px] uppercase tracking-[0.1em] text-white/35">
            Твоє питання
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-white/70">
            {session.goalText}
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={() => openExternalPaymentUrl(session.checkoutUrl!)}
        className={`mt-4 w-full text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
      >
        ОПЛАТИТИ
      </button>

      <button
        type="button"
        onClick={() => void handleCancelCommerceRequest()}
        disabled={cancelingCommerceRequest || !session.commerceRequestId}
        className="mt-2 w-full rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-[13px] font-semibold text-red-100 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {cancelingCommerceRequest ? 'СКАСОВУЄМО…' : 'СКАСУВАТИ ЗАПИТ'}
      </button>

      {cancelError && <p role="alert" className="mt-2 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-100">{cancelError}</p>}

      <p className="mt-2 text-center text-[10px] text-white/35">
        Zoom-посилання стане доступним після підтвердження оплати.
      </p>
    </div>
  )
}
