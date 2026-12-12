import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import type { MicroTask } from '@/features/microTask/types/types';
import { useMicroTasks } from '@/features/microTask/hooks/useMicroTasks';
import { MicroTaskCard } from '@/features/microTask/components/MicroTaskCard';
import { useGetDailyHistoryQuery } from '@/features/daily-cycle/services/daily.api';

import ZoomCalendar from '../calendar/Calendar';
import { UserCreateModal } from './UserCreateModal';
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
    setMySessionsFilter,
    monthStart,
    monthEnd,
    requestedUserSession,
    setRequestedUserSession,
    openPayment,
    visibleCalendarSessions,
    mySessionsPresentation,
    myCalendarSessions,
    sessionHistoryLoadFailed,
    handleBookingCta,
    setCreateAction,
  } = model;
  const canAccessDaily = accessState?.accessControl.hasSubscription === true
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

  const openIndividualSlotSelection = () => {
    if (zoomAccess?.hasFocus === false) {
      void openPayment()
      return
    }
    setActiveSessionsTab('all')
    setCreateAction('individual')
  }

  return (
    <section className="min-w-0">
      <section className="mb-3 rounded-2xl border border-white/[0.08] bg-black/15 p-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-white">Мої сесії</h2>
          {zoomAccess?.hasFocus !== false && (
            <button
              type="button"
              data-user-booking-cta="primary"
              onClick={handleBookingCta}
              className="btn-liquid-primary shrink-0 rounded-xl px-3 py-2 text-[11px] font-semibold"
            >
              ЗАПИСАТИСЯ НА СЕСІЮ
            </button>
          )}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-black/[0.24] p-1" aria-label="Фільтр моїх сесій">
          {([
            { id: 'upcoming', label: 'Майбутні' },
            { id: 'past', label: 'Минулі' },
            { id: 'cancelled', label: 'Скасовані' },
          ] as const).map((filter) => (
            <button
              key={filter.id}
              type="button"
              onClick={() => setMySessionsFilter(filter.id)}
              className={mySessionsFilter === filter.id
                ? 'min-h-9 rounded-lg bg-white/[0.1] px-1.5 py-2 text-[10px] font-semibold text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
                : 'min-h-9 rounded-lg px-1.5 py-2 text-[10px] font-semibold text-[var(--text-muted)] hover:bg-white/[0.04] hover:text-[var(--text-primary)]'}
            >
              <span>{filter.label}</span>
              <span className="ml-1 text-sky-100/70">{mySessionsPresentation.counts[filter.id]}</span>
            </button>
          ))}
        </div>
        {myCalendarSessions.length === 0 && (
          <div className="mt-3 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-3 text-center">
            <p className="text-sm text-white/50">
              {sessionHistoryLoadFailed
                ? 'Не вдалося завантажити історію сесій. Спробуйте ще раз.'
                : mySessionsPresentation.emptyMessage}
            </p>
            {!sessionHistoryLoadFailed && mySessionsFilter === 'upcoming' && zoomAccess?.hasFocus !== false && (
              <button
                type="button"
                onClick={handleBookingCta}
                className="mt-2 text-xs font-semibold text-sky-100 underline underline-offset-2"
              >
                ЗАПИСАТИСЯ НА СЕСІЮ
              </button>
            )}
          </div>
        )}
      </section>

      <UserCreateModal model={model} />

      <div className="rounded-[22px] border border-white/[0.08] bg-black/[0.12] p-2.5">
        <UserCalendarTasks render={(activities, onOpenActivity) => <ZoomCalendar
          mode="user"
          activities={activities}
          onOpenActivity={onOpenActivity}
          userId={userId}
          sessionSource={{ from: monthStart, to: monthEnd, sessions: calendarSessions }}
          includeUserHistory={mySessionsFilter !== 'upcoming'}
          requestedUserSession={requestedUserSession}
          onRequestedUserSessionHandled={() => setRequestedUserSession(null)}
          hasFocusAccess={canBookVisibleGroupPractice}
          dailyCycleState={accessState ? undefined : isAccessError ? 'error' : 'loading'}
          dailyCycle={canAccessDaily ? { history: dailyHistory ?? [], morningTime: user?.settings?.notifications?.morningTime ?? '09:00', eveningTime: user?.settings?.notifications?.eveningTime ?? '21:00', timezone: user?.settings?.notifications?.timezone ?? 'Europe/Kyiv' } : undefined}
          onRestrictedGroupAction={() => void openPayment()}
          onFindAvailableSlots={openIndividualSlotSelection}
        />} />
      </div>
      <Link to="/miniapp/journal" className="mt-3 block rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-center text-sm font-semibold text-white">МІЙ ЩОДЕННИК</Link>
      {!canBookVisibleGroupPractice && (
        <section className="mt-3 rounded-2xl border border-sky-300/20 bg-sky-500/[0.08] p-3 text-center">
          <button
            type="button"
            onClick={() => void openPayment()}
            className="btn-liquid-primary w-full rounded-xl px-3 py-3 text-[11px] font-semibold"
          >
            АКТИВУВАТИ ДОСТУП І ЗАПИСАТИСЯ
          </button>
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Після оплати ти зможеш бронювати сесії та отримувати нагадування.
          </p>
        </section>
      )}
    </section>
  );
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
