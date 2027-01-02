import type { MutableRefObject, ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

import type { MicroTask } from '@/features/microTask/types/types'
import type { ZoomCalendarSession } from '../../zoom.types'
import { isToday } from '../../zoom.utils'
import { formatKyivTime } from '../../utils/zoomDateTime.utils'

import { UK_DAY_SHORT } from './calendarDates'
import type { UserDailyCycle } from './UserDayEvents'
import { countLabel, getUserDayCountLabel } from './userSessionPresentation'

export interface UserWeekDay {
  day: Date
  index: number
  key: string
  sessions: ZoomCalendarSession[]
  tasks: MicroTask[]
}

interface UserWeekViewProps {
  userWeekDays: UserWeekDay[]
  userPresentationMode: 'week' | 'day' | 'list'
  selectedUserDayKey: string
  expandedUserDayKeys: string[]
  daySectionRefs: MutableRefObject<Record<string, HTMLElement | null>>
  dailyCycle?: UserDailyCycle
  dailyCycleState?: 'loading' | 'error'
  nearestSlotsMessage: string | null
  toggleUserDay: (dayKey: string) => void
  findNearestAvailableSlots: () => void
  nextPeriod: () => void
  renderUserTask: (task: MicroTask, index: number) => ReactNode
  renderDailySessions: (dayKey: string, daytime: ReactNode, night: ReactNode) => ReactNode
  renderUserSessionCard: (session: ZoomCalendarSession) => ReactNode
}

/** Week presentation of the user calendar: list mode or collapsible day sections. */
export function UserWeekView({
  userWeekDays, userPresentationMode, selectedUserDayKey, expandedUserDayKeys, daySectionRefs,
  dailyCycle, dailyCycleState, nearestSlotsMessage, toggleUserDay, findNearestAvailableSlots, nextPeriod,
  renderUserTask, renderDailySessions, renderUserSessionCard,
}: UserWeekViewProps) {
  const renderDay = (key: string, tasks: MicroTask[], sessions: ZoomCalendarSession[]) => {
    const ordered = [...sessions].sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
    const isNight = (session: ZoomCalendarSession) => Boolean(dailyCycle) && formatKyivTime(new Date(session.scheduledAt)) > (dailyCycle?.eveningTime ?? '')
    return renderDailySessions(
      key,
      <>{tasks.map(renderUserTask)}{ordered.filter(session => !isNight(session)).map(renderUserSessionCard)}</>,
      <>{ordered.filter(isNight).map(renderUserSessionCard)}</>,
    )
  }
  const visibleUserWeekDays = userPresentationMode === 'day'
    ? userWeekDays.filter(({ key }) => key === selectedUserDayKey)
    : userWeekDays

  return (
      <div className="space-y-2 pb-4" data-zoom-week-view="user-vertical">
        {userPresentationMode === 'list' ? (
          <section className="space-y-2" aria-label="Список сесій" data-user-calendar-list="true">
            {userWeekDays.map(({ day, index, key, tasks, sessions: daySessions }) => (
              <div key={key} className="space-y-2">
                {(tasks.length > 0 || daySessions.length > 0 || ((dailyCycle || dailyCycleState === 'loading') && key === selectedUserDayKey)) && <p className="pl-[4.25rem] text-[10px] font-semibold uppercase tracking-[0.08em] text-sky-100/60">{UK_DAY_SHORT[index]} · {day.getDate()}.{String(day.getMonth() + 1).padStart(2, '0')}</p>}
                {renderDay(key, tasks, daySessions)}
              </div>
            ))}
          </section>
        ) : (() => {
          const daysToRender = visibleUserWeekDays.filter(({ key, sessions, tasks }) => sessions.length > 0 || tasks.length > 0 || userPresentationMode === 'day' || (Boolean(dailyCycle || dailyCycleState) && key === selectedUserDayKey))
          if (daysToRender.length === 0) {
            return (
              <section data-zoom-week-empty="user" data-zoom-week-empty-compact="true" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.025] px-3 py-2">
                <p className="text-xs text-white/60">На вибраний день сесій немає.</p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={findNearestAvailableSlots} className="whitespace-nowrap rounded-lg border border-sky-300/25 px-2.5 py-1.5 text-[10px] font-semibold text-sky-100">НАЙБЛИЖЧІ СЛОТИ</button>
                  <button type="button" onClick={nextPeriod} className="whitespace-nowrap rounded-lg border border-white/15 px-2.5 py-1.5 text-[10px] font-semibold text-white/85">НАСТУПНИЙ ТИЖДЕНЬ</button>
                </div>
                {nearestSlotsMessage && <p role="status" className="w-full text-xs text-white/55">{nearestSlotsMessage}</p>}
              </section>
            )
          }
          return daysToRender.map(({ day, index, key, sessions: daySessions, tasks }) => {
            const today = isToday(day)
            const isSelected = key === selectedUserDayKey
            const count = daySessions.length + tasks.length + (isSelected && dailyCycle ? 2 : 0)
            const checkingDaily = isSelected && dailyCycleState === 'loading'
            const isExpanded = expandedUserDayKeys.includes(key)
            return (
              <section key={key} ref={(node) => { daySectionRefs.current[key] = node }} tabIndex={-1} data-zoom-week-day={UK_DAY_SHORT[index]} data-user-week-date={key} className="scroll-mt-3 focus:outline-none">
                <div className={['flex min-h-12 items-center rounded-xl border px-3 py-2 transition', isSelected ? 'border-sky-400/70 bg-sky-500/15 shadow-[inset_0_1px_12px_rgba(56,189,248,0.08)]' : 'border-sky-400/10 bg-slate-900/55'].join(' ')} data-user-day-selected={isSelected || undefined}>
                  <button type="button" onClick={() => toggleUserDay(key)} aria-expanded={isExpanded} aria-controls={'user-day-sessions-' + key} data-user-day-header={key} className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
                    <span className="min-w-0"><span className="block text-sm font-semibold text-white">{UK_DAY_SHORT[index]} · {day.getDate()}.{String(day.getMonth() + 1).padStart(2, '0')}{today ? ' · Сьогодні' : ''}</span><span className="mt-0.5 block text-[10px] font-medium text-sky-100/60">{checkingDaily ? 'Перевірка доступу' : tasks.length || (isSelected && dailyCycle) ? countLabel(count, 'подія', 'події', 'подій') : getUserDayCountLabel(daySessions.length)}</span></span>
                    <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-sky-100/75"><span>{checkingDaily ? '…' : count}</span><ChevronDown className={['h-4 w-4 transition-transform', isExpanded ? 'rotate-180' : ''].join(' ')} aria-hidden="true" /></span>
                  </button>
                </div>
                {isExpanded && <div id={'user-day-sessions-' + key} className="relative mt-2 space-y-2 before:absolute before:bottom-3 before:left-[3.25rem] before:top-3 before:w-px before:bg-sky-300/20">{renderDay(key, tasks, daySessions)}</div>}
              </section>
            )
          })
        })()}
      </div>
  )
}
