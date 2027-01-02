import { useEffect, useMemo, useState } from 'react'

import { useSessionOrchestrator } from '@/features/auth/context/SessionOrchestratorContext'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { useSystemState } from '@/features/auth/hooks/useSystemState'
import { getSessionCompletedAt } from '@/features/daily-cycle/helpers/dailyCycleFlow.utils'
import { useGetDailyHistoryQuery } from '@/features/daily-cycle/services/daily.api'
import { taskCalendarDate } from '@/features/zoom/components/calendar/calendarDates'
import { useGetMicroTasksQuery } from '@/features/microTask/services/microTask.api'
import { useGetLatestWheelAssessmentQuery, useGetWheelEligibilityQuery } from '@/features/wheel/services/wheel.api'
import { useGetMySessionsQuery } from '@/features/zoom/services/zoom.api'

import type { GuideFacts } from './guideRules'

const KYIV = 'Europe/Kyiv'
const DAY_MS = 86_400_000
const DEFAULT_EVENING_MINUTES = 21 * 60
const CLOCK_TICK_MS = 60_000

const kyivDate = (value: Date) => value.toLocaleDateString('sv-SE', { timeZone: KYIV })
const kyivTime = (value: Date) => value.toLocaleTimeString('uk-UA', { timeZone: KYIV, hour: '2-digit', minute: '2-digit' })

export function toMinutes(time: unknown): number | null {
  const match = typeof time === 'string' ? /^(\d{1,2}):(\d{2})/.exec(time) : null
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/** «сьогодні о 19:00» for the nearest meeting of the coming day, otherwise null. */
export function getNextZoomLabel(sessions: ReadonlyArray<{ scheduledAt: string; status: string; isRegistered?: boolean }>, now: Date): string | null {
  const next = sessions
    .filter(session => (session.status === 'SCHEDULED' || session.status === 'ACTIVE') && session.isRegistered !== false)
    .map(session => new Date(session.scheduledAt))
    .filter(date => date.getTime() > now.getTime() && date.getTime() - now.getTime() < DAY_MS)
    .sort((a, b) => a.getTime() - b.getTime())[0]
  return next ? `${kyivDate(next) === kyivDate(now) ? 'сьогодні' : 'завтра'} о ${kyivTime(next)}` : null
}

export function useGuideFacts(): { facts: GuideFacts | null; isLoading: boolean; refetch: () => void } {
  const { user } = useAuth()
  const { appState } = useSessionOrchestrator()
  const { dayAccess, isLoading: isAccessLoading } = useSystemState()
  const userId = user?.id ?? ''
  const skip = !userId || appState !== 'authenticated'
  const history = useGetDailyHistoryQuery(undefined, { skip: skip || !dayAccess })
  const tasks = useGetMicroTasksQuery(undefined, { skip: skip || !dayAccess })
  const zoom = useGetMySessionsQuery(undefined, { skip })
  const wheel = useGetLatestWheelAssessmentQuery(userId, { skip })
  // The wheel is closed without access, yet the very first one is free: then it is simply not done.
  const eligibility = useGetWheelEligibilityQuery(undefined, { skip: skip || !wheel.isError })
  const isFirstWheelFree = eligibility.data?.eligibility === 'first_free_available'
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), CLOCK_TICK_MS)
    return () => window.clearInterval(timer)
  }, [])

  const eveningTime = (user?.settings?.notifications as { eveningTime?: string } | undefined)?.eveningTime
  const isLoading = skip || isAccessLoading || history.isLoading || tasks.isLoading || zoom.isLoading || wheel.isLoading
  // Without the day itself the guide must not claim that something is or is not done.
  const isDayMissing = dayAccess && !history.data

  const facts = useMemo<GuideFacts | null>(() => {
    if (isLoading || isDayMissing) return null
    const entries = history.data ?? []
    const today = entries.find(entry => entry.date.slice(0, 10) === kyivDate(now))
    const isDone = (content: unknown, session: 'morning' | 'evening') => Boolean(getSessionCompletedAt(content, session))
    const allTasks = tasks.data ?? []
    const sessions = zoom.data?.sessions ?? []
    return {
      dayAccess,
      nowMinutes: toMinutes(kyivTime(now)) ?? 0,
      eveningMinutes: toMinutes(eveningTime) ?? DEFAULT_EVENING_MINUTES,
      hasWheel: wheel.data !== undefined ? Boolean(wheel.data) : isFirstWheelFree ? false : null,
      wheelAgeDays: wheel.data?.createdAt ? Math.floor((now.getTime() - new Date(wheel.data.createdAt).getTime()) / DAY_MS) : null,
      morningEver: !dayAccess ? null : entries.some(entry => isDone(entry.content, 'morning')),
      eveningEver: !dayAccess ? null : entries.some(entry => isDone(entry.content, 'evening')),
      taskEver: !tasks.data ? null : allTasks.some(task => task.status === 'COMPLETED'),
      zoomEver: !zoom.data ? null : sessions.some(session => session.isRegistered !== false && session.status !== 'CANCELLED') || Boolean(zoom.data?.previousSessionRecap),
      morningToday: isDone(today?.content, 'morning'),
      eveningToday: isDone(today?.content, 'evening'),
      openTasks: allTasks.filter(task => (task.status === 'PENDING' || task.status === 'manual') && taskCalendarDate(task) === kyivDate(now)).length,
      nextZoomLabel: getNextZoomLabel(sessions, now),
    }
  }, [dayAccess, eveningTime, history.data, isDayMissing, isFirstWheelFree, isLoading, now, tasks.data, wheel.data, zoom.data])

  const refetch = () => {
    if (!skip && dayAccess) { void history.refetch(); void tasks.refetch() }
  }
  return { facts, isLoading, refetch }
}
