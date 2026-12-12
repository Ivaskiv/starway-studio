import { useAuth } from '@/features/auth/hooks/useAuth'
import { useSessionOrchestrator } from '@/features/auth/context/SessionOrchestratorContext'
import { useSystemState } from '@/features/auth/hooks/useSystemState'
import { useGetDailyHistoryQuery } from '@/features/daily-cycle/services/daily.api'
import { getSessionCompletedAt } from '@/features/daily-cycle/helpers/dailyCycleFlow.utils'
import { hasSessionAnswers } from '@/features/daily-cycle/utils/dashboard.utils'
import { useGetSummaryQuery } from '@/features/gamification/services/gamification.api'
import { useGetActiveMicroTasksQuery } from '@/features/microTask/api/api'
import { getMicroTaskSphereMeta } from '@/features/microTask/utils/sphereMeta'
import { useUserProgress } from '@/features/user/hooks/useUserProgress'
import { useGetTrialStatusQuery } from '@/features/trial/services/trial.api'
import { TRIAL_TOTAL_DAYS } from '@/features/trial/utils/trialProgress'
import { useGetWheelHistoryQuery } from '@/features/wheel/services/wheel.api'
import { GlassCard } from '@/ui'
import { BarChart3, Check, CheckCircle2, ChevronRight, CircleDashed, Flame, ListTodo, Orbit, Sparkles, SunMedium, Target } from 'lucide-react'
import { useMemo } from 'react'

interface MentorProgressContentProps {
  compact?: boolean
  onOpenEntry?: () => void
  onOpenWheel?: () => void
  onOpenWebMap?: () => void
  onOpenDailyCycle?: () => void
}

export default function MentorProgressContent({
  compact = false,
  onOpenEntry,
  onOpenWheel,
  onOpenWebMap,
  onOpenDailyCycle,
}: MentorProgressContentProps) {
  const { user } = useAuth()
  const { appState: sessionStatus } = useSessionOrchestrator()
  const { accessControl, subscription } = useSystemState()
  const userId = user?.id ?? ''
  const canLoadOwnProgress = Boolean(userId) && sessionStatus === 'authenticated'
  const { data: summary } = useGetSummaryQuery(undefined, { skip: !canLoadOwnProgress })
  const { data: trial } = useGetTrialStatusQuery(undefined, { skip: !canLoadOwnProgress })
  const { data: dailyHistory, isLoading: isHistoryLoading } = useGetDailyHistoryQuery(undefined, { skip: !canLoadOwnProgress })
  const { data: wheelHistory = [] } = useGetWheelHistoryQuery({ userId, limit: 12 }, { skip: !canLoadOwnProgress })
  const { data: microTasks } = useGetActiveMicroTasksQuery(undefined, { skip: !canLoadOwnProgress })
  const { journeyMilestones, dayNumber, coreProgress } = useUserProgress()

  const hasPremiumAccess = Boolean(
    subscription?.isActive
    || accessControl?.hasSubscription
    || trial?.isPaid
    || trial?.isActive,
  )
  const isPaidCycle = Boolean(subscription?.isActive || accessControl?.hasSubscription || trial?.isPaid)
  const currentDay = dayNumber || Math.max(0, trial?.currentDay ?? 0)
  const journeyTotalDays = isPaidCycle ? 30 : TRIAL_TOTAL_DAYS
  const trialProgress = journeyTotalDays > 0
    ? Math.min(100, Math.round((currentDay / journeyTotalDays) * 100))
    : 0
  const totalSessions = dailyHistory?.length ?? 0
  const totalWheels = wheelHistory.length
  const activeMicroTasks = (microTasks ?? []).filter(task => !task.status || task.status === 'PENDING' || task.status === 'manual')
  const completedMicroTasks = (microTasks ?? []).filter(task => task.status === 'COMPLETED')
  const lastCycle = dailyHistory?.find(({ content }) => (
    getSessionCompletedAt(content, 'morning') || getSessionCompletedAt(content, 'evening')
    || hasSessionAnswers(content ?? null, 'morning') || hasSessionAnswers(content ?? null, 'evening')
  ))
  const morningSaved = Boolean(getSessionCompletedAt(lastCycle?.content, 'morning'))
  const eveningSaved = Boolean(getSessionCompletedAt(lastCycle?.content, 'evening'))
  const cycleStatus = morningSaved && eveningSaved ? 'Ранок і вечір збережено'
    : morningSaved ? 'Ранок збережено'
      : eveningSaved ? 'Вечір збережено'
        : lastCycle ? 'Є відповіді'
          : dailyHistory ? 'Сесій ще немає'
            : isHistoryLoading ? 'Завантажуємо…' : 'Історія недоступна'
  const journeyStepMap = useMemo(() => new Map(journeyMilestones.map(step => [step.id, step])), [journeyMilestones])
  const tasksBySphere = activeMicroTasks.reduce<Record<string, number>>((acc, task) => {
    const key = task.sphere ?? 'general'
    acc[key] = (acc[key] ?? 0) + 1
    return acc
  }, {})
  const focusSpheres = Object.entries(tasksBySphere)
    .sort((left, right) => right[1] - left[1])
    .slice(0, compact ? 3 : 5)
  const reportsCount = Number(Boolean(trial?.hasDay4Mirror)) + Number(Boolean(trial?.hasDay7Mirror))
  const level = summary?.xp.level ?? 1
  const totalPoints = summary?.rewards.bitMind ?? 0
  const streak = summary?.streak.current ?? 0
  const nextLevelXp = summary?.xp.nextLevelXp ?? 0
  const currentLevelXp = summary?.xp.currentLevelXp ?? 0
  const levelProgress = nextLevelXp > 0
    ? Math.min(100, Math.round((currentLevelXp / nextLevelXp) * 100))
    : 100

  const statCards = [
    { label: 'Рівень', value: level, icon: Sparkles },
    { label: 'BITMIND', value: totalPoints, icon: BarChart3 },
    { label: 'Streak', value: streak, icon: Flame },
    { label: 'Сесії', value: totalSessions, icon: CheckCircle2 },
  ]

  const mentorBlocks = [
    { label: 'Точка запуску', value: journeyStepMap.get('entry')?.status === 'done' ? 'Готово' : 'Ще ні', sub: 'Фіксація старту', icon: SunMedium, done: journeyStepMap.get('entry')?.status === 'done' },
    { label: 'Колесо балансу', value: totalWheels, sub: 'Усього заповнень', icon: Orbit, done: journeyStepMap.get('wheel')?.status === 'done' },
    { label: 'WEB-Карта', value: journeyStepMap.get('web_map')?.status === 'done' ? 'Готово' : 'Ще ні', sub: 'Звʼязки та ресурси', icon: BarChart3, done: journeyStepMap.get('web_map')?.status === 'done' },
    { label: 'ABsystem', value: coreProgress.goalsDone ? 'Ціль збережено' : 'Ціль не підтверджено', sub: null, icon: Target, done: coreProgress.goalsDone },
    { label: 'Щоденний цикл', value: cycleStatus, sub: microTasks ? `${activeMicroTasks.length} активних · ${completedMicroTasks.length}/${microTasks.length}` : null, icon: ListTodo, done: morningSaved && eveningSaved },
  ]

  if (compact) {
    const compactStatCards = statCards.filter(({ label }) => ['Рівень', 'Сесії', 'Streak'].includes(label))
    const nextMilestone = mentorBlocks.find(({ done }) => !done)

    return (
      <div className="space-y-3" data-mentor-progress="compact">
        <div className="grid grid-cols-3 gap-2" data-compact-metrics>
          {compactStatCards.map((card) => (
            <GlassCard key={card.label} className="min-w-0 p-3">
              <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <card.icon className="h-3.5 w-3.5 shrink-0 text-[rgb(var(--accent-soft-rgb))]" />
                <span className="truncate text-[10px] uppercase tracking-wide">{card.label}</span>
              </div>
              <p className="mt-1 text-xl font-semibold text-[var(--text-primary)]">{card.value}</p>
            </GlassCard>
          ))}
        </div>

        <GlassCard className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[rgb(var(--accent-soft-rgb))]">Етапи програми</p>
          <div className="relative mt-3 space-y-2 before:absolute before:bottom-3 before:left-3 before:top-3 before:w-px before:-translate-x-1/2 before:bg-[rgb(var(--accent-soft-rgb))]" data-program-timeline="true">
            {mentorBlocks.map((block) => {
              const isCycle = block.icon === ListTodo
              const isActive = !block.done && (block === nextMilestone || (isCycle && Boolean(lastCycle)))

              return (
                <div key={block.label} className="relative flex items-center gap-2.5" data-program-milestone data-milestone-state={block.done ? 'completed' : isActive ? 'active' : 'future'}>
                  <span className={block.done ? 'z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[var(--semantic-success)] bg-[var(--bg-secondary)] text-[var(--semantic-success)]' : isActive ? 'relative z-10 h-6 w-6 shrink-0 rounded-full border-2 border-[var(--text-muted)] bg-[var(--bg-secondary)] shadow-[0_0_8px_rgba(var(--accent-rgb),0.3)]' : 'z-10 h-6 w-6 shrink-0 rounded-full border-2 border-[var(--text-muted)] bg-[var(--bg-secondary)]'} aria-hidden="true">
                    {block.done && <Check className="h-3 w-3" />}
                    {isActive && <span data-active-arc="true" className="absolute -inset-0.5 rounded-full border-2 border-transparent border-t-[rgb(var(--accent-soft-rgb))] border-r-[rgb(var(--accent-soft-rgb))]" />}
                  </span>
                  <div className={isActive ? 'relative flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[rgba(var(--accent-soft-rgb),0.55)] bg-[linear-gradient(135deg,rgba(var(--accent-soft-rgb),0.18),var(--bg-secondary))] px-3 py-2.5 shadow-sm' : 'relative flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2.5'}>
                  {block.label === 'Точка запуску' && onOpenEntry && <button type="button" aria-label="Відкрити історію точки запуску" onClick={onOpenEntry} className="absolute inset-0 z-10 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]" />}
                  {block.label === 'Колесо балансу' && onOpenWheel && <button type="button" aria-label="Відкрити колесо балансу" onClick={onOpenWheel} className="absolute inset-0 z-10 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]" />}
                  {block.label === 'WEB-Карта' && onOpenWebMap && <button type="button" aria-label="Відкрити WEB-Карту" onClick={onOpenWebMap} className="absolute inset-0 z-10 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]" />}
                  {isCycle && onOpenDailyCycle && <button type="button" aria-label="Відкрити щоденний цикл" onClick={onOpenDailyCycle} className="absolute inset-0 z-10 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]" />}
                  <block.icon className="h-4 w-4 shrink-0 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[var(--text-primary)]">{block.label}</p>
                    {block.sub && <p className="text-xs text-[var(--text-muted)]">{block.sub}</p>}
                  </div>
                  <span className={block.done ? 'text-xs font-semibold text-[var(--semantic-success)]' : 'text-xs font-semibold text-[var(--text-muted)]'}>
                    {block.value}
                  </span>
                  {(isActive || (isCycle && onOpenDailyCycle)) && <ChevronRight className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />}
                  </div>
                </div>
              )
            })}
          </div>
        </GlassCard>
      </div>
    )
  }

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      <GlassCard className={compact ? 'p-4' : 'p-6'}>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[rgb(var(--accent-soft-rgb))]">
          Прогрес ABSystem
        </p>
        <h3 className="mt-2 text-xl font-semibold text-[var(--text-primary)]">
          {currentDay >= journeyTotalDays ? 'Програма завершена' : 'Прогрес програми'}
        </h3>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          {Math.min(currentDay, journeyTotalDays)} із {journeyTotalDays} днів програми
        </p>

        <div className="mt-4 flex items-center justify-between gap-3 text-sm">
          <span className="text-[var(--text-muted)]">Прогрес програми</span>
          <span className="font-semibold text-[var(--text-primary)]">{trialProgress}%</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-tertiary)]" role="progressbar" aria-label="Прогрес програми" aria-valuemin={0} aria-valuemax={100} aria-valuenow={trialProgress}>
          <div
            className="h-full rounded-full bg-[linear-gradient(90deg,rgba(var(--accent-soft-rgb),0.92),rgba(var(--accent-rgb),0.98))]"
            ref={element => {
              if (element) element.style.width = `${trialProgress}%`
            }}
          />
        </div>

        <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--text-muted)]">Фактичний день участі</span>
            <span className="font-semibold text-[var(--text-primary)]">{currentDay || '—'}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--text-muted)]">Статус доступу</span>
            <span className="font-semibold text-[var(--text-primary)]">{hasPremiumAccess ? 'Активний' : 'Неактивний'}</span>
          </div>
        </div>
      </GlassCard>

      <div className={`grid gap-3 ${compact ? 'grid-cols-2' : 'grid-cols-2 xl:grid-cols-4'}`}>
        {statCards.map((card) => (
          <GlassCard key={card.label} className="p-4">
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <card.icon className="h-4 w-4 text-[rgb(var(--accent-soft-rgb))]" />
              <span className="text-[11px] uppercase tracking-wide">{card.label}</span>
            </div>
            <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{card.value}</p>
          </GlassCard>
        ))}
      </div>

      <GlassCard className={compact ? 'p-4' : 'p-6'}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h4 className="text-base font-semibold text-[var(--text-primary)]">Структура прогресу</h4>
            <p className="text-sm text-[var(--text-muted)]">Усі ключові блоки ABsystem на одній сторінці.</p>
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-muted)]">
            До рівня: {Math.max(nextLevelXp - currentLevelXp, 0)} XP
          </div>
        </div>

        <div className="mb-5 h-2 overflow-hidden rounded-full bg-[var(--bg-tertiary)]">
          <div
            className="h-full rounded-full bg-[linear-gradient(90deg,rgba(var(--accent-soft-rgb),0.92),rgba(var(--accent-rgb),0.98))]"
            ref={element => {
              if (element) element.style.width = `${levelProgress}%`
            }}
          />
        </div>

        <div className={`grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-2'}`}>
          {mentorBlocks.map((block) => (
            <div
              key={block.label}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4"
            >
              <div className="flex items-center gap-3">
                <span className="btn-icon h-10 w-10 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true">
                  <block.icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[var(--text-primary)]">{block.label}</p>
                  {block.sub && <p className="text-xs text-[var(--text-muted)]">{block.sub}</p>}
                </div>
                <span className={block.done ? 'text-[var(--color-success)]' : 'text-[var(--text-primary)]'}>
                  {typeof block.value === 'number' ? block.value : block.value}
                </span>
              </div>
            </div>
          ))}
        </div>

        {focusSpheres.length > 0 && (
          <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">Сфери у фокусі</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Активні мікрозавдання вже мапляться на відповідні грані трекера.
                </p>
              </div>
              <span className="rounded-full bg-[rgba(var(--accent-rgb),0.12)] px-2.5 py-1 text-[10px] font-semibold text-[var(--accent)]">
                {activeMicroTasks.length} активних
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {focusSpheres.map(([sphere, count]) => {
                const meta = getMicroTaskSphereMeta(sphere)
                return (
                  <span
                    key={sphere}
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]"
                  >
                    <span>{meta.emoji}</span>
                    <span>{meta.label}</span>
                    <span className="text-[var(--accent)]">{count}</span>
                  </span>
                )
              })}
            </div>
          </div>
        )}

        {!hasPremiumAccess ? (
          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-3 text-sm text-[var(--text-muted)]">
            <CircleDashed className="h-4 w-4" />
            Історія збережена. Нові дії потребують активного доступу, але пройдене лишається видимим.
          </div>
        ) : null}
      </GlassCard>
    </div>
  )
}
