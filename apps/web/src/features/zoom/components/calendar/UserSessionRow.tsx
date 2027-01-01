import { getNormalizedSessionType, getSessionMeta, getUserZoomCommercePresentation, sessionStatusVariant } from '../../zoom.utils'
import type { ZoomCalendarSession } from '../../zoom.types'
import { fmtDateTime } from '../../utils/userPanelPresentation'

import { PENDING_COACH_TEXT } from '../../content/statusHints'
import { CancelRequestAction, canCancelRequest } from './CancelRequestAction'
import { CommerceStatusLabel, hasCommerceIcon } from './CommerceStatusLabel'
import { PendingPaymentAction } from './PendingPaymentAction'
import {
  getUserDayIndicatorTone,
  getUserWeekSessionIcon,
  getUserWeekSessionSurface,
  getUserWeekSessionTime,
  getUserWeekSessionTitle,
  getUserWeekStatusClass,
  getWeekSessionDetails,
  isExpiredIndividualReservation,
} from './userSessionPresentation'

interface UserSessionRowProps {
  session: ZoomCalendarSession
  onOpen: (session: ZoomCalendarSession) => void
}

/** One Zoom session of the user calendar day: time rail on the left, card with a coloured status icon on the right. */
export function UserSessionRow({ session, onOpen }: UserSessionRowProps) {
  const statusVariant = sessionStatusVariant(session.battleStatus ?? session.status)
  const details = getWeekSessionDetails(session).filter((detail) => detail !== session.topic)
  const SessionIcon = getUserWeekSessionIcon(session)
  const isDisabledReservation = isExpiredIndividualReservation(session)
  const commerceLabel = getUserZoomCommercePresentation(session).label
  const sessionTitle = session.topic || getUserWeekSessionTitle(session)
  const sessionMeta = getSessionMeta({ type: session.type })
  // The type caption is dropped when the title already says it ("Індивідуальна" above "Індивідуальна сесія").
  const showMeta = !sessionTitle.toLowerCase().startsWith(sessionMeta.toLowerCase())
  const pendingCoachHint = commerceLabel === 'ОЧІКУЄ ДІЇ КОУЧА' ? PENDING_COACH_TEXT : null
  const [startTime, endTime] = getUserWeekSessionTime(session).split(' – ')
  const isRescheduledGroupPractice = Boolean(
    session.previousScheduledAt
      && session.isMyBooking
      && session.status === 'SCHEDULED'
      && getNormalizedSessionType(session) === 'group_practice'
      && new Date(session.scheduledAt).getTime() > Date.now(),
  )

  return (
    <article key={session.id} className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-2" data-user-calendar-session={session.id}>
      <div className="relative flex min-h-16 flex-col items-end border-r border-sky-300/25 pr-2 pt-1 text-right" data-user-time-rail="true">
        <span className="text-sm font-semibold leading-4 text-sky-100">{startTime}</span>
        {endTime && <span className="mt-1 text-xs font-medium leading-4 text-sky-100/60">{endTime}</span>}
        <span className={['absolute -right-1 top-4 h-2 w-2 rounded-full ring-4 ring-slate-950', getUserDayIndicatorTone([session])].join(' ')} aria-hidden="true" />
      </div>
      <div className="min-w-0">
      <button
        type="button"
        disabled={isDisabledReservation}
        onClick={isDisabledReservation ? undefined : () => onOpen(session)}
        aria-label={`Деталі сесії: ${session.topic}`}
        className={[
          'w-full min-w-0 rounded-xl border border-l-[3px] px-3 py-2 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.035)] transition-colors',
          isDisabledReservation ? 'cursor-not-allowed' : 'group hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400',
          getUserWeekSessionSurface(session),
        ].join(' ')}
      >
        <span className="flex min-w-0 items-start gap-2">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/15 text-white/80">
            <SessionIcon className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-nowrap items-start justify-between gap-1.5" data-user-session-meta="true">
              <span className="min-w-0 text-[10px] font-medium leading-4 text-white/60">{showMeta ? sessionMeta : null}</span>
              {!hasCommerceIcon(commerceLabel) && (
                <span className={`inline-flex max-w-[60%] shrink-0 rounded-full px-2 py-0.5 text-right text-[9px] font-semibold leading-tight ${getUserWeekStatusClass(session, statusVariant.badgeClass)}`}>
                  <CommerceStatusLabel label={commerceLabel} />
                </span>
              )}
            </span>
            <span className="mt-0.5 block break-words text-[12px] font-semibold leading-4 text-white">{sessionTitle}</span>
            {details.length > 0 && <span className="mt-0.5 block break-words text-[10px] leading-4 text-white/55">{details.join(' · ')}</span>}
            {pendingCoachHint && <span className="mt-1 block break-words text-[10px] leading-4 text-amber-200/90">{pendingCoachHint}</span>}
            {isRescheduledGroupPractice && <span className="mt-1 block break-words text-[10px] font-semibold leading-4 text-sky-200">ПЕРЕНЕСЕНО · Було: {fmtDateTime(session.previousScheduledAt!)}</span>}
          </span>
          {hasCommerceIcon(commerceLabel)
            ? <span className="shrink-0 self-center"><CommerceStatusLabel label={commerceLabel} size="lg" /></span>
            : !isDisabledReservation && <span className="mt-1 shrink-0 text-sm leading-none text-white/35 transition-colors group-hover:text-white/70" aria-hidden="true">›</span>}
        </span>
      </button>
      <PendingPaymentAction session={session} />
      {canCancelRequest(session) && <CancelRequestAction session={session} />}
      </div>
    </article>
  )
}
