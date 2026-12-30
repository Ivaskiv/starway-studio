import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'

import type { MicroTask } from '@/features/microTask/types/types'
import type { ZoomCalendarSession } from '../../zoom.types'
import { isSameDay } from '../../zoom.utils'

import { formatCalendarDateValue, parseCalendarDateValue, taskCalendarDate, UK_DAY_SHORT, UK_MONTH_GENITIVE } from './calendarDates'
import { getUserDayCountLabel, getUserDayIndicatorTone } from './userSessionPresentation'

export type UserCalendarPresentationMode = 'week' | 'day' | 'list'

interface UserWeekNavProps {
  weekLabel: string
  currentDate: Date
  setCurrentDate: (date: Date) => void
  prevPeriod: () => void
  nextPeriod: () => void
}

/** Week arrows, «today» button and date picker of the user calendar. */
export function UserWeekNav({ weekLabel: userWeekLabel, currentDate, setCurrentDate, prevPeriod, nextPeriod }: UserWeekNavProps) {
  return (
      <div className="flex items-center gap-1.5 border-b border-white/[0.07] pb-2">
        <button
          type="button"
          onClick={prevPeriod}
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.035] text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white"
          aria-label="Попередній тиждень"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="min-w-0 flex-1 truncate text-center text-[12px] font-semibold text-white/85">
          {userWeekLabel}
        </span>
        <button
          type="button"
          onClick={nextPeriod}
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.035] text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white"
          aria-label="Наступний тиждень"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setCurrentDate(new Date())}
          className="flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border border-sky-300/25 bg-sky-500/12 px-2.5 text-[11px] font-semibold text-sky-100 transition-colors hover:bg-sky-500/18"
        >
          СЬОГОДНІ
        </button>
        <label
          className="relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.035] text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white"
          aria-label="Обрати дату"
        >
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
          <input
            type="date"
            aria-label="Календар дат"
            value={formatCalendarDateValue(currentDate)}
            onChange={(event) => {
              const date = parseCalendarDateValue(event.currentTarget.value)
              if (date) setCurrentDate(date)
            }}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>
  )
}

interface UserWeekSelectorProps {
  weekDays: Date[]
  currentDate: Date
  presentationMode: UserCalendarPresentationMode
  onPresentationModeChange: (mode: UserCalendarPresentationMode) => void
  sessionsOnDay: (day: Date) => ZoomCalendarSession[]
  activities?: MicroTask[]
  onSelectDay: (day: Date) => void
}

/** Week / day / list switch and the seven-day selector. */
export function UserWeekSelector({ weekDays, currentDate, presentationMode, onPresentationModeChange, sessionsOnDay, activities, onSelectDay }: UserWeekSelectorProps) {
  return (
      <>
        <div className="grid grid-cols-3 rounded-xl border border-sky-400/20 bg-slate-950/55 p-1" role="group" aria-label="Режим календаря" data-user-calendar-modes="true">
          {([['week', 'ТИЖДЕНЬ'], ['day', 'ДЕНЬ'], ['list', 'СПИСОК']] as const).map(([presentationMode, label]) => (
            <button
              key={presentationMode}
              type="button"
              onClick={() => onPresentationModeChange(presentationMode)}
              aria-pressed={presentationMode === presentationMode}
              className={[
                'rounded-lg px-2 py-2 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400',
                presentationMode === presentationMode
                  ? 'bg-sky-500/20 text-sky-50 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.8)]'
                  : 'text-sky-100/65 hover:bg-white/[0.04]',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Вибір дня тижня" className="grid grid-cols-7 overflow-hidden rounded-xl border border-sky-400/20 bg-slate-950/55" data-user-day-selector="true">
        {weekDays.map((day, index) => {
          const isSelected = isSameDay(day, currentDate)
          const daySessions = sessionsOnDay(day)
          const dayTasks = (activities ?? []).filter(task => taskCalendarDate(task) === formatCalendarDateValue(day))
          return (
            <button
              key={day.toISOString()}
              type="button"
              aria-label={`${UK_DAY_SHORT[index]}, ${day.getDate()} ${UK_MONTH_GENITIVE[day.getMonth()]}`}
              aria-pressed={isSelected}
              data-user-weekday-selector={UK_DAY_SHORT[index]}
              onClick={() => onSelectDay(day)}
              className={[
                'flex min-w-0 flex-col items-center gap-0.5 border-r px-1 py-2 text-center transition-colors last:border-r-0',
                isSelected || (weekDays[index + 1] && isSameDay(weekDays[index + 1], currentDate))
                  ? 'border-transparent'
                  : 'border-sky-400/15',
                isSelected
                  ? 'bg-sky-500/20 text-sky-50 shadow-[inset_0_1px_0_0_rgba(56,189,248,0.8),inset_0_-1px_0_0_rgba(56,189,248,0.8)]'
                  : 'text-sky-100/65 hover:bg-white/[0.04]',
              ].join(' ')}
            >
              <span className="text-[10px] font-semibold">{UK_DAY_SHORT[index]}</span>
              <span className="text-xs font-semibold">{String(day.getDate()).padStart(2, '0')}.{String(day.getMonth() + 1).padStart(2, '0')}</span>
              <span className="mt-0.5 flex items-center justify-center gap-1 text-[10px] text-sky-100/60"><span className={['h-2 w-2 rounded-full', getUserDayIndicatorTone(daySessions)].join(' ')} aria-hidden="true" />{daySessions.length + dayTasks.length}{dayTasks.length > 0 && <span className="h-2 w-2 rounded-full bg-violet-400" aria-label="Мікрозавдання" />}</span>
            </button>
          )
        })}
        </div>
      </>
  )
}
