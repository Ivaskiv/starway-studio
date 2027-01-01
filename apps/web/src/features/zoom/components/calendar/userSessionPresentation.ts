import { CalendarDays, Swords, UserRound, UsersRound } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { ZoomCalendarSession } from '../../zoom.types'
import { getNormalizedSessionType, getSessionMeta, isPastDate } from '../../zoom.utils'
import { KYIV_TIMEZONE } from '../../utils/zoomDateTime.utils'

import { STATUS_TONES, type StatusTone } from './statusTones'

export function getUserDayIndicatorTone(sessions: ZoomCalendarSession[]): string {
  if (sessions.length === 0) return STATUS_TONES.missed.dot
  if (sessions.some((session) => session.status === 'CANCELLED' || ['REJECTED', 'EXPIRED', 'CANCELLED'].includes(session.commerceStatus ?? ''))) return STATUS_TONES.failed.dot
  if (sessions.some((session) => ['REQUESTED', 'APPROVED_PENDING_PAYMENT'].includes(session.commerceStatus ?? ''))) return STATUS_TONES.awaiting.dot
  if (sessions.some((session) => session.status === 'ACTIVE' || session.commerceStatus === 'PAID' || session.isMyBooking)) return STATUS_TONES.done.dot
  if (sessions.some((session) => session.status === 'SCHEDULED')) return STATUS_TONES.upcoming.dot
  return STATUS_TONES.missed.dot
}

export interface DailySessionStateInput {
  completed: boolean
  hasAnswers: boolean
  dayKey: string
  todayKey: string
  /** Session start, `HH:mm` in Kyiv time. */
  time: string
  /** Current time, `HH:mm` in Kyiv time. */
  nowTime: string
}

export interface DailySessionState {
  label: 'Виконано' | 'У процесі' | 'Очікує відповіді' | 'Заплановано' | 'Пропущено'
  tone: StatusTone
}

/** Morning/evening session state: waiting for the user's answers once the session time has come. */
export function getDailySessionState({ completed, hasAnswers, dayKey, todayKey, time, nowTime }: DailySessionStateInput): DailySessionState {
  if (completed) return { label: 'Виконано', tone: STATUS_TONES.done }
  if (dayKey < todayKey) return { label: 'Пропущено', tone: STATUS_TONES.missed }
  if (dayKey > todayKey || nowTime < time) return { label: 'Заплановано', tone: STATUS_TONES.upcoming }
  return { label: hasAnswers ? 'У процесі' : 'Очікує відповіді', tone: STATUS_TONES.awaiting }
}

const ukPlural = new Intl.PluralRules('uk')

/** «1 подія, 2 події, 5 подій», also right for 21 and 22. */
export function countLabel(count: number, one: string, few: string, many: string): string {
  const form = ukPlural.select(count)
  return `${count} ${form === 'one' ? one : form === 'few' ? few : many}`
}

export function getUserDayCountLabel(count: number): string {
  return countLabel(count, 'сесія', 'сесії', 'сесій')
}

export function routeUserBookingAttempt({
  session,
  hasFocusAccess,
  onAccessRequired,
  onBookingAllowed,
}: {
  session: ZoomCalendarSession
  hasFocusAccess?: boolean
  onAccessRequired?: () => void
  onBookingAllowed: () => void
}): void {
  // An individual session is paid on its own and never needs ФОКУС.
  const type = getNormalizedSessionType(session)
  const needsFocus = type !== 'individual' && type !== 'private'
  if (needsFocus && !session.isMyBooking && hasFocusAccess === false) {
    onAccessRequired?.()
    return
  }

  onBookingAllowed()
}

export function isAvailableIndividualSlot(session: ZoomCalendarSession): boolean {
  const normalizedType = getNormalizedSessionType(session)
  return (
    (normalizedType === 'individual' || normalizedType === 'private')
    && !session.isMyBooking
    && !session.isMyPendingPayment
    && !session.commerceStatus
    && session.slotStatus !== 'booked'
    && (session.remainingSlots ?? 1) > 0
    && !isPastDate(session.scheduledAt)
    && session.status !== 'CANCELLED'
    && session.status !== 'COMPLETED'
  )
}

export function findNearestBookableUserSession(
  sessions: ZoomCalendarSession[],
  now: Date,
  hasFocusAccess?: boolean,
): ZoomCalendarSession | null {
  return sessions
    .filter((session) => {
      if (new Date(session.scheduledAt) <= now) return false
      if (session.status === 'COMPLETED' || session.status === 'CANCELLED' || session.commerceStatus) return false

      const type = getNormalizedSessionType(session)
      if (type === 'individual' || type === 'private') return isAvailableIndividualSlot(session)
      if (type !== 'group' && type !== 'group_practice' && type !== 'intensive') return false

      return hasFocusAccess !== false
        && !session.isMyBooking
        && session.slotStatus !== 'booked'
        && (session.remainingSlots ?? 1) > 0
    })
    .sort((left, right) => new Date(left.scheduledAt).getTime() - new Date(right.scheduledAt).getTime())[0] ?? null
}

function getSessionCapacityLabel(session: ZoomCalendarSession): string | null {
  if (session.attendeesCount === undefined) return null
  const capacity = session.remainingSlots !== undefined
    ? session.attendeesCount + session.remainingSlots
    : undefined
  return capacity !== undefined
    ? `${session.attendeesCount}/${capacity} учасників`
    : `${session.attendeesCount} учасників`
}

function getBattleResultLabel(session: ZoomCalendarSession): string | null {
  if (session.battleStatus !== 'completed') return null
  if (!session.winnerId) return 'Результат: без переможця'
  if (session.winnerId === session.challengerId) {
    return `Результат: ${session.challengerName ?? 'Учасник 1'}`
  }
  if (session.winnerId === session.opponentId) {
    return `Результат: ${session.opponentName ?? 'Учасник 2'}`
  }
  if (session.winnerId === 'both') return 'Результат: обидва учасники'
  return null
}

export function getWeekSessionDetails(session: ZoomCalendarSession): string[] {
  const normalizedType = getNormalizedSessionType(session)

  if (normalizedType === 'group_practice' || normalizedType === 'group') {
    return [getSessionCapacityLabel(session)].filter(Boolean) as string[]
  }

  if (normalizedType === 'individual' || normalizedType === 'private') {
    const sessionMeta = getSessionMeta(session)
    return [
      session.topic && session.topic !== sessionMeta ? session.topic : null,
      session.participantNames?.[0] ?? null,
      session.questionPreviews?.[0] ?? session.goalText ?? null,
    ].filter(Boolean) as string[]
  }

  if (normalizedType === 'battle_review') {
    const participantLine = session.challengerName && session.opponentName
      ? `${session.challengerName} vs ${session.opponentName}`
      : session.participantNames && session.participantNames.length >= 2
        ? `${session.participantNames[0]} vs ${session.participantNames[1]}`
        : null
    const goals = [
      session.goalA ? `Ціль 1: ${session.goalA}` : null,
      session.goalB ? `Ціль 2: ${session.goalB}` : null,
    ].filter(Boolean) as string[]
    return [
      participantLine,
      ...goals,
      getBattleResultLabel(session),
    ].filter(Boolean) as string[]
  }

  return [getSessionCapacityLabel(session)].filter(Boolean) as string[]
}

export function getUserWeekSessionTitle(session: ZoomCalendarSession): string {
  const normalizedType = getNormalizedSessionType(session)
  if (normalizedType === 'individual' || normalizedType === 'private') {
    return 'Індивідуальна сесія'
  }
  if (normalizedType === 'battle_review') return 'Zoom Battle'
  return session.topic || getSessionMeta(session)
}

export function getUserWeekSessionIcon(session: ZoomCalendarSession): LucideIcon {
  const normalizedType = getNormalizedSessionType(session)
  if (normalizedType === 'group_practice' || normalizedType === 'group') return UsersRound
  if (normalizedType === 'battle_review') return Swords
  return UserRound
}

export function getUserWeekSessionTime(session: ZoomCalendarSession): string {
  const startsAt = new Date(session.scheduledAt)
  const start = startsAt.toLocaleTimeString('uk-UA', {
    timeZone: KYIV_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  })
  if (!session.durationMinutes) return start
  const endsAt = new Date(startsAt.getTime() + session.durationMinutes * 60 * 1000)
  const end = endsAt.toLocaleTimeString('uk-UA', {
    timeZone: KYIV_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  })
  return `${start} – ${end}`
}

export function getUserWeekStatusClass(session: ZoomCalendarSession, fallback: string): string {
  if (session.commerceStatus === 'REQUESTED') {
    return 'border border-sky-300/25 bg-sky-500/15 text-sky-100'
  }
  if (session.commerceStatus === 'APPROVED_PENDING_PAYMENT') {
    return 'border border-amber-300/30 bg-amber-400/15 text-amber-100'
  }
  if (session.commerceStatus === 'PAID') {
    return 'border border-emerald-300/25 bg-emerald-500/15 text-emerald-100'
  }
  if (session.commerceStatus === 'EXPIRED') {
    return 'border border-white/10 bg-white/[0.05] text-white/55'
  }
  return fallback
}

export function isExpiredIndividualReservation(session: ZoomCalendarSession): boolean {
  const normalizedType = getNormalizedSessionType(session)
  return (normalizedType === 'individual' || normalizedType === 'private')
    && session.commerceStatus === 'EXPIRED'
}

export function getUserWeekSessionSurface(session: ZoomCalendarSession): string {
  if (isExpiredIndividualReservation(session)) {
    return 'border-white/10 bg-white/[0.025] opacity-55'
  }

  const normalizedType = getNormalizedSessionType(session)
  if (normalizedType === 'group_practice' || normalizedType === 'group') {
    return 'border-emerald-400/35 bg-emerald-500/[0.11]'
  }
  if (normalizedType === 'individual' || normalizedType === 'private') {
    return 'border-sky-400/35 bg-sky-500/[0.11]'
  }
  if (normalizedType === 'battle_review') {
    return 'border-violet-400/40 bg-violet-500/[0.12]'
  }
  return 'border-white/10 bg-white/[0.04]'
}
