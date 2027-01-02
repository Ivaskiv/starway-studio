import { useEffect, useRef, useState, type ReactNode } from 'react'

import type { MicroTask } from '@/features/microTask/types/types'
import type { ZoomCalendarSession } from '../../zoom.types'
import {
  getNormalizedSessionType,
  isPastDate,
  isSameDay,
} from '../../zoom.utils'
import {
  useCalendar,
  type CalendarProps,
} from '../../hooks/useCalendar'
import { getKyivDateKey, KYIV_TIME_LABEL } from '../../utils/zoomDateTime.utils'

import { QuestionModal } from './QuestionModal'
import { DaySessionsSheet } from './DaySessionsSheet'
import { SessionCard } from './SessionCard'
import { SessionForm } from './SessionForm'
import { CalendarMonthGrid, CoachTodayBanner, CoachToolbar, CoachWeekList } from './CoachCalendarViews'
import { UserDailySessionRows, UserTaskRow, type UserDailyCycle } from './UserDayEvents'
import { UserSessionRow } from './UserSessionRow'
import { UserWeekNav, UserWeekSelector, type UserCalendarPresentationMode } from './UserWeekControls'
import { UserWeekView } from './UserWeekView'
import { formatCalendarDateValue, parseCalendarDateValue, taskCalendarDate, UK_MONTH_GENITIVE } from './calendarDates'
import {
  findNearestBookableUserSession,
  isAvailableIndividualSlot,
  isExpiredIndividualReservation,
  routeUserBookingAttempt,
} from './userSessionPresentation'


export default function Calendar(
  props: CalendarProps & {
    requestedUserSession?: ZoomCalendarSession | null
    onRequestedUserSessionHandled?: () => void
    /** Day (YYYY-MM-DD) to open expanded, e.g. right after a booking. */
    focusDateKey?: string | null
    onFocusDateHandled?: () => void
    hasFocusAccess?: boolean
    onRestrictedGroupAction?: () => void
    onFindAvailableSlots?: () => void
    /** Compact controls rendered on the left of the «час за Києвом» row. */
    headerSlot?: ReactNode
    onAvailableIndividualSlot?: (session: ZoomCalendarSession) => void
    includeUserHistory?: boolean
    activities?: MicroTask[]
    onOpenActivity?: (id: string) => void
    dailyCycle?: UserDailyCycle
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
    <UserTaskRow key={task.id} task={task} index={index} onOpen={props.onOpenActivity} />
  )
  const selectedUserDayKey = formatCalendarDateValue(currentDate)
  const renderDailySessions = (dayKey: string, daytime: ReactNode, night: ReactNode) => (
    <UserDailySessionRows dayKey={dayKey} selectedDayKey={selectedUserDayKey} dailyCycle={props.dailyCycle} dailyCycleState={props.dailyCycleState} daytime={daytime} night={night} />
  )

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

  const { focusDateKey, onFocusDateHandled } = props
  useEffect(() => {
    if (!focusDateKey || mode !== 'user') return
    const day = parseCalendarDateValue(focusDateKey)
    if (day) selectUserDay(day)
    onFocusDateHandled?.()
    // selectUserDay only touches local state; run once per requested day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusDateKey])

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

  const renderUserSessionCard = (session: ZoomCalendarSession) => (
    <UserSessionRow key={session.id} session={session} onOpen={openUserSession} />
  )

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

      {mode === 'coach' && todaySession && <CoachTodayBanner todaySession={todaySession} />}

      {mode === 'coach'
        ? <CoachToolbar view={view} setView={setView} prevPeriod={prevPeriod} nextPeriod={nextPeriod} periodLabel={periodLabel} />
        : <UserWeekNav weekLabel={userWeekLabel} currentDate={currentDate} setCurrentDate={setCurrentDate} prevPeriod={prevPeriod} nextPeriod={nextPeriod} />}

      {mode === 'user' && view === 'week' && (
        <UserWeekSelector
          weekDays={weekDays}
          currentDate={currentDate}
          presentationMode={userPresentationMode}
          onPresentationModeChange={setUserPresentationMode}
          sessionsOnDay={sessionsOnDay}
          activities={props.activities}
          onSelectDay={selectUserDay}
        />
      )}

      {view === 'month' && (
        <CalendarMonthGrid monthGrid={monthGrid} sessionsOnDay={sessionsOnDay} handleDayClick={handleDayClick} isUserMode={mode === 'user'} />
      )}

      {view === 'week' && mode === 'coach' && (
        <CoachWeekList
          weekDays={weekDays}
          sessionsOnDay={sessionsOnDay}
          handleDayClick={handleDayClick}
          onSelectSession={(session) => { setSelectedSession(session); setCreateDate(null) }}
        />
      )}

      {view === 'week' && mode === 'user' && (
        <UserWeekView
          userWeekDays={userWeekDays}
          userPresentationMode={userPresentationMode}
          selectedUserDayKey={selectedUserDayKey}
          expandedUserDayKeys={expandedUserDayKeys}
          daySectionRefs={userDaySections}
          dailyCycle={props.dailyCycle}
          dailyCycleState={props.dailyCycleState}
          nearestSlotsMessage={nearestSlotsMessage}
          toggleUserDay={toggleUserDay}
          findNearestAvailableSlots={findNearestAvailableSlots}
          nextPeriod={nextPeriod}
          renderUserTask={renderUserTask}
          renderDailySessions={renderDailySessions}
          renderUserSessionCard={renderUserSessionCard}
        />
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
