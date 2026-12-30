import { formatKyivTime } from '../../utils/zoomDateTime.utils'
import { formatUkrDate, getSessionBadgeClass, isGroupPracticeSession } from '../../zoom.utils'
import { CommerceStatusLabel } from './CommerceStatusLabel'

import type { SessionCardCtx } from './useSessionCard'

function formatCompletedGroupPracticeDateTime(
  scheduledAt: string,
  durationMinutes?: number,
): string {
  const startLabel = formatUkrDate(scheduledAt).replace(', ', ' · ')
  if (!durationMinutes || durationMinutes <= 0) return startLabel

  const endTime = formatKyivTime(new Date(new Date(scheduledAt).getTime() + durationMinutes * 60_000))
  return `${startLabel}–${endTime}`
}

export function SessionCardHeader({ ctx }: { ctx: SessionCardCtx }) {
  const { detailStatusBadge, detailTitle, detailTypeBadge, isCompletedGroupPractice, isGroupPractice, mode, onClose, session, showCloseControl, statusVariant, userId } = ctx
  return (
    <>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${getSessionBadgeClass(session)}`}>
              {detailTypeBadge}
            </span>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${statusVariant.badgeClass}`}>
              {isGroupPractice ? detailStatusBadge : <CommerceStatusLabel label={detailStatusBadge} />}
            </span>
          </div>
          <h3 className={['mt-2 text-[15px] font-semibold leading-snug', statusVariant.textClass].join(' ')}>
            {detailTitle}
          </h3>
          <p className="text-[12px] text-white/50 mt-0.5">
            {isCompletedGroupPractice
              ? formatCompletedGroupPracticeDateTime(session.scheduledAt, session.durationMinutes)
              : formatUkrDate(session.scheduledAt)}
          </p>
          {mode === 'coach' && isGroupPracticeSession(session) && session.previousScheduledAt && (
            <div className="mt-1 text-[11px] font-semibold text-sky-200"><p>ПЕРЕНЕСЕНО · Було: {formatUkrDate(session.previousScheduledAt)}</p><p>Перенесено: {session.rescheduledAt ? formatUkrDate(session.rescheduledAt) : 'недоступно'}</p></div>
          )}
          {session.durationMinutes && !isCompletedGroupPractice && (
            <p className="text-[11px] text-white/30 mt-0.5">{session.durationMinutes} хв</p>
          )}
        </div>
        {showCloseControl && (
          <button
            onClick={onClose}
            className="text-white/30 hover:text-white/60 text-lg leading-none flex-shrink-0"
          >
            ×
          </button>
        )}
      </div>

      {mode === 'coach' && isGroupPracticeSession(session) && (
        <div className="mb-3 space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/75">
          <p className="font-semibold">Учасники</p>
          {session.attendees?.length ? session.attendees.map((attendee) => (
            <div key={attendee.userId}><p>{attendee.name?.trim() || 'Учасник'} · ЗАПИСАНИЙ</p><p>{attendee.question?.trim() || 'БЕЗ ПИТАННЯ'}</p></div>
          )) : <p>Немає записаних учасників</p>}
        </div>
      )}
    </>
  )
}

export function SessionCardCoachActions({ ctx }: { ctx: SessionCardCtx }) {
  const { individualParticipantName, individualPresentation, isIndividual, isIndividualSlot, isPrivate, isTerminalCoachGroupPractice, maxSlots, mode, paymentBadgeLabel, session, showsGroupCapacity } = ctx
  return (
    <>
      {mode === 'coach' && (
        <div className="mb-3 flex flex-wrap gap-2">
          {(isIndividual || isPrivate) && !isIndividualSlot && individualParticipantName && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-white/50">
              Учасник: {individualParticipantName}
            </span>
          )}
          {showsGroupCapacity && !isTerminalCoachGroupPractice && session.attendeesCount !== undefined && maxSlots !== undefined && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-white/50">
              {session.attendeesCount} / {maxSlots} заброньовано
            </span>
          )}
          {paymentBadgeLabel && !isTerminalCoachGroupPractice && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-white/70">
              <CommerceStatusLabel label={paymentBadgeLabel} />
            </span>
          )}
          {individualPresentation?.kind === 'INDIVIDUAL_SESSION' && session.commerceStatus === 'PAID' && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-200">
              Оплата: Оплачено
            </span>
          )}
          {individualPresentation?.kind === 'INDIVIDUAL_SESSION' && session.zoomLink && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-100">
              Zoom: Посилання готове
            </span>
          )}
          {session.notifiedAt24h && !isTerminalCoachGroupPractice && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-500/10 text-teal-400/80">
              ✓ 24h надіслано
            </span>
          )}
          {session.notifiedAt2h && !isTerminalCoachGroupPractice && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-500/10 text-teal-400/80">
              ✓ 2h надіслано
            </span>
          )}
        </div>
      )}
    </>
  )
}

export function SessionCardNotices({ ctx }: { ctx: SessionCardCtx }) {
  const { cancelError, commercePresentation, individualParticipantName, individualPresentation, isCancelledIndividualSlot, isExpiredIndividualSlot, isExpiredIndividualSlotUnavailable, isIndividual, isIndividualSlot, isPrivate, mode, session } = ctx
  return (
    <>
      {mode === 'user' && session.goalText && (
        <p className="text-[12px] text-white/60 bg-white/[0.03] rounded-lg px-3 py-2 mb-3">
          {session.goalText}
        </p>
      )}

      {mode === 'user' && (isIndividual || isPrivate) && commercePresentation.detail && (
        <div className="mb-3 rounded-xl border border-sky-300/20 bg-sky-500/[0.08] px-3 py-2 text-[12px] leading-snug text-sky-100">
          {commercePresentation.detail}
        </div>
      )}

      {isExpiredIndividualSlotUnavailable && (
        <div className="mb-3 rounded-xl border border-rose-300/20 bg-rose-500/[0.08] px-3 py-2 text-[12px] leading-snug text-rose-100">
          <p className="font-semibold">СЛОТ НЕДОСТУПНИЙ</p>
          <p className="mt-1 text-rose-100/80">Обери інший доступний час для нового запиту.</p>
        </div>
      )}

      {mode === 'coach' && isIndividualSlot && (
        <div className="mb-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[12px] leading-snug text-white/70">
          <p className="font-semibold text-white/90">{isCancelledIndividualSlot ? 'Скасований слот' : isExpiredIndividualSlot ? 'Слот завершився' : 'Вільний слот'}</p>
          {isCancelledIndividualSlot ? (
            <>
              <p className="mt-1">Слот було скасовано.</p>
              <p className="mt-1">Він не має записів, оплат чи історії участі.</p>
            </>
          ) : isExpiredIndividualSlot ? (
            <>
              <p className="mt-1">На цей час ніхто не записався.</p>
              <p className="mt-1">Слот автоматично завершився.</p>
              <p className="mt-1">Додаткових дій не потрібно.</p>
            </>
          ) : (
            <>
              <p className="mt-1">Це вільний слот у твоїй доступності.</p>
              <p className="mt-1">Користувач ще не записався.</p>
            </>
          )}
          {session.topic && session.topic !== 'Індивідуальна сесія' && (
            <p className="mt-2 text-white/50">Тема: {session.topic}</p>
          )}
        </div>
      )}

      {mode === 'coach' && individualPresentation?.kind === 'INDIVIDUAL_SESSION' && (
        <div className="mb-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[12px] leading-snug text-white/70">
          {individualParticipantName && <p>Учасник: {individualParticipantName}</p>}
          {session.topic && <p className={individualParticipantName ? 'mt-1' : ''}>Тема: {session.topic}</p>}
          {individualPresentation.state === 'INDIVIDUAL_SESSION_PASSED' && (
            <>
              <p className="mt-2 font-semibold text-white/90">Сесію завершено</p>
            </>
          )}
        </div>
      )}

      {cancelError && <p role="alert" className="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-100">{cancelError}</p>}
    </>
  )
}
