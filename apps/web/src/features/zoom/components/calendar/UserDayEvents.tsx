import type { DailyCycleEntry } from '@/features/daily-cycle/types/daily.types'
import { getSessionAnswersFromContent, getSessionCompletedAt } from '@/features/daily-cycle/helpers/dailyCycleFlow.utils'
import type { ReactNode } from 'react'
import type { MicroTask } from '@/features/microTask/types/types'

import { formatKyivTime, getKyivDateKey } from '../../utils/zoomDateTime.utils'

import { StatusIcon, taskStatusLabel } from './StatusIcon'
import { UserDayRow, UserDaySummaryLink } from './UserDayRow'
import { getDailySessionState } from './userSessionPresentation'

export interface UserDailyCycle {
  history: DailyCycleEntry[]
  morningTime: string
  eveningTime: string
  timezone: string
}

interface UserTaskRowProps {
  task: MicroTask
  index: number
  onOpen?: (id: string) => void
}

/** All-day task of the user calendar. */
export function UserTaskRow({ task, index, onOpen }: UserTaskRowProps) {
  return (
    <UserDayRow
      time={<span className="text-xs font-normal text-white/60">Весь день</span>}
      title={`${index + 1}. ${task.title}`}
      status={<StatusIcon label={taskStatusLabel[task.status ?? 'PENDING']} size="lg" />}
      surfaceClassName={task.status === 'expired'
        ? 'border-slate-400/25 bg-slate-500/10 text-slate-200 hover:brightness-110'
        : 'border-violet-400/30 bg-violet-500/10 text-white hover:brightness-110'}
      onClick={() => onOpen?.(task.id)}
      dataAttrs={{ 'data-user-calendar-task': task.id }}
    />
  )
}

interface UserDailySessionRowsProps {
  dayKey: string
  selectedDayKey: string
  dailyCycle?: UserDailyCycle
  dailyCycleState?: 'loading' | 'error'
  /** Tasks and meetings of the day, shown between the morning and the evening. */
  daytime?: ReactNode
  /** Meetings that start after the evening session. */
  night?: ReactNode
}

/** One day in its real order: morning, tasks and meetings, evening, day summary. */
export function UserDailySessionRows({ dayKey, selectedDayKey, dailyCycle, dailyCycleState, daytime, night }: UserDailySessionRowsProps) {
  if (dayKey === selectedDayKey && dailyCycleState === 'loading') {
    return <><p role="status" className="pl-[4.25rem] text-xs text-white/60">Перевіряємо доступ до щоденних сесій…</p>{daytime}{night}</>
  }
  if (!dailyCycle || dayKey !== selectedDayKey) return <>{daytime}{night}</>
  const entry = dailyCycle.history.find(item => item.date.slice(0, 10) === dayKey)
  const hasDayAnswers = (['morning', 'evening'] as const).some(session => Object.keys(getSessionAnswersFromContent(entry?.content, session) ?? {}).length > 0)
  const renderSession = (session: 'morning' | 'evening') => {
        const content = entry?.content
        const answers = content?.[session]
        const time = session === 'morning' ? dailyCycle.morningTime : dailyCycle.eveningTime
        const now = new Date()
        const state = getDailySessionState({
          completed: Boolean(getSessionCompletedAt(content, session)),
          hasAnswers: Boolean(answers && typeof answers === 'object' && Object.keys(answers).length),
          dayKey,
          todayKey: getKyivDateKey(now),
          time,
          nowTime: formatKyivTime(now),
        })
        return (
          <UserDayRow
            time={time}
            title={session === 'morning' ? 'Ранкова сесія' : 'Вечірня сесія'}
            status={<StatusIcon label={state.label} size="lg" />}
            surfaceClassName={state.tone.surface}
            to={`/miniapp/daily-cycle?session=${session}&date=${dayKey}`}
            dataAttrs={{ 'data-daily-session': session }}
          />
        )
  }
  return (
    <>
      {renderSession('morning')}
      {daytime}
      {renderSession('evening')}
      {night}
      {hasDayAnswers ? <UserDaySummaryLink to={`/miniapp/journal?date=${dayKey}`} /> : null}
    </>
  )
}
