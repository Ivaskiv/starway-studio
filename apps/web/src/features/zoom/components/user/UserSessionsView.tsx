import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, CalendarPlus, CalendarX, History, X, type LucideIcon } from 'lucide-react';
import type { MicroTask } from '@/features/microTask/types/types';
import { useMicroTasks } from '@/features/microTask/hooks/useMicroTasks';
import { MicroTaskCard } from '@/features/microTask/components/MicroTaskCard';
import { useGetDailyHistoryQuery } from '@/features/daily-cycle/services/daily.api';

import ZoomCalendar from '../calendar/Calendar';
import { UserCreateModal } from './UserCreateModal';
import { IndividualBookingSuccess } from './IndividualBookingSuccess'
import { BookingAccessNotice } from './BookingAccessNotice';
import { BOOKING_FAB_LABEL } from '../../content/bookingLabels';
import type { UserZoomPanelModel } from '../../UserZoomPanel';

export function UserSessionsView({ model }: { model: UserZoomPanelModel }) {
  const {
    userId,
    user,
    accessState,
    isAccessError,
    zoomAccess,
    activeTab,
    setActiveSessionsTab,
    mySessionsFilter,
    monthStart,
    monthEnd,
    requestedUserSession,
    setRequestedUserSession,
    visibleCalendarSessions,
    myCalendarSessions,
    setCreateAction,
    bookingSuccess,
    closeBookingSuccess,
    focusDateKey,
    setFocusDateKey,
  } = model;
  const navigate = useNavigate()
  // Actions that need a subscription lead to the plans page; they never start a payment on their own.
  const [accessNoticeOpen, setAccessNoticeOpen] = useState(false)
  const openPlans = () => navigate('/miniapp/profile?panel=subscription')
  const showAccessNotice = () => setAccessNoticeOpen(true)
  const canAccessDaily = accessState?.dayAccess ?? accessState?.accessControl?.hasSubscription === true
  const { data: dailyHistory } = useGetDailyHistoryQuery(undefined, { skip: !canAccessDaily })
  // The backend exposes only the one trial-eligible Monday group practice for
  // PREMIUM. It is bookable server-side, but PREMIUM must not be treated as
  // full FOCUS elsewhere in the USER surface.
  const canBookVisibleGroupPractice =
    zoomAccess?.hasFocus === true || zoomAccess?.state === 'PREMIUM';
  const calendarSessions = mySessionsFilter === 'upcoming'
    ? Array.from(
        new Map(
          [...visibleCalendarSessions, ...myCalendarSessions].map((session) => [session.id, session]),
        ).values(),
      )
    : myCalendarSessions

  if (activeTab !== 'sessions') return null;

  // Only the group practice needs ФОКУС. Individual sessions and Zoom Battle are paid on their own.
  const openGroupPractices = () => {
    if (zoomAccess && !canBookVisibleGroupPractice) {
      setCreateAction(null)
      showAccessNotice()
      return
    }
    setCreateAction('group')
  }

  const openIndividualSlotSelection = () => {
    setAccessNoticeOpen(false)
    setActiveSessionsTab('all')
    setCreateAction('individual')
  }

  const openBookingMenu = () => {
    setActiveSessionsTab('all')
    setCreateAction('menu')
  }

  return (
    <section className="min-w-0 pb-20">
      <UserCreateModal model={model} groupNeedsFocus={Boolean(zoomAccess) && !canBookVisibleGroupPractice} onSelectGroup={openGroupPractices} />
      {bookingSuccess ? <IndividualBookingSuccess dateLabel={bookingSuccess.dateLabel} timeLabel={bookingSuccess.timeLabel} onClose={closeBookingSuccess} /> : null}
      {accessNoticeOpen ? <BookingAccessNotice expiredAt={zoomAccess?.expiresAt ?? null} onClose={() => setAccessNoticeOpen(false)} onOpenPlans={() => { setAccessNoticeOpen(false); openPlans() }} onOpenIndividual={openIndividualSlotSelection} /> : null}

      <div className="rounded-[22px] border border-white/[0.08] bg-black/[0.12] p-2.5">
        <UserCalendarTasks render={(activities, onOpenActivity) => <ZoomCalendar
          mode="user"
          activities={activities}
          onOpenActivity={onOpenActivity}
          userId={userId}
          sessionSource={{ from: monthStart, to: monthEnd, sessions: calendarSessions }}
          includeUserHistory={mySessionsFilter !== 'upcoming'}
          focusDateKey={focusDateKey}
          onFocusDateHandled={() => setFocusDateKey(null)}
          requestedUserSession={requestedUserSession}
          onRequestedUserSessionHandled={() => setRequestedUserSession(null)}
          hasFocusAccess={canBookVisibleGroupPractice}
          dailyCycleState={accessState ? undefined : isAccessError ? 'error' : 'loading'}
          dailyCycle={canAccessDaily ? { history: dailyHistory ?? [], morningTime: user?.settings?.notifications?.morningTime ?? '09:00', eveningTime: user?.settings?.notifications?.eveningTime ?? '21:00', timezone: user?.settings?.notifications?.timezone ?? 'Europe/Kyiv' } : undefined}
          onRestrictedGroupAction={showAccessNotice}
          onFindAvailableSlots={openIndividualSlotSelection}
          headerSlot={<SessionFilterIcons model={model} />}
        />} />
      </div>
      <button
        type="button"
        data-user-booking-fab="primary"
        aria-label={BOOKING_FAB_LABEL}
        onClick={openBookingMenu}
        className="fixed bottom-28 right-4 z-[80] flex min-h-12 items-center gap-2 rounded-full border border-[rgba(var(--accent-soft-rgb),0.7)] bg-[var(--surface)] px-4 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-primary)] shadow-lg transition-colors hover:border-[var(--text-primary)]"
      >
        <CalendarPlus aria-hidden="true" className="h-5 w-5" />
        {BOOKING_FAB_LABEL}
      </button>
    </section>
  );
}

const FILTER_ICONS: ReadonlyArray<{ id: 'upcoming' | 'past' | 'cancelled'; label: string; Icon: LucideIcon }> = [
  { id: 'upcoming', label: 'Майбутні', Icon: CalendarClock },
  { id: 'past', label: 'Минулі', Icon: History },
  { id: 'cancelled', label: 'Скасовані', Icon: CalendarX },
]

function SessionFilterIcons({ model }: { model: UserZoomPanelModel }) {
  const { mySessionsFilter, setMySessionsFilter, mySessionsPresentation } = model
  return (
    <div role="group" aria-label="Фільтр моїх сесій" className="flex items-center gap-1.5">
      {FILTER_ICONS.map(({ id, label, Icon }) => {
        const active = mySessionsFilter === id
        const count = mySessionsPresentation.counts[id]
        return (
          <button
            key={id}
            type="button"
            title={`${label}: ${count}`}
            aria-label={`${label}: ${count}`}
            aria-pressed={active}
            onClick={() => setMySessionsFilter(id)}
            className={`relative flex h-8 items-center justify-center gap-1.5 rounded-full border transition-colors ${active
              ? 'border-[rgba(var(--accent-soft-rgb),0.7)] bg-[rgba(var(--accent-soft-rgb),0.18)] px-3 text-[var(--text-primary)]'
              : 'w-8 border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
          >
            <Icon aria-hidden="true" className="h-4 w-4" />
            {active && <span className="text-[11px] font-semibold">{label}</span>}
            {count > 0 && (
              <span className="absolute -right-1 -top-1 min-w-4 rounded-full border border-[var(--border)] bg-[var(--surface)] px-1 text-[9px] leading-4 text-[var(--text-secondary)]">{count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

function UserCalendarTasks({ render }: { render: (tasks: MicroTask[], open: (id: string) => void) => ReactNode }) {
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const taskState = useMicroTasks()
  const selectedTask = taskState.tasks.find(task => task.id === selectedTaskId)
  return <>
    {taskState.isError && <p role="alert" className="text-xs text-rose-200">Не вдалося завантажити мікрозавдання.</p>}
    {render(taskState.tasks, setSelectedTaskId)}
      {selectedTask && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 px-3 pb-28 pt-4">
          <div role="dialog" aria-modal="true" aria-label="Деталі завдання" className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-slate-950 p-3">
            <div className="mb-2 flex justify-end"><button type="button" aria-label="Закрити" onClick={() => setSelectedTaskId(null)} className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/80"><X aria-hidden="true" className="h-5 w-5" /></button></div>
            <MicroTaskCard task={selectedTask} position={taskState.tasks.findIndex(task => task.id === selectedTask.id) + 1}
              onComplete={() => void taskState.completeTask(selectedTask.id)}
              onSkip={() => void taskState.skipTask(selectedTask.id)}
              onDelete={() => { void taskState.deleteTask(selectedTask.id); setSelectedTaskId(null) }}
              onSetProgress={(value) => void taskState.updateProgress(selectedTask.id, value)}
              onToggleStep={(index, done) => void taskState.updateStep(selectedTask.id, index, done)} />
          </div>
        </div>
      )}
  </>
}
