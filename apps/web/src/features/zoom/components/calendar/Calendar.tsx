import type { MicroTask } from '@/features/microTask/types/types'
import type { DailyCycleEntry } from '@/features/daily-cycle/types/daily.types'
import { Link } from 'react-router-dom'
import type { CalendarView, ZoomCalendarSession } from '../../zoom.types'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Swords,
  UserRound,
  UsersRound,
  CheckCircle2,
  AlertCircle,
  CircleDot,
  Clock3,
  MinusCircle,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  getNormalizedSessionType,
  getUserZoomCommercePresentation,
  getSessionMeta,
  getSlotDotClass,
  isSameDay,
  isPastDate,
  isToday,
  isZoomLinkActive,
  sessionStatusVariant,
} from '../../zoom.utils'
import {
  useCalendar,
  type CalendarProps,
} from '../../hooks/useCalendar'
import { getKyivDateKey, KYIV_TIME_LABEL, KYIV_TIMEZONE } from '../../utils/zoomDateTime.utils'
import { fmtDateTime } from '../../utils/userPanelPresentation'

import { QuestionModal } from './QuestionModal'
import { DaySessionsSheet } from './DaySessionsSheet'
import { SessionCard } from './SessionCard'
import { SessionForm } from './SessionForm'

const UK_DAY_SHORT = [
  'Пн',
  'Вт',
  'Ср',
  'Чт',
  'Пт',
  'Сб',
  'Нд',
]

const UK_MONTH_GENITIVE = [
  'січня',
  'лютого',
  'березня',
  'квітня',
  'травня',
  'червня',
  'липня',
  'серпня',
  'вересня',
  'жовтня',
  'листопада',
  'грудня',
]

type UserCalendarPresentationMode = 'week' | 'day' | 'list'

export function taskCalendarDate(task: MicroTask): string | null {
  if (task.activityDate) return task.activityDate
  if (!task.dueAt) return null
  const due = new Date(task.dueAt)
  return Number.isNaN(due.getTime()) ? null : formatCalendarDateValue(due)
}

// Status is shown as a coloured icon; the text stays for screen readers and the tooltip.
const STATUS_ICONS: Record<string, { Icon: LucideIcon; tone: string }> = {
  'Виконано': { Icon: CheckCircle2, tone: 'text-emerald-300' },
  'Заплановано': { Icon: Clock3, tone: 'text-amber-300' },
  'У процесі': { Icon: CircleDot, tone: 'text-sky-300' },
  'Активне': { Icon: CircleDot, tone: 'text-sky-300' },
  'Пропущено': { Icon: MinusCircle, tone: 'text-slate-400' },
  'Прострочено': { Icon: AlertCircle, tone: 'text-rose-300' },
}

function StatusIcon({ label }: { label: string | undefined }) {
  const entry = label ? STATUS_ICONS[label] : undefined
  if (!label) return null
  if (!entry) return <span className="text-[10px] text-white/60">{label}</span>
  const { Icon, tone } = entry
  return (
    <span title={label} className={`inline-flex items-center ${tone}`}>
      <Icon aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

const taskStatusLabel: Record<string, string> = {
  PENDING: 'Активне', manual: 'Активне', COMPLETED: 'Виконано', skipped: 'Пропущено', expired: 'Прострочено',
}


export function getUserDayIndicatorTone(sessions: ZoomCalendarSession[]): string {
  if (sessions.length === 0) return 'bg-slate-400/70'
  if (sessions.some((session) => session.status === 'CANCELLED' || ['REQUESTED', 'APPROVED_PENDING_PAYMENT', 'REJECTED', 'EXPIRED', 'CANCELLED'].includes(session.commerceStatus ?? ''))) return 'bg-rose-400'
  if (sessions.some((session) => session.status === 'ACTIVE' || session.commerceStatus === 'PAID' || session.isMyBooking)) return 'bg-emerald-400'
  if (sessions.some((session) => session.status === 'SCHEDULED')) return 'bg-sky-400'
  return 'bg-slate-400/70'
}

function getUserDayCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'сесія' : count >= 2 && count <= 4 ? 'сесії' : 'сесій'}`
}

function formatCalendarDateValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseCalendarDateValue(value: string): Date | null {
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null
  return new Date(year, month - 1, day, 12)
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
  if (!session.isMyBooking && hasFocusAccess === false) {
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

function getWeekSessionDetails(session: ZoomCalendarSession): string[] {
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

function getUserWeekSessionTitle(session: ZoomCalendarSession): string {
  const normalizedType = getNormalizedSessionType(session)
  if (normalizedType === 'individual' || normalizedType === 'private') {
    return 'Індивідуальна сесія'
  }
  if (normalizedType === 'battle_review') return 'Zoom Battle'
  return session.topic || getSessionMeta(session)
}

function getUserWeekSessionIcon(session: ZoomCalendarSession): LucideIcon {
  const normalizedType = getNormalizedSessionType(session)
  if (normalizedType === 'group_practice' || normalizedType === 'group') return UsersRound
  if (normalizedType === 'battle_review') return Swords
  return UserRound
}

function getUserWeekSessionTime(session: ZoomCalendarSession): string {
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

function getUserWeekStatusClass(session: ZoomCalendarSession, fallback: string): string {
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

function isExpiredIndividualReservation(session: ZoomCalendarSession): boolean {
  const normalizedType = getNormalizedSessionType(session)
  return (normalizedType === 'individual' || normalizedType === 'private')
    && session.commerceStatus === 'EXPIRED'
}

function getUserWeekSessionSurface(session: ZoomCalendarSession): string {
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

export default function Calendar(
  props: CalendarProps & {
    requestedUserSession?: ZoomCalendarSession | null
    onRequestedUserSessionHandled?: () => void
    hasFocusAccess?: boolean
    onRestrictedGroupAction?: () => void
    onFindAvailableSlots?: () => void
    /** Compact controls rendered on the left of the «час за Києвом» row. */
    headerSlot?: ReactNode
    onAvailableIndividualSlot?: (session: ZoomCalendarSession) => void
    includeUserHistory?: boolean
    activities?: MicroTask[]
    onOpenActivity?: (id: string) => void
    dailyCycle?: { history: DailyCycleEntry[]; morningTime: string; eveningTime: string; timezone: string }
    dailyCycleState?: 'loading' | 'error'
  },
) {
  const {
    mode,
    userId,

    view,
    setView,
    currentDate,
    setCurrentDate,
    sessions,

    monthGrid,
    weekDays,
    periodLabel,
    todaySession,

    selectedSession,
    setSelectedSession,

    selectedDate,
    setSelectedDate,

    selectedSessions,
    setSelectedSessions,

    isDaySheetOpen,
    setIsDaySheetOpen,

    bookingQuestionSession,
    bookingQuestionText,
    setBookingQuestionText,
    bookingQuestionError,

    createDate,
    setCreateDate,

    editingSession,
    setEditingSession,
    editingParticipantUserId,

    creating,
    coachUsers,

    isSubmittingBookingQuestion,

    updateSession,

    prevPeriod,
    nextPeriod,
    sessionsOnDay,
    handleDayClick,

    handleCreate,
    handleCancel,
    handleAddToCalendar,

    openBookingQuestion,
    closeBookingQuestion,
    handleBookingConfirm,

  } = useCalendar(props)
  const userPresentationSessions = mode === 'user' && props.includeUserHistory
    ? props.sessionSource?.sessions ?? sessions
    : sessions
  const [nearestSlotsMessage, setNearestSlotsMessage] = useState<string | null>(null)
  const [userPresentationMode, setUserPresentationMode] = useState<UserCalendarPresentationMode>('week')
  // Only today is open by default; every other day starts collapsed.
  const [expandedUserDayKeys, setExpandedUserDayKeys] = useState<string[]>(() => [formatCalendarDateValue(new Date())])
  const userDaySections = useRef<Record<string, HTMLElement | null>>({})
  const requestedUserDayFocus = useRef<string | null>(null)
  const editingSessionData = editingSession
    ? sessions.find((session) => session.id === editingSession) ?? null
    : null
  const firstWeekDay = weekDays[0]
  const lastWeekDay = weekDays[6]
  const userWeekLabel = firstWeekDay && lastWeekDay
    ? firstWeekDay.getMonth() === lastWeekDay.getMonth()
      ? `${firstWeekDay.getDate()}–${lastWeekDay.getDate()} ${UK_MONTH_GENITIVE[lastWeekDay.getMonth()]} ${lastWeekDay.getFullYear()}`
      : `${firstWeekDay.getDate()} ${UK_MONTH_GENITIVE[firstWeekDay.getMonth()]} – ${lastWeekDay.getDate()} ${UK_MONTH_GENITIVE[lastWeekDay.getMonth()]} ${lastWeekDay.getFullYear()}`
    : periodLabel
  const userWeekDays = mode === 'user' && view === 'week'
    ? weekDays.map((day, index) => ({
        day,
        index,
        key: formatCalendarDateValue(day),
        sessions: userPresentationSessions.filter((session) => isSameDay(new Date(session.scheduledAt), day)),
        tasks: (props.activities ?? []).filter((task) => taskCalendarDate(task) === formatCalendarDateValue(day)),
      }))
    : []
  const renderUserTask = (task: MicroTask, index: number) => (
    <article key={task.id} className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-2" data-user-calendar-task={task.id}>
      <span className="pt-2 text-right text-[10px] text-white/50">Весь день</span>
      <button type="button" onClick={() => props.onOpenActivity?.(task.id)} className={task.status === 'expired'
        ? 'rounded-xl border border-slate-400/25 bg-slate-500/10 px-3 py-2 text-left text-slate-200'
        : 'rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-left text-white'}>
        <span className="block text-xs font-semibold">{index + 1}. {task.title}</span>
        <StatusIcon label={taskStatusLabel[task.status ?? 'PENDING']} />
      </button>
    </article>
  )
  const selectedUserDayKey = formatCalendarDateValue(currentDate)
  const renderDailySessions = (key: string) => {
    if (key === selectedUserDayKey && props.dailyCycleState) {
      return <p role="status" className="pl-[4.25rem] text-xs text-white/60">{props.dailyCycleState === 'loading' ? 'Перевіряємо доступ до щоденних сесій…' : 'Не вдалося перевірити доступ до щоденних сесій.'}</p>
    }
    if (!props.dailyCycle || key !== selectedUserDayKey) return null
    const entry = props.dailyCycle.history.find(item => item.date.slice(0, 10) === key)
    return <>{(['morning', 'evening'] as const).map(session => {
      const content = entry?.content
      const meta = content?.[session === 'morning' ? 'morningMeta' : 'eveningMeta'] as { completedAt?: string } | undefined
      const answers = content?.[session]
      const state = meta?.completedAt ? 'Виконано' : answers && typeof answers === 'object' && Object.keys(answers).length ? 'У процесі' : 'Заплановано'
      const time = session === 'morning' ? props.dailyCycle!.morningTime : props.dailyCycle!.eveningTime
      return <article key={session} className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-2" data-daily-session={session}>
        <span className="pt-2 text-right text-[10px] text-white/50">{time}</span>
        <Link to={`/miniapp/daily-cycle?session=${session}&date=${key}`} className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-left text-white">
          <span className="block text-xs font-semibold">{session === 'morning' ? 'Ранкова сесія' : 'Вечірня сесія'}</span><span className="flex items-center gap-1.5 text-[10px] text-white/60"><StatusIcon label={state} /><span>{props.dailyCycle!.timezone}</span></span>
        </Link>
      </article>
    })}{entry ? <Link to={`/miniapp/journal?date=${key}`} className="ml-[4.25rem] inline-flex min-h-11 items-center text-xs font-semibold text-[var(--text-primary)]">ПЕРЕГЛЯНУТИ ПІДСУМОК ДНЯ</Link> : null}</>
  }
  const visibleUserWeekDays = userPresentationMode === 'day'
    ? userWeekDays.filter(({ key }) => key === selectedUserDayKey)
    : userWeekDays

  useEffect(() => {
    const dayKey = requestedUserDayFocus.current
    const section = dayKey ? userDaySections.current[dayKey] : null
    if (!section) return
    section.scrollIntoView({ behavior: 'smooth', block: 'start' })
    section.focus({ preventScroll: true })
    requestedUserDayFocus.current = null
  }, [selectedUserDayKey, userPresentationMode])

  const selectUserDay = (day: Date) => {
    const dayKey = formatCalendarDateValue(day)
    setCurrentDate(day)
    setExpandedUserDayKeys((current) => (current.includes(dayKey) ? current : [...current, dayKey]))
    requestedUserDayFocus.current = dayKey
  }

  const toggleUserDay = (dayKey: string) => {
    setExpandedUserDayKeys((current) => current.includes(dayKey)
      ? current.filter((key) => key !== dayKey)
      : [...current, dayKey])
  }

  const closeDaySheet = () => {
    setIsDaySheetOpen(false)
    setSelectedDate(null)
    setSelectedSessions([])
  }

  const findNearestAvailableSlots = () => {
    const nearest = findNearestBookableUserSession(sessions, new Date(), props.hasFocusAccess)
    if (!nearest) {
      setNearestSlotsMessage('Найближчих доступних слотів у цьому календарі немає.')
      return
    }

    setNearestSlotsMessage(null)
    const nearestKyivDate = parseCalendarDateValue(getKyivDateKey(new Date(nearest.scheduledAt)))
    if (nearestKyivDate) setCurrentDate(nearestKyivDate)
  }

  const openUserBooking = (session: ZoomCalendarSession) => {
    routeUserBookingAttempt({
      session,
      hasFocusAccess: props.hasFocusAccess,
      onAccessRequired: props.onRestrictedGroupAction,
      onBookingAllowed: () => {
        closeDaySheet()
        setSelectedSession(null)
        setCreateDate(null)
        openBookingQuestion(session)
      },
    })
  }

  const openUserSession = (session: ZoomCalendarSession) => {
    if (isExpiredIndividualReservation(session)) return

    if (mode === 'user' && isAvailableIndividualSlot(session) && props.onAvailableIndividualSlot) {
      closeDaySheet()
      setCreateDate(null)
      props.onAvailableIndividualSlot(session)
      return
    }

    const normalizedType = getNormalizedSessionType(session)
    const isIndividual = normalizedType === 'individual' || normalizedType === 'private'
    const isConnectedToUser = Boolean(
      session.isMyBooking || session.isMyPendingPayment || session.commerceLabel,
    )
    const isOccupied = session.slotStatus === 'booked' || (session.remainingSlots ?? 1) <= 0

    if (
      isIndividual &&
      !isConnectedToUser &&
      !isOccupied &&
      !isPastDate(session.scheduledAt) &&
      session.status !== 'CANCELLED' &&
      session.status !== 'COMPLETED'
    ) {
      openUserBooking(session)
      return
    }

    closeDaySheet()
    setCreateDate(null)
    setSelectedSession(session)
  }

  const renderUserSessionCard = (session: ZoomCalendarSession) => {
    const statusVariant = sessionStatusVariant(session.battleStatus ?? session.status)
    const details = getWeekSessionDetails(session).filter((detail) => detail !== session.topic)
    const SessionIcon = getUserWeekSessionIcon(session)
    const isDisabledReservation = isExpiredIndividualReservation(session)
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
        <button
          type="button"
          disabled={isDisabledReservation}
          onClick={isDisabledReservation ? undefined : () => openUserSession(session)}
          aria-label={`Деталі сесії: ${session.topic}`}
          className={[
            'min-w-0 rounded-xl border border-l-[3px] px-3 py-2 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.035)] transition-colors',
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
                <span className="min-w-0 text-[10px] font-medium leading-4 text-white/60">{getSessionMeta({ type: session.type })}</span>
                <span className={`inline-flex max-w-[60%] shrink-0 rounded-full px-2 py-0.5 text-right text-[9px] font-semibold leading-tight ${getUserWeekStatusClass(session, statusVariant.badgeClass)}`}>
                  {getUserZoomCommercePresentation(session).label}
                </span>
              </span>
              <span className="mt-0.5 block break-words text-[12px] font-semibold leading-4 text-white">{session.topic || getUserWeekSessionTitle(session)}</span>
              {details.length > 0 && <span className="mt-0.5 block break-words text-[10px] leading-4 text-white/55">{details.join(' · ')}</span>}
              {isRescheduledGroupPractice && <span className="mt-1 block break-words text-[10px] font-semibold leading-4 text-sky-200">ПЕРЕНЕСЕНО · Було: {fmtDateTime(session.previousScheduledAt!)}</span>}
            </span>
            {!isDisabledReservation && <span className="mt-1 shrink-0 text-sm leading-none text-white/35 transition-colors group-hover:text-white/70" aria-hidden="true">›</span>}
          </span>
        </button>
      </article>
    )
  }

  useEffect(() => {
    if (mode !== 'user' || !props.requestedUserSession) return

    openUserSession(props.requestedUserSession)
    props.onRequestedUserSessionHandled?.()
  }, [mode, props.requestedUserSession, props.onRequestedUserSessionHandled])

  return (
    <div className={mode === 'user' ? 'flex flex-col gap-2.5' : 'flex flex-col gap-4'}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">{props.headerSlot}</div>
        <p className="shrink-0 text-right text-[10px] font-medium text-white/40">{KYIV_TIME_LABEL}</p>
      </div>

      {/* Today banner */}
      {mode === 'coach' && todaySession && (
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
      )}

      {/* Toolbar */}
      {mode === 'coach' ? (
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
      ) : (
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
      )}

      {mode === 'user' && view === 'week' && (
        <>
          <div className="grid grid-cols-3 rounded-xl border border-sky-400/20 bg-slate-950/55 p-1" role="group" aria-label="Режим календаря" data-user-calendar-modes="true">
            {([['week', 'ТИЖДЕНЬ'], ['day', 'ДЕНЬ'], ['list', 'СПИСОК']] as const).map(([presentationMode, label]) => (
              <button
                key={presentationMode}
                type="button"
                onClick={() => setUserPresentationMode(presentationMode)}
                aria-pressed={userPresentationMode === presentationMode}
                className={[
                  'rounded-lg px-2 py-2 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400',
                  userPresentationMode === presentationMode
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
            const dayTasks = (props.activities ?? []).filter(task => taskCalendarDate(task) === formatCalendarDateValue(day))
            return (
              <button
                key={day.toISOString()}
                type="button"
                aria-label={`${UK_DAY_SHORT[index]}, ${day.getDate()} ${UK_MONTH_GENITIVE[day.getMonth()]}`}
                aria-pressed={isSelected}
                data-user-weekday-selector={UK_DAY_SHORT[index]}
                onClick={() => selectUserDay(day)}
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
      )}

      {/* Month grid */}
      {view === 'month' && (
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
                            <span className={['w-2 h-2 rounded-full flex-shrink-0', getSlotDotClass(s, mode === 'user')].join(' ')} />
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
      )}

      {/* Coach week list */}
      {view === 'week' && mode === 'coach' && (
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
                          onClick={e => { e.stopPropagation(); setSelectedSession(s); setCreateDate(null); }}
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
      )}

      {/* User calendar presentation */}
      {view === 'week' && mode === 'user' && (
        <div className="space-y-2 pb-4" data-zoom-week-view="user-vertical">
          {userPresentationMode === 'list' ? (
            <section className="space-y-2" aria-label="Список сесій" data-user-calendar-list="true">
              {userWeekDays.map(({ day, index, key, tasks, sessions: daySessions }) => (
                <div key={key} className="space-y-2">
                  {(tasks.length > 0 || daySessions.length > 0 || ((props.dailyCycle || props.dailyCycleState) && key === selectedUserDayKey)) && <p className="pl-[4.25rem] text-[10px] font-semibold uppercase tracking-[0.08em] text-sky-100/60">{UK_DAY_SHORT[index]} · {day.getDate()}.{String(day.getMonth() + 1).padStart(2, '0')}</p>}
                  {tasks.map(renderUserTask)}
                  {renderDailySessions(key)}
                  {[...daySessions].sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()).map(renderUserSessionCard)}
                </div>
              ))}
            </section>
          ) : (() => {
            const daysToRender = visibleUserWeekDays.filter(({ key, sessions, tasks }) => sessions.length > 0 || tasks.length > 0 || userPresentationMode === 'day' || (Boolean(props.dailyCycle || props.dailyCycleState) && key === selectedUserDayKey))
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
              const count = daySessions.length + tasks.length + (isSelected && props.dailyCycle ? 2 : 0)
              const checkingDaily = isSelected && Boolean(props.dailyCycleState)
              const isExpanded = expandedUserDayKeys.includes(key)
              return (
                <section key={key} ref={(node) => { userDaySections.current[key] = node }} tabIndex={-1} data-zoom-week-day={UK_DAY_SHORT[index]} data-user-week-date={key} className="scroll-mt-3 focus:outline-none">
                  <div className={['flex min-h-12 items-center rounded-xl border px-3 py-2 transition', isSelected ? 'border-sky-400/70 bg-sky-500/15 shadow-[inset_0_1px_12px_rgba(56,189,248,0.08)]' : 'border-sky-400/10 bg-slate-900/55'].join(' ')} data-user-day-selected={isSelected || undefined}>
                    <button type="button" onClick={() => toggleUserDay(key)} aria-expanded={isExpanded} aria-controls={'user-day-sessions-' + key} data-user-day-header={key} className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
                      <span className="min-w-0"><span className="block text-sm font-semibold text-white">{UK_DAY_SHORT[index]} · {day.getDate()}.{String(day.getMonth() + 1).padStart(2, '0')}{today ? ' · Сьогодні' : ''}</span><span className="mt-0.5 block text-[10px] font-medium text-sky-100/60">{checkingDaily ? 'Перевірка доступу' : tasks.length || (isSelected && props.dailyCycle) ? `${count} подій` : getUserDayCountLabel(daySessions.length)}</span></span>
                      <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-sky-100/75"><span>{checkingDaily ? '…' : count}</span><ChevronDown className={['h-4 w-4 transition-transform', isExpanded ? 'rotate-180' : ''].join(' ')} aria-hidden="true" /></span>
                    </button>
                  </div>
                  {isExpanded && <div id={'user-day-sessions-' + key} className="relative mt-2 space-y-2 before:absolute before:bottom-3 before:left-[3.25rem] before:top-3 before:w-px before:bg-sky-300/20">{renderDailySessions(key)}{tasks.map(renderUserTask)}{daySessions.map(renderUserSessionCard)}</div>}
                </section>
              )
            })
          })()}
        </div>
      )}
      {mode === 'user' && isDaySheetOpen && selectedDate && (
        <DaySessionsSheet
          selectedDate={selectedDate}
          selectedSessions={selectedSessions}
          onRequestBooking={openUserSession}
          onAddToCalendar={handleAddToCalendar}
          onClose={closeDaySheet}
        />
      )}

      {/* Session detail */}
      {selectedSession && mode === 'user' && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(7rem+env(safe-area-inset-bottom))] sm:p-4">
          <button
            type="button"
            aria-label="Закрити деталі сесії"
            onClick={() => setSelectedSession(null)}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          />
          <div className="relative z-10 max-h-[calc(100dvh-9rem-env(safe-area-inset-bottom))] w-full max-w-lg overflow-y-auto overscroll-contain rounded-[24px] border border-white/10 bg-[#0d1117] p-2 shadow-[0_24px_80px_rgba(0,0,0,0.48)] sm:max-h-[calc(100vh-2rem)]">
            <SessionCard
              session={selectedSession}
              mode={mode}
              userId={userId}
              onClose={() => setSelectedSession(null)}
              onRequestBooking={openUserBooking}
              onFindAvailableSlots={props.onFindAvailableSlots}
              hasFocusAccess={props.hasFocusAccess}
              onRestrictedGroupAction={props.onRestrictedGroupAction}
              onAddToCalendar={handleAddToCalendar}
              onEdit={id => { setEditingSession(id); setSelectedSession(null); }}
              onCancel={handleCancel}
            />
          </div>
        </div>
      )}

      {selectedSession && mode !== 'user' && (
        <SessionCard
          session={selectedSession}
          mode={mode}
          userId={userId}
          onClose={() => setSelectedSession(null)}
          onRequestBooking={openUserBooking}
          onFindAvailableSlots={props.onFindAvailableSlots}
          hasFocusAccess={props.hasFocusAccess}
          onRestrictedGroupAction={props.onRestrictedGroupAction}
          onAddToCalendar={handleAddToCalendar}
          onEdit={id => { setEditingSession(id); setSelectedSession(null); }}
          onCancel={handleCancel}
        />
      )}

      {/* Create form (coach + empty day click) */}
      {mode === 'coach' && createDate && (
        <SessionForm
          defaultDate={createDate}
          participants={coachUsers}
          onSubmit={handleCreate}
          onClose={() => setCreateDate(null)}
          isLoading={creating}
        />
      )}

      {/* Edit form */}
      {mode === 'coach' && editingSessionData && (
        <SessionForm
          defaultDate={new Date(editingSessionData.scheduledAt)}
          sessionId={editingSessionData.id}
          participants={coachUsers}
          initialValues={{
            scheduledAt: editingSessionData.scheduledAt,
            topic: editingSessionData.topic,
            type: editingSessionData.type,
            zoomLink: editingSessionData.zoomLink,
            maxAttendees:
              editingSessionData.type === 'individual'
                ? 1
                : (editingSessionData.attendeesCount !== undefined && editingSessionData.remainingSlots !== undefined
                    ? editingSessionData.attendeesCount + editingSessionData.remainingSlots
                    : undefined),
            participantUserId: editingParticipantUserId ?? undefined,
          }}
          onSubmit={async (payload) => {
            await updateSession({ id: editingSessionData.id, patch: payload });
            setEditingSession(null);
          }}
          onClose={() => setEditingSession(null)}
          isLoading={creating}
          title="Редагування сесії"
          submitLabel="Зберегти"
          loadingLabel="Збереження..."
        />
      )}

      {mode === 'user' && bookingQuestionSession && (
        <QuestionModal
          session={bookingQuestionSession}
          questionText={bookingQuestionText}
          error={bookingQuestionError}
          isSubmitting={isSubmittingBookingQuestion}
          onChange={setBookingQuestionText}
          onCancel={closeBookingQuestion}
          onConfirm={() => void handleBookingConfirm()}
        />
      )}

    </div>
  );
}
