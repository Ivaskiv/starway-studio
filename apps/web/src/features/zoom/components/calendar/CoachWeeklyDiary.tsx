import { countLabel } from './userSessionPresentation'
import { CalendarDays, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent, type TouchEvent } from 'react'
import type { ZoomCalendarSession } from '../../zoom.types'
import {
  getCoachPrimaryStatus,
  getCoachSessionCardTone,
  getCoachSessionIcon,
  getCoachSessionSecondaryLines,
  formatCoachSessionRange,
  type CoachWeekDay,
} from '../../utils/coachCalendarPresentation'
import { getIndividualPresentation, getSessionMeta } from '../../zoom.utils'
import {
  createUtcDateForTimeZone,
  getTimeZoneDateParts,
  KYIV_TIME_LABEL,
  KYIV_TIMEZONE,
} from '../../utils/zoomDateTime.utils'

const UK_DAY_LONG: Record<string, string> = {
  Пн: 'Понеділок',
  Вт: 'Вівторок',
  Ср: 'Середа',
  Чт: 'Четвер',
  Пт: "Пʼятниця",
  Сб: 'Субота',
  Нд: 'Неділя',
}

type CoachCalendarViewMode = 'week' | 'day' | 'list'

function getDayIndicatorTone(sessions: ZoomCalendarSession[]): string {
  if (sessions.length === 0) return 'bg-slate-400/70'
  if (sessions.some((session) => session.status === 'CANCELLED' || ['REQUESTED', 'APPROVED_PENDING_PAYMENT', 'REJECTED', 'EXPIRED', 'CANCELLED'].includes(session.commerceStatus ?? ''))) return 'bg-rose-400'
  if (sessions.some((session) => session.status === 'ACTIVE' || session.commerceStatus === 'PAID')) return 'bg-emerald-400'
  if (sessions.some((session) => session.status === 'SCHEDULED')) return 'bg-sky-400'
  return 'bg-slate-400/70'
}

/** A free slot is an offer, not a booking, so the coach sees them counted apart. */
export function getCoachDayCountLabel(sessions: ZoomCalendarSession[]): string {
  const free = sessions.filter((session) => session.isDisposableIndividualSlot === true).length
  const booked = sessions.length - free
  return [
    booked > 0 || free === 0 ? countLabel(booked, 'запис', 'записи', 'записів') : null,
    free > 0 ? countLabel(free, 'вільний слот', 'вільні слоти', 'вільних слотів') : null,
  ].filter(Boolean).join(' · ')
}

function canProposeReschedule(session: ZoomCalendarSession): boolean {
  return session.isDisposableIndividualSlot === true
    && session.status === 'SCHEDULED'
    && !session.commerceRequestId
    && !session.commerceStatus
    && new Date(session.scheduledAt).getTime() > Date.now()
}

function rescheduleAtKyivDate(session: ZoomCalendarSession, date: Date): string {
  const source = getTimeZoneDateParts(new Date(session.scheduledAt), KYIV_TIMEZONE)
  const target = getTimeZoneDateParts(date, KYIV_TIMEZONE)
  return createUtcDateForTimeZone({
    year: target.year,
    month: target.month,
    day: target.day,
    hour: source.hour,
    minute: source.minute,
    timeZone: KYIV_TIMEZONE,
  }).toISOString()
}

function canDropOnDay(session: ZoomCalendarSession, day: CoachWeekDay): boolean {
  const scheduledAt = rescheduleAtKyivDate(session, day.date)
  if (scheduledAt === session.scheduledAt || new Date(scheduledAt).getTime() <= Date.now()) return false

  const source = getTimeZoneDateParts(new Date(session.scheduledAt), KYIV_TIMEZONE)
  const startMinutes = source.hour * 60 + source.minute
  const durationMinutes = session.durationMinutes ?? 60
  return Boolean(day.availability?.windows.some((slot) => {
    const isIndividual = slot.sessionType === 'individual' || slot.sessionType === 'PRIVATE'
    const windowStart = slot.hour * 60 + slot.minute
    const windowEnd = (slot.endHour ?? slot.hour + 1) * 60 + (slot.endMinute ?? slot.minute)
    return slot.active && isIndividual && startMinutes >= windowStart && startMinutes + durationMinutes <= windowEnd
  }))
}

function CoachWeekSessionCard({ session, onSelect, onDeleteSlot, onDragStart, onTouchDrop, isDragging, canManage }: {
  session: ZoomCalendarSession
  onSelect: (session: ZoomCalendarSession) => void
  onDeleteSlot: (session: ZoomCalendarSession) => void
  onDragStart: (session: ZoomCalendarSession) => void
  onTouchDrop: (session: ZoomCalendarSession, point: { x: number; y: number }) => void
  isDragging: boolean
  canManage: boolean
}) {
  const secondaryLines = getCoachSessionSecondaryLines(session)
  const compactStatus = getCoachPrimaryStatus(session)
  const showCompactStatus = compactStatus
  const compactSecondary = secondaryLines.slice(0, 2).join(' · ') || session.topic
  const [startTime, endTime] = formatCoachSessionRange(session).split('–')
  const previousScheduledAt = session.type === 'group_practice' ? session.previousScheduledAt : undefined
  const individualPresentation = getIndividualPresentation(session)
  const cardTone = getCoachSessionCardTone(session)
  const canDeleteSlot = individualPresentation?.kind === 'INDIVIDUAL_SLOT'
    && session.isDisposableIndividualSlot === true
    && (session.status === 'SCHEDULED' || session.status === 'CANCELLED')
    && !session.commerceRequestId
  const canReschedule = canManage && canProposeReschedule(session)
  const isTerminalRow = session.status === 'CANCELLED'
    || session.status === 'COMPLETED'
    || compactStatus?.label === 'МИНУВ'

  const handleDragStart = (event: DragEvent<HTMLElement>) => {
    if (!canReschedule) return
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', session.id)
    onDragStart(session)
  }

  const handleTouchEnd = (event: TouchEvent<HTMLElement>) => {
    if (!canReschedule) return
    const touch = event.changedTouches[0]
    if (touch) onTouchDrop(session, { x: touch.clientX, y: touch.clientY })
  }

  return (
    <article
      draggable={canReschedule}
      onDragStart={handleDragStart}
      onTouchStart={() => canReschedule && onDragStart(session)}
      onTouchEnd={handleTouchEnd}
      className={`grid grid-cols-[4rem_minmax(0,1fr)] gap-2 ${isTerminalRow ? 'opacity-70' : ''} ${canReschedule ? 'touch-pan-y cursor-grab active:cursor-grabbing' : ''} ${isDragging ? 'opacity-55 ring-1 ring-sky-300/70' : ''}`}
      data-coach-session-id={session.id}
      data-reschedule-draggable={canReschedule || undefined}
    >
      <div className="relative flex min-h-14 flex-col items-end border-r border-sky-300/25 pr-2 pt-1 text-right" data-coach-time-rail="true">
        <span className="text-sm font-semibold leading-4 text-sky-100">{startTime}</span>
        <span className="mt-1 text-xs font-medium leading-4 text-sky-100/60">{endTime}</span>
        <span className="absolute -right-1 top-4 h-2 w-2 rounded-full bg-sky-400 ring-4 ring-slate-950" aria-hidden="true" />
      </div>
      <div className={`min-w-0 rounded-xl border border-l-[3px] px-3 py-2 ${cardTone}`}>
      <div className="flex min-h-12 items-center gap-2">
      <button type="button" onClick={() => onSelect(session)} aria-label={`Деталі сесії: ${session.topic}`} className="group flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900/55 text-slate-100">{getCoachSessionIcon(session)}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-4">
            <span className="font-semibold text-white">{individualPresentation?.title ?? getSessionMeta({ type: session.type })}</span>
            {showCompactStatus && <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${compactStatus.badgeClass}`}>{compactStatus.label}</span>}
          </span>
          <span className={`mt-0.5 block text-xs leading-4 text-sky-100/70 ${isTerminalRow ? 'line-clamp-1' : ''}`}>{compactSecondary}</span>
          {previousScheduledAt && <span className="mt-0.5 block text-[10px] font-semibold text-sky-200">ПЕРЕНЕСЕНО · Було: {new Intl.DateTimeFormat('uk-UA', { timeZone: KYIV_TIMEZONE, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(previousScheduledAt))} ({KYIV_TIME_LABEL})</span>}
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-sky-100/70">ДЕТАЛІ<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
      </button>
      {canDeleteSlot && <button type="button" onClick={() => onDeleteSlot(session)} aria-label={`Видалити слот: ${session.topic}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-400/45 bg-rose-500/10 text-rose-200 transition hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>}
      </div>
      </div>
    </article>
  )
}

export function CoachWeeklyDiary({ days, archivedSessions = [], onSelectSession, onCreateSession, onDeleteSlot, onProposeReschedule, canManageZoom }: {
  days: CoachWeekDay[]
  /** Cancelled, rejected and expired: kept for history, folded by default. */
  archivedSessions?: ZoomCalendarSession[]
  onSelectSession: (session: ZoomCalendarSession) => void
  onCreateSession: (date: Date) => void
  onDeleteSlot: (session: ZoomCalendarSession) => void
  onProposeReschedule: (session: ZoomCalendarSession, scheduledAt: string) => void
  canManageZoom: boolean
}) {
  const [expandedEmptyDay, setExpandedEmptyDay] = useState<string | null>(null)
  const [draggingSession, setDraggingSession] = useState<ZoomCalendarSession | null>(null)
  const [dragOverDate, setDragOverDate] = useState<string | null>(null)
  const [collapsedDayKeys, setCollapsedDayKeys] = useState<string[]>([])
  const [viewMode, setViewMode] = useState<CoachCalendarViewMode>('week')
  const daySections = useRef<Record<string, HTMLElement | null>>({})
  const focusRequestedDayKey = useRef<string | null>(null)
  const weekDayKeys = days.map((day) => day.key).join('|')
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(() => days.find((day) => day.isToday)?.key ?? days[0]?.key ?? null)

  useEffect(() => {
    setSelectedDayKey(days.find((day) => day.isToday)?.key ?? days[0]?.key ?? null)
  }, [weekDayKeys])

  useEffect(() => {
    const dayKey = focusRequestedDayKey.current
    const section = dayKey ? daySections.current[dayKey] : null
    if (!section) return
    section.scrollIntoView({ behavior: 'smooth', block: 'start' })
    section.focus({ preventScroll: true })
    focusRequestedDayKey.current = null
  }, [selectedDayKey, viewMode, weekDayKeys])

  const selectDay = (dayKey: string) => {
    setSelectedDayKey(dayKey)
    setCollapsedDayKeys((current) => current.filter((key) => key !== dayKey))
    focusRequestedDayKey.current = dayKey
  }

  const toggleDay = (dayKey: string) => {
    setCollapsedDayKeys((current) => current.includes(dayKey)
      ? current.filter((key) => key !== dayKey)
      : [...current, dayKey])
  }
  const proposeReschedule = (session: ZoomCalendarSession, date: Date) => {
    const scheduledAt = rescheduleAtKyivDate(session, date)
    if (scheduledAt === session.scheduledAt || new Date(scheduledAt).getTime() <= Date.now()) return
    onProposeReschedule(session, scheduledAt)
  }
  const handleTouchDrop = (session: ZoomCalendarSession, point: { x: number; y: number }) => {
    const target = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-coach-week-date]')
    const day = days.find((item) => item.key === target?.dataset.coachWeekDate)
    setDraggingSession(null)
    setDragOverDate(null)
    if (day && canDropOnDay(session, day)) proposeReschedule(session, day.date)
  }
  const visibleDays = viewMode === 'day'
    ? days.filter((day) => day.key === selectedDayKey)
    : viewMode === 'week' ? days : []
  const chronologicalSessions = days.flatMap((day) => day.sessions.map((session) => ({ day, session })))
  const renderSession = (session: ZoomCalendarSession) => <CoachWeekSessionCard key={session.id} session={session} onSelect={onSelectSession} onDeleteSlot={onDeleteSlot} onDragStart={setDraggingSession} onTouchDrop={handleTouchDrop} isDragging={draggingSession?.id === session.id} canManage={canManageZoom} />
  return (
    <div className="space-y-3 pb-6" data-coach-weekly-diary="true">
      <div className="grid grid-cols-3 rounded-xl border border-sky-400/20 bg-slate-950/55 p-1" role="group" aria-label="Режим календаря" data-coach-calendar-modes="true">
        {([['week', 'ТИЖДЕНЬ'], ['day', 'ДЕНЬ'], ['list', 'СПИСОК']] as const).map(([mode, label]) => <button key={mode} type="button" onClick={() => setViewMode(mode)} aria-pressed={viewMode === mode} className={`rounded-lg px-2 py-2 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${viewMode === mode ? 'bg-sky-500/20 text-sky-50 shadow-[inset_0_0_0_1px_rgba(56,189,248,0.8)]' : 'text-sky-100/65 hover:bg-white/[0.04]'}`}>{label}</button>)}
      </div>
      <nav className="grid grid-cols-7 overflow-hidden rounded-xl border border-sky-400/20 bg-slate-950/55" aria-label="Дні тижня" data-coach-day-selector="true">
        {days.map((day) => <button key={day.key} type="button" onClick={() => selectDay(day.key)} aria-pressed={selectedDayKey === day.key} data-coach-day-selector-date={day.key} className={`min-w-0 border-r border-sky-400/15 px-1 py-2 text-center last:border-r-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400 ${selectedDayKey === day.key ? 'bg-sky-500/15 text-white' : 'text-sky-100/75'}`}>
          <span className="block text-[10px] font-semibold">{day.label}</span>
          <span className="mt-0.5 block text-xs font-semibold">{day.dateLabel}</span>
          <span className="mt-1 flex items-center justify-center gap-1 text-[10px] text-sky-100/60"><span className={`h-2 w-2 rounded-full ${getDayIndicatorTone(day.sessions)}`} aria-hidden="true" />{day.sessions.length}</span>
        </button>)}
      </nav>
      <p className="text-right text-[10px] font-medium text-white/40">{KYIV_TIME_LABEL}</p>
      {viewMode === 'list' ? <section className="space-y-2" aria-label="Список сесій" data-coach-calendar-list="true">
        {chronologicalSessions.map(({ day, session }) => <div key={session.id} className="space-y-1" data-coach-list-session={session.id}>
          <p className="pl-[4.5rem] text-[10px] font-semibold uppercase tracking-[0.08em] text-sky-100/60">{UK_DAY_LONG[day.label]} · {day.dateLabel}</p>
          {renderSession(session)}
        </div>)}
      </section> : visibleDays.map((day) => {
        const canReceiveDrop = Boolean(draggingSession && canDropOnDay(draggingSession, day))
        const isExpanded = day.sessions.length > 0 && !collapsedDayKeys.includes(day.key)
        const isSelected = selectedDayKey === day.key
        return (
        <section
          key={day.key}
          id={`coach-week-day-${day.key}`}
          ref={(node) => { daySections.current[day.key] = node }}
          tabIndex={-1}
          onDragOver={(event) => {
            if (!draggingSession || !canReceiveDrop) return
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            setDragOverDate(day.key)
          }}
          onDragLeave={() => dragOverDate === day.key && setDragOverDate(null)}
          onDrop={(event) => {
            event.preventDefault()
            if (draggingSession && canReceiveDrop) proposeReschedule(draggingSession, day.date)
            setDraggingSession(null)
            setDragOverDate(null)
          }}
          className={['scroll-mt-3', dragOverDate === day.key ? 'rounded-xl bg-sky-500/10 ring-1 ring-sky-300/70' : draggingSession && !canReceiveDrop ? 'rounded-xl bg-rose-500/[0.05]' : ''].join(' ')}
          data-coach-week-day={day.label}
          data-coach-week-date={day.key}
        >
          <div className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2 transition ${isSelected ? 'border-sky-400/70 bg-sky-500/15 shadow-[inset_0_1px_12px_rgba(56,189,248,0.08)]' : 'border-sky-400/10 bg-slate-900/55'}`} data-coach-day-selected={isSelected || undefined}>
            <button type="button" onClick={() => day.sessions.length > 0 && toggleDay(day.key)} aria-expanded={day.sessions.length > 0 ? isExpanded : undefined} aria-controls={`coach-day-sessions-${day.key}`} data-coach-day-header={day.key} className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
              <span className="min-w-0"><span className="block text-sm font-semibold text-white">{UK_DAY_LONG[day.label]} · {day.dateLabel}</span><span className="mt-0.5 block text-[10px] font-medium text-sky-100/60">{getCoachDayCountLabel(day.sessions)}</span><span className="sr-only">{day.availability?.windows.length ? `ON · ${day.availability.windows.map((slot) => `${String(slot.hour).padStart(2, '0')}:${String(slot.minute).padStart(2, '0')}–${String(slot.endHour ?? slot.hour + 1).padStart(2, '0')}:${String(slot.endMinute ?? slot.minute).padStart(2, '0')}`).join(', ')}` : 'OFF'}</span></span>
              {day.sessions.length > 0 && <span className="flex items-center gap-2 text-xs font-semibold text-sky-100/75"><span>{day.sessions.length}</span><ChevronDown className={`h-4 w-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} aria-hidden="true" /></span>}
            </button>
            {canManageZoom && (day.sessions.length > 0 || Boolean(day.availability?.windows.length)) ? <button type="button" onClick={() => onCreateSession(day.date)} aria-label={`Додати сесію ${day.key}`} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-400 bg-gradient-to-b from-sky-400 to-sky-700 text-white shadow-[inset_0_1px_5px_rgba(255,255,255,0.35)]"><Plus className="h-5 w-5" /></button> : <button type="button" aria-label={`Переглянути день ${day.key}`} aria-expanded={expandedEmptyDay === day.key} onClick={() => setExpandedEmptyDay(expandedEmptyDay === day.key ? null : day.key)} className="flex h-8 w-8 shrink-0 items-center justify-center text-sky-100/70"><ChevronRight className="h-4 w-4" /></button>}
          </div>
          {day.sessions.length > 0 && isExpanded ? <div id={`coach-day-sessions-${day.key}`} className="relative mt-2 space-y-2 before:absolute before:bottom-3 before:left-[3.5rem] before:top-3 before:w-px before:bg-sky-300/20">{day.sessions.map(renderSession)}</div> : day.sessions.length === 0 && expandedEmptyDay === day.key && <div className="mt-2 flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-700/70 bg-slate-950/30 px-4 py-4 text-center text-xs leading-5 text-white/85"><CalendarDays className="h-5 w-5 text-slate-200" /><span className="max-w-44">На цей день немає запланованих зустрічей</span>{canManageZoom && <button type="button" onClick={() => onCreateSession(day.date)} className="rounded-lg border border-sky-400 bg-gradient-to-b from-sky-600 to-sky-800 px-3 py-2 text-[11px] font-semibold text-white transition hover:brightness-110">+ НОВА СЕСІЯ</button>}</div>}
        </section>
        )
      })}
      {viewMode !== 'day' && archivedSessions.length > 0 && (
        <details className="group rounded-xl border border-white/10 bg-white/[0.02]" data-coach-archive="true">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 text-xs font-semibold text-white/60">
            <span>Архів тижня · {archivedSessions.length}</span>
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-2 px-2 pb-3">
            {archivedSessions.map((session) => (
              <div key={session.id}>
                <p className="px-1 pb-1 text-[11px] text-white/50">{new Intl.DateTimeFormat('uk-UA', { timeZone: KYIV_TIMEZONE, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(session.scheduledAt))}</p>
                {renderSession(session)}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
