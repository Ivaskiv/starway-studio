import { TestPaymentButton } from '@/features/subscription/components/TestPaymentButton'
import { openExternalPaymentUrl } from '@/features/subscription/utils/openExternalPaymentUrl'

import { isPastDate } from '../../zoom.utils'

import { BookingStatus } from './BookingStatus'
import { PRIMARY_BOOKING_BUTTON_CLASS } from './booking-ui'
import { CommerceStatusLabel } from './CommerceStatusLabel'

import type { SessionCardCtx } from './useSessionCard'

export function SessionCardBooking({ ctx }: { ctx: SessionCardCtx }) {
  const { activateFocusSimulation, activatingSimulation, booking, bookingPrivate, canRepeatExpiredIndividualBooking, canUnbook, cancelingPrivate, focusSimulation, handleUnbook, hasCommerceState, hasFocusAccess, isBattleReview, isExpiredIndividualRequest, isGroupPractice, isIndividual, isIntensive, isOccupiedForUser, isPrivate, isTerminalGroupPractice, mode, onAddToCalendar, onClose, onFindAvailableSlots, onRequestBooking, onRestrictedGroupAction, paymentBadgeLabel, pendingPaymentAmount, session, simulationFailed, unbooking } = ctx
  return (
    <>
      {mode === 'user' && !isPastDate(session.scheduledAt) && (
        <>
          {isBattleReview && session.commerceStatus === 'APPROVED_PENDING_PAYMENT'
            && session.isMyPendingPayment && session.checkoutUrl && (
              <button
                onClick={() => openExternalPaymentUrl(session.checkoutUrl!)}
                className={`mb-2 text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
              >
                ОПЛАТИТИ
              </button>
            )}
        </>
      )}

      {/* Booking UI — user mode only */}
      {mode === 'user' && (!isPastDate(session.scheduledAt) || isExpiredIndividualRequest) && !isBattleReview && !isTerminalGroupPractice
        && !((isIndividual || isPrivate) && (session.status === 'COMPLETED' || session.status === 'CANCELLED')) && (
        <div className="mb-3">
          {isPrivate && (
            <div className="flex flex-col gap-2">
              {session.isMyBooking ? (
                <BookingStatus
                  session={session}
                  onAddToCalendar={onAddToCalendar}
                  onUnbook={canUnbook ? () => void handleUnbook() : undefined}
                  unbookDisabled={!canUnbook || unbooking || cancelingPrivate}
                  unbookLoading={unbooking || cancelingPrivate}
                />
              ) : session.isMyPendingPayment || hasCommerceState ? (
                <span className="self-start rounded-full bg-amber-500/10 px-2 py-1 text-[12px] text-amber-200">
                  <CommerceStatusLabel label={paymentBadgeLabel} />
                </span>
              ) : isOccupiedForUser ? (
                <span className="self-start rounded-full bg-white/[0.05] px-2 py-1 text-[12px] text-white/35">
                  Зайнято
                </span>
              ) : (
                <button
                  onClick={() => onRequestBooking?.(session)}
                  disabled={bookingPrivate}
                  className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                >
                   Записатись
                </button>
              )}
            </div>
          )}
          {isGroupPractice && (
            session.isMyBooking ? (
              <div className="flex flex-col gap-2">
                <BookingStatus
                  session={session}
                  onAddToCalendar={onAddToCalendar}
                  onUnbook={canUnbook ? () => void handleUnbook() : undefined}
                  unbookDisabled={!canUnbook || unbooking}
                  unbookLoading={unbooking}
                />
                {session.myQuestion ? (
                  <div className="rounded-lg border border-emerald-400/15 bg-emerald-500/[0.06] px-3 py-2 text-[12px] text-emerald-100">
                    <p className="font-semibold">Твоє питання: {session.myQuestion.text}</p>
                    <p className="mt-1 text-emerald-100/70">№{session.myQuestion.position} у черзі</p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRequestBooking?.(session)}
                    className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                  >
                    Додати питання
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  if (hasFocusAccess === false) {
                    onRestrictedGroupAction?.()
                    return
                  }
                  onRequestBooking?.(session)
                }}
                disabled={booking}
                className={`text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
              >
                {hasFocusAccess === false
                  ? 'АКТИВУВАТИ ДОСТУП'
                  : booking ? 'Додаємо...' : 'ЗАПИСАТИСЯ НА ПРАКТИКУ'}
              </button>
              {hasFocusAccess === false && focusSimulation?.available && (
                <button type="button" disabled={activatingSimulation} onClick={() => void activateFocusSimulation({ sessionId: session.id })} className="rounded-xl border border-sky-300/40 px-3 py-2 text-[12px] text-sky-100 disabled:opacity-50">
                  {activatingSimulation ? 'АКТИВАЦІЯ…' : 'ТЕСТОВА ОПЛАТА · 1 ГРН'}
                </button>
              )}
              {hasFocusAccess === false && !focusSimulation?.available && <TestPaymentButton />}
              {simulationFailed && <p role="alert" className="text-xs text-rose-300">Не вдалося виконати тестову активацію. Спробуйте ще раз.</p>}
              </div>
            )
          )}

          {isIndividual && (
            <div className="flex flex-col gap-2">
              {session.commerceStatus === 'APPROVED_PENDING_PAYMENT' && session.priceCents !== undefined && (
                <div className="flex items-center justify-between text-[12px] text-white/50">
                  <span>Оплата</span>
                  <span className="font-semibold text-amber-200">
                    {pendingPaymentAmount}
                  </span>
                </div>
              )}
              {session.isMyBooking ? (
                <BookingStatus
                  session={session}
                  onAddToCalendar={onAddToCalendar}
                  onUnbook={canUnbook ? () => void handleUnbook() : undefined}
                  unbookDisabled={!canUnbook || unbooking || cancelingPrivate}
                  unbookLoading={unbooking || cancelingPrivate}
                />
              ) : canRepeatExpiredIndividualBooking ? (
                <button
                  type="button"
                  onClick={() => onRequestBooking?.(session)}
                  className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                >
                  ЗАБРОНЮВАТИ ЗНОВУ
                </button>
              ) : isExpiredIndividualRequest ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onFindAvailableSlots?.();
                  }}
                  className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                >
                  ОБРАТИ ІНШИЙ ЧАС
                </button>
              ) : !(session.isMyPendingPayment || hasCommerceState) && (
                isOccupiedForUser ? (
                  <span className="text-[12px] px-2 py-1 rounded-full bg-white/[0.05] text-white/30 self-start">
                    Зайнято
                  </span>
                ) : (
                  <button
                    onClick={() => onRequestBooking?.(session)}
                    disabled={booking || (session.remainingSlots ?? 1) <= 0}
                    className={`self-start text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
                  >
                    {booking ? 'Бронюємо...' : 'Забронювати слот'}
                  </button>
                )
              )}
            </div>
          )}

          {isIntensive && !session.isMyBooking && (
            <button
              onClick={() => onRequestBooking?.(session)}
              disabled={booking}
              className={`text-[13px] transition-all ${PRIMARY_BOOKING_BUTTON_CLASS}`}
            >
              {booking ? 'Реєстрація...' : '+ Зареєструватись'}
            </button>
          )}
          {isIntensive && session.isMyBooking && (
            <BookingStatus
              session={session}
              onAddToCalendar={onAddToCalendar}
              onUnbook={canUnbook ? () => void handleUnbook() : undefined}
              unbookDisabled={!canUnbook || unbooking || cancelingPrivate}
              unbookLoading={unbooking || cancelingPrivate}
            />
          )}
        </div>
      )}
    </>
  )
}
