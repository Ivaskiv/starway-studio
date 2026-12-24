import { ExpertStatsSection, Greeting } from '@/features/daily-cycle/components/DashboardChrome'
import { isTelegramMiniApp } from '@/features/social/utils/telegramWebApp'

import type { DashboardState } from '../../hooks/dashboard/useDashboardState'

import AiMentorDashboardLevelUpCallout from './AiMentorDashboardLevelUpCallout'
import AiMentorDashboardTodayGuardModal from './AiMentorDashboardTodayGuardModal'
import AiMentorDashboardUserSection from './AiMentorDashboardUserSection'

type Props = {
  state: DashboardState
}

export default function AiMentorDashboardScreenContent({ state }: Props) {
  const isMicrotasks = state.activeTab === 'microtasks' && !state.isExpert
  const compactMicrotasks = isMicrotasks && isTelegramMiniApp(state.location.pathname)
  const spacing = isMicrotasks
    ? `mx-auto max-w-6xl space-y-4 py-4 ${compactMicrotasks ? 'max-md:space-y-4 max-md:py-3' : ''}`
    : 'space-y-8 py-6 lg:space-y-10'
  const greeting = (
    <Greeting
      name={state.name}
      isExpert={state.isExpert}
      isSuperAdmin={state.isSuperAdmin}
      mode={state.activeTab === 'cycle' ? 'cycle' : 'default'}
    />
  )

  return (
    <div className={`px-4 sm:px-6 lg:px-8 ${spacing}`}>
      <AiMentorDashboardLevelUpCallout
        visible={state.showLevelUpCallout}
        onClose={() => state.setShowLevelUpCallout(false)}
      />

      {compactMicrotasks ? (
        <>
          {greeting}
        <div data-testid="day-progress" className="flex min-w-0 items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <h1 className="text-base font-semibold text-[var(--text-primary)]">Мій день</h1>
          <span>{state.visibleMicroTaskProgress.completedCount}/{state.visibleMicroTasks.length} виконано</span>
          <time>{state.activeMicrotaskDateKey.split('-').reverse().join('.')}</time>
        </div>
        </>
      ) : isMicrotasks ? (
        <div className="[&>div]:items-center [&>div]:gap-3 [&>div]:bg-[radial-gradient(ellipse_at_78%_100%,rgba(55,138,221,0.32),transparent_61%),linear-gradient(112deg,#1b203e,#0a1428_60%,#0b203b)] [&>div]:px-4 [&>div]:py-3 sm:[&>div]:px-6">
          {greeting}
        </div>
      ) : greeting}

      {state.isExpert ? (
        <div className="space-y-6">
          <div className="space-y-6 rounded-[24px] border border-white/10 bg-[linear-gradient(180deg,rgba(21,32,54,0.9),rgba(10,18,36,0.95))] p-6 shadow-[0_20px_60px_rgba(0,0,0,0.35)] backdrop-blur-xl">
            <div className="mb-1">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[rgb(var(--accent-soft-rgb))]">
                {state.isSuperAdmin ? 'Аналітика платформи' : 'Аналітика коуча'}
              </p>
              <p className="mt-2 text-sm text-white/50">
                {state.isSuperAdmin ? 'Усі коучі · всі учні' : 'Starway by Nadya · поточний період'}
              </p>
            </div>
            <ExpertStatsSection isSuperAdmin={state.isSuperAdmin} />
          </div>
        </div>
      ) : (
        <AiMentorDashboardUserSection state={state} />
      )}

      <AiMentorDashboardTodayGuardModal state={state} />
    </div>
  )
}
