import type { CalendarView, ZoomCalendarSession } from '../../zoom.types'
import { getSlotDotClass, isPastDate, isToday, isZoomLinkActive, sessionStatusVariant } from '../../zoom.utils'
import type { useCalendar } from '../../hooks/useCalendar'
import { KYIV_TIMEZONE } from '../../utils/zoomDateTime.utils'

import { UK_DAY_SHORT } from './calendarDates'
import { getWeekSessionDetails } from './userSessionPresentation'

type CalendarState = ReturnType<typeof useCalendar>

/** Banner with today's session, coach mode only. */
export function CoachTodayBanner({ todaySession }: { todaySession: ZoomCalendarSession }) {
  return (
      <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-white/10 bg-white/[0.04]">
        <div>
          <p className="text-[11px] text-white/40 mb-0.5">Сьогодні</p>
          <p className="text-[13px] font-medium text-white">
            {new Date(todaySession.scheduledAt).toLocaleTimeString('uk-UA', {
              timeZone: KYIV_TIMEZONE,
              hour: '2-digit',
              minute: '2-digit',
            })}
            {' — '}
            {todaySession.topic}
          </p>
        </div>
        {todaySession.zoomLink ? (
          <a
            href={isZoomLinkActive(todaySession.scheduledAt) ? todaySession.zoomLink : undefined}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!isZoomLinkActive(todaySession.scheduledAt)}
            className={[
              'flex-shrink-0 px-3 py-1.5 rounded-lg border text-[12px] font-semibold transition-all',
              isZoomLinkActive(todaySession.scheduledAt)
                ? 'bg-[rgba(var(--accent-rgb),0.12)] border-[rgba(var(--accent-rgb),0.3)] text-[rgb(var(--accent-rgb))] hover:bg-[rgba(var(--accent-rgb),0.2)]'
                : 'border-white/10 text-white/25 cursor-not-allowed pointer-events-none',
            ].join(' ')}
          >
            Zoom-посилання
          </a>
        ) : null}
      </div>
  )
}

interface CoachToolbarProps {
  view: CalendarView
  setView: (view: CalendarView) => void
  prevPeriod: () => void
  nextPeriod: () => void
  periodLabel: string
}

/** Week/month switch and period arrows of the coach calendar. */
export function CoachToolbar({ view, setView, prevPeriod, nextPeriod, periodLabel }: CoachToolbarProps) {
  return (
      <div className="flex items-center justify-between">
        <div className="flex gap-1">
          {(['week', 'month'] as CalendarView[]).map(v => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={[
                'px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all',
                view === v
                  ? 'bg-white/10 text-white'
                  : 'text-white/40 hover:text-white/70 hover:bg-white/[0.05]',
              ].join(' ')}
            >
              {v === 'month' ? 'Місяць' : 'Тиждень'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={prevPeriod}
            className="w-7 h-7 rounded-lg border border-white/10 text-white/50 hover:text-white/80 hover:bg-white/[0.06] transition-all flex items-center justify-center text-[14px]"
          >
            ←
          </button>
          <span className="text-[13px] font-medium text-white/80 min-w-[160px] text-center">
            {periodLabel}
          </span>
          <button
            onClick={nextPeriod}
            className="w-7 h-7 rounded-lg border border-white/10 text-white/50 hover:text-white/80 hover:bg-white/[0.06] transition-all flex items-center justify-center text-[14px]"
          >
            →
          </button>
        </div>
      </div>
  )
}

interface CalendarGridProps {
  sessionsOnDay: CalendarState['sessionsOnDay']
  handleDayClick: CalendarState['handleDayClick']
}

/** Month grid with one dot per session. */
export function CalendarMonthGrid({ monthGrid, sessionsOnDay, handleDayClick, isUserMode }: CalendarGridProps & { monthGrid: CalendarState['monthGrid']; isUserMode: boolean }) {
  return (
      <div className="rounded-xl border border-white/[0.07] overflow-hidden">
        <div className="grid grid-cols-7">
          {UK_DAY_SHORT.map(d => (
            <div key={d} className="py-2 text-center text-[11px] font-semibold text-white/30 bg-white/[0.02]">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px bg-white/[0.05]">
          {monthGrid.map((day, i) => {
            const daySessions = sessionsOnDay(day);
            const today = isToday(day);
            const hasSession = daySessions.length > 0;
            return (
              <div
                key={i}
                onClick={() => handleDayClick(day)}
                className={[
                  'min-h-[80px] bg-[#0d1117] p-1.5',
                  hasSession ? 'bg-blue-500/10 text-white' : '',
                  day ? 'cursor-pointer hover:bg-white/[0.04] transition-colors' : 'opacity-0 pointer-events-none',
                  today ? 'ring-2 ring-inset ring-purple-500/50' : '',
                ].join(' ')}
              >
                {day && (
                  <>
                    <span className={['text-[11px] font-medium', today ? 'text-purple-400' : 'text-white/40'].join(' ')}>
                      {day.getDate()}
                    </span>
                    <div className="flex gap-1 mt-1 flex-wrap">
                      {daySessions.map(s => (
                        <span
                          key={s.id}
                          title={s.topic}
                          className="relative inline-flex items-center"
                        >
                          <span className={['w-2 h-2 rounded-full flex-shrink-0', getSlotDotClass(s, isUserMode)].join(' ')} />
                          {s.type === 'individual' && !isPastDate(s.scheduledAt) &&
                            s.remainingSlots !== undefined && s.remainingSlots > 0 &&
                            (s.attendeesCount ?? 0) > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 text-[8px] leading-none bg-teal-500 text-white rounded-full px-0.5 min-w-[10px] text-center">
                              {s.remainingSlots}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
  )
}

/** Vertical week list of the coach calendar. */
export function CoachWeekList({ weekDays, sessionsOnDay, handleDayClick, onSelectSession }: CalendarGridProps & { weekDays: Date[]; onSelectSession: (session: ZoomCalendarSession) => void }) {
  return (
      <div className="flex flex-col overflow-hidden rounded-xl border border-white/[0.07]" data-zoom-week-view="coach-vertical">
        {weekDays.map((d, i) => {
          const today = isToday(d);
          const daySessions = sessionsOnDay(d);
          return (
            <div
              key={i}
              data-zoom-week-day={UK_DAY_SHORT[i]}
              onClick={() => handleDayClick(d)}
              className={[
                'min-h-[64px] cursor-pointer border-b border-white/[0.05] bg-[#0d1117] px-3 py-2 transition-colors last:border-b-0 hover:bg-white/[0.03]',
                today ? 'bg-purple-500/[0.05]' : '',
              ].join(' ')}
            >
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-white/35">{UK_DAY_SHORT[i]}</span>
                <span className={['text-[15px] font-semibold', today ? 'text-purple-400' : 'text-white/70'].join(' ')}>
                  {d.getDate()}
                </span>
              </div>
              {daySessions.length > 0 && (
                <div className="mt-2 flex flex-col gap-1.5">
                  {daySessions.map(s => {
                    const statusVariant = sessionStatusVariant(s.battleStatus ?? s.status)
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={e => { e.stopPropagation(); onSelectSession(s) }}
                        className={[
                          'w-full rounded border px-2 py-1.5 text-left text-[12px] transition-colors',
                          statusVariant.surfaceClass,
                        ].join(' ')}
                      >
                        <span className={['block font-semibold', statusVariant.textClass].join(' ')}>
                          {new Date(s.scheduledAt).toLocaleTimeString('uk-UA', {
                            timeZone: KYIV_TIMEZONE,
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {' '}
                          {s.topic}
                        </span>
                        <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusVariant.badgeClass}`}>
                          {statusVariant.label}
                        </span>
                        {getWeekSessionDetails(s).map((detail) => (
                          <span key={detail} className="block text-[11px] font-normal text-[var(--text-muted)]">
                            {detail}
                          </span>
                        ))}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
  )
}
