import { memo, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CheckCircle2, ChevronRight, Crown, FileText, Lock, Sparkles } from 'lucide-react'

import { ROUTES } from '@/config/routes'
import { cn } from '@/lib/utils'
import { useAppFlowStore } from '@/features/app/useAppFlowStore'
import { useTrackFrontendEventMutation } from '@/features/analytics/services/events.api'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { dashboardDesignSystem } from '@/styles/design-system'
import { getProgressWidthClass } from '@/features/wheel/utils/progressBar'
import type { MonthPlan, WebMapGoal } from '@/features/web-map/services/web-map.api'
import { useSetPrimaryGoalMutation, useUpdateGoalProgressMutation } from '@/features/web-map/services/web-map.api'
import { isWheelSphereId, WHEEL_CATEGORY_MAP } from '@/features/wheel/types/wheel.types'
import { displayWebMapText } from '@/features/vision/utils/webMap.utils'
import { useGetVisionQuery } from '@/features/vision/services/vision.api'
import { isTelegramMiniApp } from '@/features/social/utils/telegramWebApp'

import { CoachTab } from '../components/tabs/CoachTab'
import { VisionSystemGraph } from '../components/VisionSystemGraph'
import { GoalsTab } from '../components/tabs/GoalsTab'
import { MonthsTab } from '../components/tabs/MonthsTab'
import { useVisionPage } from '../hooks/useVisionPage'
import type { ActiveTab } from '../types/vision.types'

type VisionEvent =
  | { type: 'FOCUS_SET'; sphere: string | null }
  | { type: 'HOVER_SET'; sphere: string | null }
  | { type: 'GOAL_SET'; goalId: string | null }
  | { type: 'MONTH_PLAN_SET'; plan: MonthPlan | null }
  | { type: 'DAY_ACTION_SET'; action: string | null }
  | { type: 'DAY_RESULT_SET'; result: 'done' | 'not_started' | 'postponed' | 'dropped' | null }
  | { type: 'DATA_UPDATE'; data: { weakestSphere: string | null; goalId: string | null; plan: MonthPlan | null; action: string | null } }

type VisionState = {
  activeSphere: string | null
  hoveredSphere: string | null
  goalId: string | null
  monthPlan: MonthPlan | null
  dayAction: string | null
  dayResult: 'done' | 'not_started' | 'postponed' | 'dropped' | null
  skipHistory: Array<'not_started' | 'postponed' | 'dropped'>
}

const TAB_LABELS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'goals', label: 'Цілі' },
  { id: 'months', label: 'Місяці' },
  { id: 'analysis', label: 'Аналіз' },
  { id: 'coach', label: 'Коуч' },
]
const USER_IDENTITY_KEY = 'starway_user_identity_v1'
const USER_IDENTITY_LOCK_KEY = 'starway_user_identity_locked_v1'
const IMPACT_MAP: Record<string, string[]> = {
  finance: ['freedom', 'mind'],
  career: ['finance', 'selfDevelopment'],
  relationships: ['energy', 'mind'],
  energy: ['career', 'selfDevelopment'],
  freedom: ['energy', 'relationships'],
  mind: ['freedom', 'career'],
  health: ['energy', 'freedom'],
  selfDevelopment: ['career', 'finance'],
}
const initialState: VisionState = {
  activeSphere: null,
  hoveredSphere: null,
  goalId: null,
  monthPlan: null,
  dayAction: null,
  dayResult: null,
  skipHistory: [],
}

const visionTokens = dashboardDesignSystem.vision

function visionReducer(state: VisionState, event: VisionEvent): VisionState {
  switch (event.type) {
    case 'FOCUS_SET': return { ...state, activeSphere: event.sphere }
    case 'HOVER_SET': return { ...state, hoveredSphere: event.sphere }
    case 'GOAL_SET': return { ...state, goalId: event.goalId }
    case 'MONTH_PLAN_SET': return { ...state, monthPlan: event.plan }
    case 'DAY_ACTION_SET': return { ...state, dayAction: event.action }
    case 'DAY_RESULT_SET':
      return event.result && event.result !== 'done'
        ? { ...state, dayResult: event.result, skipHistory: [...state.skipHistory.slice(-6), event.result] }
        : { ...state, dayResult: event.result }
    case 'DATA_UPDATE':
      return { ...state, activeSphere: state.activeSphere ?? event.data.weakestSphere, goalId: state.goalId ?? event.data.goalId, monthPlan: state.monthPlan ?? event.data.plan, dayAction: state.dayAction ?? event.data.action }
    default: return state
  }
}

function mapSphereToGoal(sphere: string | null, goals: WebMapGoal[]) {
  if (!sphere) return goals[0] ?? null
  return goals.find((goal) => goal.sphere === sphere) ?? goals[0] ?? null
}

function buildMonthPlan(goal: WebMapGoal | null, plans: MonthPlan[]) {
  if (!goal) return plans[0] ?? null
  return plans.find((plan) => plan.goalIds.includes(goal.id)) ?? plans[0] ?? null
}

function pickTodayAction(plan: MonthPlan | null, goal: WebMapGoal | null) {
  if (plan?.actions.length) return plan.actions[new Date().getDate() % plan.actions.length] ?? plan.actions[0] ?? null
  return goal?.actions[0] ?? null
}

function formatStrategyPeriod(createdAt: string | undefined): string | null {
  if (!createdAt) return null
  const created = new Date(createdAt)
  if (!Number.isFinite(created.getTime())) return null

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(created)
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value)
  const year = value('year')
  const month = value('month')
  const day = value('day')
  const anniversaryYear = year + 1
  const leapYear = anniversaryYear % 4 === 0 && (anniversaryYear % 100 !== 0 || anniversaryYear % 400 === 0)
  const anniversaryDay = month === 2 && day === 29 && !leapYear ? 28 : day
  const format = (date: number, dateMonth: number, dateYear: number) =>
    `${String(date).padStart(2, '0')}.${String(dateMonth).padStart(2, '0')}.${dateYear}`
  return `${format(day, month, year)} — ${format(anniversaryDay, month, anniversaryYear)}`
}

function getVisionSummary(value: string | null | undefined) {
  const normalized = value?.trim().replace(/\s+/g, ' ')
  if (!normalized) return null
  return normalized.length > 180 ? `${normalized.slice(0, 177).trimEnd()}…` : normalized
}

const Card = memo(function Card({ title, description, tone = 'default', collapse = false }: { title: string; description: string; tone?: 'default' | 'critical' | 'success'; collapse?: boolean }) {
  if (collapse) return (
    <details className="rounded-2xl border border-blue-400/25 bg-[#0c2037] px-3 text-[var(--text-primary)]">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">{title}<span aria-hidden="true" className="text-blue-300">›</span></summary>
      <p className="pb-3 text-sm leading-6 text-[var(--text-secondary)] whitespace-pre-wrap break-words">{description}</p>
    </details>
  )
  return (
    <div className={['rounded-3xl border p-4', tone === 'critical' ? 'border-rose-500/20 bg-rose-500/10' : tone === 'success' ? 'border-emerald-500/20 bg-emerald-500/10' : visionTokens.defaultCard].join(' ')}>
      <p className="text-xs uppercase tracking-[0.22em] text-white/45">{title}</p>
      <p className="mt-2 text-sm leading-6 text-white/78">{description}</p>
    </div>
  )
})

export default function VisionPage({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth()
  const vm = useVisionPage()
  const [visionDetailsOpen, setVisionDetailsOpen] = useState(false)
  const [mainGoalEditorOpen, setMainGoalEditorOpen] = useState(false)
  const [pendingMainGoalId, setPendingMainGoalId] = useState<string | null>(null)
  const dailyControls = useRef<HTMLDetailsElement>(null)
  const savedVision = useGetVisionQuery(undefined, { skip: !embedded || vm.activeTab !== 'goals' || !user?.id || vm.locked || !vm.webMap })
  const navigate = useNavigate()
  const location = useLocation()
  const restoredLocationKey = useRef<string | null>(null)
  useEffect(() => {
    const saved = location.state?.webMapReturn
    if (!embedded || !saved || restoredLocationKey.current === location.key) return
    restoredLocationKey.current = location.key
    vm.setTab('months')
    if (Number.isInteger(saved.month) && saved.month >= 1 && saved.month <= 12 && Number.isInteger(saved.year)) {
      vm.months.selectMonth(saved.month, saved.year)
    }
  }, [embedded, location.key, location.state, vm])
  const completeVision = useAppFlowStore((s) => s.completeVision)
  const [state, dispatch] = useReducer(visionReducer, initialState)
  const [updateGoalProgress, updateGoalProgressState] = useUpdateGoalProgressMutation()
  const [setPrimaryGoal, setPrimaryGoalState] = useSetPrimaryGoalMutation()
  const [trackFrontendEvent] = useTrackFrontendEventMutation()
  const storedIdentity = typeof window !== 'undefined'
    ? window.localStorage.getItem(USER_IDENTITY_KEY)?.trim() ?? ''
    : ''
  const identityLocked = typeof window !== 'undefined'
    ? window.localStorage.getItem(USER_IDENTITY_LOCK_KEY) === 'true'
    : false

  const wheelScores = useMemo(() => vm.latestWheel?.scores ?? [], [vm.latestWheel])
  const weakestSphere = useMemo(() => [...wheelScores].sort((a, b) => a.score - b.score)[0]?.categoryId ?? null, [wheelScores])
  const systemScore = useMemo(() => {
    if (!wheelScores.length) return 0
    const values = wheelScores.map((item) => item.score)
    return 10 - (Math.max(...values) - Math.min(...values))
  }, [wheelScores])
  const goal = useMemo(() => mapSphereToGoal(state.activeSphere ?? weakestSphere, vm.goals.goals), [state.activeSphere, vm.goals.goals, weakestSphere])
  const monthPlan = useMemo(() => buildMonthPlan(goal, vm.months.months), [goal, vm.months.months])
  const todayAction = useMemo(() => pickTodayAction(monthPlan, goal), [goal, monthPlan])
  const impactChain = useMemo(() => IMPACT_MAP[state.activeSphere ?? weakestSphere ?? ''] ?? [], [state.activeSphere, weakestSphere])
  const impactDescription = impactChain.length ? `Це б'є по: ${impactChain.map(id => isWheelSphereId(id) ? WHEEL_CATEGORY_MAP.get(id)?.nameUk ?? id : id).join(', ')}` : 'Після вибору фокусу тут зʼявиться ланцюг наслідків.'
  const visionSummary = getVisionSummary(savedVision.data?.idealLife)
  const strategyPeriod = formatStrategyPeriod(vm.webMap?.createdAt)
  const shouldShowUpgradeCta = Boolean(vm.trialActive && !vm.subscriptionActive && (vm.trial?.daysLeft ?? 0) <= 1)
  const orderedGoals = useMemo(
    () => [...vm.goals.goals].sort((a, b) => a.order - b.order),
    [vm.goals.goals]
  )
  const currentStepIndex = useMemo(() => {
    const nextIndex = orderedGoals.findIndex((item) => item.progress < 100)
    return nextIndex >= 0 ? nextIndex : Math.max(orderedGoals.length - 1, 0)
  }, [orderedGoals])
  const completedGoals = useMemo(
    () => orderedGoals.filter((item) => item.progress >= 100).length,
    [orderedGoals]
  )
  const completionPercent = orderedGoals.length
    ? Math.round((completedGoals / orderedGoals.length) * 100)
    : 0
  const completionWidthClass = getProgressWidthClass(completionPercent)
  const currentIdentity = identityLocked && storedIdentity ? storedIdentity : vm.header.identity?.trim() ?? storedIdentity
  const { userBehavior } = vm.progress
  const system = vm.webMap?.system ?? null
  const handlePrimaryGoalConfirmation = async () => {
    if (!pendingMainGoalId || pendingMainGoalId === vm.header.mainGoal?.id || setPrimaryGoalState.isLoading) return
    try {
      await setPrimaryGoal({ goalId: pendingMainGoalId }).unwrap()
      setMainGoalEditorOpen(false)
      setPendingMainGoalId(null)
    } catch {
      // Mutation state renders the recoverable error.
    }
  }
  const handleCompleteGoal = async (goalItem: WebMapGoal) => {
    if (goalItem.progress >= 100 || updateGoalProgressState.isLoading) return

    try {
      await updateGoalProgress({
        id: goalItem.id,
        progress: 100,
        status: 'completed',
      }).unwrap()
      if (completedGoals === 0) {
        void trackFrontendEvent({
          userId: user?.id ?? null,
          type: 'founder_web_map_first_step_completed',
          source: 'web',
          state: 'vision',
        })
      }
    } catch {
      // keep page stable; mutation errors already handled elsewhere if needed
    }
  }

  useEffect(() => {
    dispatch({ type: 'DATA_UPDATE', data: { weakestSphere, goalId: goal?.id ?? null, plan: monthPlan, action: todayAction } })
  }, [goal?.id, monthPlan, todayAction, weakestSphere])

  useEffect(() => {
    if (!vm.webMap || vm.isDraft || vm.locked) return
    void trackFrontendEvent({
      userId: user?.id ?? null,
      type: 'founder_web_map_opened',
      source: 'web',
      state: 'vision',
    })
  }, [trackFrontendEvent, user?.id, vm.isDraft, vm.locked, vm.webMap])

  if (vm.locked) {
    return (
      <div className={visionTokens.section}>
        <p className={visionTokens.overline}>Доступ потрібен</p>
        <h1 className={visionTokens.titleLg}>WEB-Карта доступна після підключення доступу</h1>
        <p className={visionTokens.body}>
          Тут відкривається наступний крок після цілей: місячний фокус, щоденна дія і системний ритм.
        </p>
        <button
          type="button"
          onClick={() => navigate(ROUTES.SUBSCRIPTION)}
          className="hero-cta-primary mt-6 rounded-2xl px-5 py-3 text-sm font-medium"
        >
          Переглянути плани доступу
        </button>
      </div>
    )
  }
  if (vm.loading) return <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 text-white">Завантаження...</div>
  if (vm.webMapError) return <div role="alert" className="rounded-3xl border border-[var(--border)] p-6 text-[var(--text-primary)]">Не вдалося завантажити WEB-Карту. <button type="button" onClick={() => void vm.refetchWebMap()}>СПРОБУВАТИ ЩЕ РАЗ</button></div>
  const strategyHeader = embedded
    ? <header className="px-1 text-center"><h1 className="text-2xl font-semibold text-[var(--text-primary)]">WEB-КАРТА</h1><p className="mt-1 text-sm text-[var(--text-secondary)]">Твоя стратегія: від поточного стану до результату</p><p className="mt-1 text-sm text-[var(--text-secondary)]">{strategyPeriod ?? 'Період недоступний'}</p></header>
    : <><h2 className="text-3xl font-semibold text-white">WEB-КАРТА</h2><p className="mt-1 text-sm text-white/70">Твоя стратегія: від поточного стану до результату</p><p className="mt-1 text-sm text-white/70">{strategyPeriod ?? 'Період недоступний'}</p></>

  if (embedded && vm.webMap && vm.isDraft) return <div className="space-y-3">{strategyHeader}<div role="status" className="rounded-3xl border border-[var(--border)] p-6 text-[var(--text-primary)]">Збережена WEB-Карта ще не завершена. Її дані збережено.</div></div>
  if (!vm.webMap || vm.isDraft) {
    return (
      <>
        {vm.webMap && strategyHeader}
        <vm.Setup
          embedded={embedded}
          onComplete={() => {
            completeVision()
          }}
        />
      </>
    )
  }

  const tabs = <div className={embedded ? 'sticky top-10 z-10 grid grid-cols-4 gap-1 rounded-2xl border border-blue-400/25 bg-[#07192d] p-1' : 'flex flex-wrap gap-2'} aria-label="Розділи WEB-Карти">
    {TAB_LABELS.map((tab) => <button key={tab.id} type="button" onClick={() => vm.setTab(tab.id)} aria-pressed={vm.activeTab === tab.id} className={embedded ? `min-h-11 min-w-0 rounded-xl px-1 text-xs font-semibold ${vm.activeTab === tab.id ? 'bg-blue-600 text-white shadow-md shadow-blue-950/50' : 'text-slate-200'}` : [visionTokens.tabButtonBase, vm.activeTab === tab.id ? visionTokens.tabButtonActive : visionTokens.tabButtonIdle].join(' ')}>{tab.label}</button>)}
  </div>

  return (
    <div className={embedded ? 'min-w-0 space-y-3' : visionTokens.shell}>
      {embedded && strategyHeader}
      {embedded && tabs}
      {shouldShowUpgradeCta ? (
        <section className={visionTokens.trialBanner}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className={visionTokens.microLabel}>Trial добігає кінця</p>
              <p className={visionTokens.body}>Залишився {vm.trial?.daysLeft ?? 0} день. Щоб не втратити доступ до WEB-Карти та наступних кроків, продовжи доступ зараз.</p>
            </div>
            <button
              type="button"
              onClick={() => navigate(ROUTES.SUBSCRIPTION)}
              className={visionTokens.ctaSoft}
            >
              Переглянути плани доступу
            </button>
          </div>
        </section>
      ) : null}

      <section hidden={embedded && vm.activeTab !== 'goals'} style={embedded && vm.activeTab !== 'goals' ? { display: 'none' } : undefined} className={embedded ? 'rounded-2xl border border-blue-400/30 bg-gradient-to-br from-[#123c68] to-[#071b32] p-3 text-white' : visionTokens.section}>
        {embedded ? <details onToggle={event => setVisionDetailsOpen(event.currentTarget.open)} className="group text-[var(--text-primary)]">
          <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-1">
            <FileText aria-hidden="true" className="h-7 w-7 shrink-0 text-sky-300" />
            <span className="min-w-0 flex-1"><span className="block text-xs font-semibold tracking-widest text-[var(--text-subtle)]">МОЄ БАЧЕННЯ ЖИТТЯ</span><span className="mt-2 block break-words text-sm font-medium leading-5 line-clamp-3">{visionSummary ?? 'Твоє бачення'}</span></span>
            <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-sky-200 transition-transform group-open:rotate-90" />
          </summary>
          <div className="border-t border-blue-300/20 pt-3 text-sm text-[var(--text-secondary)]">
            {savedVision.isFetching && <p role="status">Завантаження…</p>}
            {savedVision.isError && <p role="alert">Не вдалося завантажити збережені відповіді.</p>}
            {savedVision.data && <dl className="space-y-3">{([['Бачення життя', savedVision.data.idealLife], ['Що більше не є нормою', savedVision.data.noLongerNormal], ['Точка Б', savedVision.data.pointB]] as const).filter(([, value]) => value?.trim()).map(([label, value]) => <div key={label}><dt className="font-semibold text-[var(--text-primary)]">{label}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd></div>)}</dl>}
            {visionDetailsOpen && !savedVision.isFetching && !savedVision.isError && !savedVision.isUninitialized && !savedVision.data && <p>Збережені відповіді недоступні.</p>}
            <div className="mt-3 border-t border-blue-300/20 pt-3">
              <div className="flex items-center justify-between text-sm text-white/70"><span>Прогрес карти</span><span>{completedGoals}/{orderedGoals.length || 0}</span></div>
              <div className={visionTokens.progressTrack}><div className={[visionTokens.progressFill, completionWidthClass].join(' ')} /></div>
            </div>
          </div>
        </details> : <details open>
          <summary className="hidden" />
          <p className={visionTokens.overline}>Твоя карта розвитку</p>
          <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <h1 className={visionTokens.titleLg}>Побудована на основі твого стану та цілей</h1>
              <p className={visionTokens.body}>
                Твоя система нестабільна через сферу «{goal?.title ?? weakestSphere ?? 'сфера'}». Почни звідси.
              </p>
            </div>

            <div className={visionTokens.pillLg}>
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-white/40" />
                <span>Редагування завершено</span>
              </div>
            </div>
          </div>
          <div className="mt-5">
          <div className="flex items-center justify-between text-sm text-white/70">
            <span>Прогрес карти</span>
            <span>{completedGoals}/{orderedGoals.length || 0} · Імпульс {userBehavior.momentumLevel}%</span>
          </div>
          <div className={visionTokens.progressTrack}>
            <div className={[visionTokens.progressFill, completionWidthClass].join(' ')} />
          </div>
          {userBehavior.riskLevel !== 'low' ? (
            <p className="mt-3 text-xs text-white/60">
              {userBehavior.riskLevel === 'high'
                ? 'Прогрес починає руйнуватись. Повернись до одного наступного кроку сьогодні.'
                : 'Ти близько до втрати ритму. Один крок зараз збереже темп.'}
            </p>
          ) : userBehavior.momentumLevel >= 70 ? (
            <p className="mt-3 text-xs text-emerald-300/80">
              Ти в потоці. Саме зараз найкраще рухатись далі.
            </p>
          ) : null}
          </div>
        </details>}
      </section>

      {!embedded && <section className={visionTokens.section}>
        <details open><summary className="hidden" />
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className={visionTokens.overlineSoft}>Шлях змін</p>
            <h2 className={visionTokens.titleMd}>Від слабкої точки до стабільної системи</h2>
          </div>
          <div className={visionTokens.pill}>
            {completionPercent}% виконано
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-4 xl:flex-row xl:items-stretch">
          {orderedGoals.map((goalItem, index) => {
            const isCurrent = index === currentStepIndex
            const isDone = goalItem.progress >= 100
            const isFuture = index > currentStepIndex && !isDone
            const tag = index === 0 ? 'today' : index === 1 ? 'week' : 'month'

            return (
              <div key={goalItem.id} className="flex min-w-0 flex-1 items-stretch gap-4">
                <article
                  className={[
                    'relative flex flex-1 flex-col rounded-2xl border p-4 transition-all duration-200',
                    isCurrent
                      ? visionTokens.currentCard
                      : isDone
                        ? visionTokens.doneCard
                        : visionTokens.defaultCard,
                    isFuture ? 'opacity-70' : '',
                  ].join(' ')}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-white/45">
                        {tag === 'today' ? 'Сьогодні' : tag === 'week' ? 'Цього тижня' : 'До місяця'}
                      </p>
                      <h3 className={visionTokens.titleSm}>
                        {displayWebMapText(goalItem.title, goalItem.sphere)}
                      </h3>
                    </div>
                    {isDone ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" />
                    ) : (
                      <div className="rounded-full border border-white/10 px-2 py-1 text-xs text-white/55">
                        {isCurrent ? 'Активна' : 'Далі'}
                      </div>
                    )}
                  </div>

                  {embedded ? <details className="mt-3 flex-1 text-sm leading-6 text-white/70"><summary className="cursor-pointer">Детальніше</summary><p className="mt-2 whitespace-pre-wrap break-words">{goalItem.description ? displayWebMapText(goalItem.description, goalItem.sphere) : 'Крок у карті розвитку, зібраний з колеса, цілей і місячного фокусу.'}</p></details> : <p className="mt-3 flex-1 text-sm leading-6 text-white/70">{goalItem.description || 'Крок у карті розвитку, зібраний з колеса, цілей і місячного фокусу.'}</p>}

                  {isDone ? (
                    <p className="mt-3 text-xs uppercase tracking-[0.18em] text-emerald-300/80">
                      Система стала стабільнішою
                    </p>
                  ) : isCurrent ? (
                    <p className={cn('mt-3 text-xs uppercase tracking-[0.18em]', visionTokens.microLabel)}>
                      Це активний крок прямо зараз
                    </p>
                  ) : null}

                  <button
                    type="button"
                    disabled={!isCurrent || isDone || updateGoalProgressState.isLoading}
                    onClick={() => handleCompleteGoal(goalItem)}
                    className={[
                      'mt-4 rounded-2xl px-4 py-3 text-sm font-medium transition-colors',
                      isCurrent && !isDone
                        ? 'hero-cta-primary'
                        : 'border border-white/10 bg-white/[0.04] text-white/55',
                    ].join(' ')}
                  >
                    {isDone
                      ? 'Виконано'
                      : currentIdentity && isCurrent
                        ? `Це робить тебе ${currentIdentity}`
                        : 'Виконати'}
                  </button>
                </article>

                {index < orderedGoals.length - 1 ? (
                  <div className="hidden xl:flex xl:w-10 xl:items-center xl:justify-center">
                    <div className="h-px w-full bg-white/10" />
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
        </details>
      </section>}

      <section hidden={embedded && vm.activeTab !== 'analysis'} style={embedded && vm.activeTab !== 'analysis' ? { display: 'none' } : undefined} className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <details open className={embedded ? 'rounded-2xl border border-blue-400/25 bg-[#0c2037] p-3 text-white' : visionTokens.section}>
          {embedded && <summary className="min-h-11 cursor-pointer font-semibold text-[var(--text-primary)]">КАРТА ЗВ’ЯЗКІВ · ВІДКРИТИ</summary>}
          <div className="space-y-4">
            {!embedded && <div>
              <p className={visionTokens.overlineSoft}>{embedded ? 'КАРТА ЗВ’ЯЗКІВ' : 'WEB graph'}</p>
              <h2 className={visionTokens.titleMd}>Центр системи та гілки переходу</h2>
            </div>}
            <VisionSystemGraph system={system} goals={orderedGoals} showAll={embedded} />
          </div>
        </details>
        <div className={embedded ? 'space-y-2' : 'space-y-4'}>
          {embedded && <details className="rounded-2xl border border-blue-400/25 bg-[#0c2037] px-3"><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold text-white">РЕСУРСИ {system?.orchestrator.resources?.length ? <span className="text-xs text-slate-300">{system.orchestrator.resources.length}</span> : null}</summary>{system?.orchestrator.resources?.length ? <ul className="space-y-2 pb-3 text-sm text-slate-300">{system.orchestrator.resources.map((item, index) => <li key={index} className="break-words">{item}</li>)}</ul> : <p className="pb-3 text-sm text-slate-300">Збережені ресурси недоступні.</p>}</details>}
          {!embedded && <Card title="Система" description={`${systemScore.toFixed(1)}/10 · найслабша зона ${weakestSphere ?? 'ще не визначена'}`} />}
          {!embedded && <Card title="Impact chain" description={impactChain.length ? impactChain.join(' → ') : 'Сфокусуйся на сфері, щоб побачити наслідки.'} tone="critical" />}
          <Card collapse={embedded} title="Фокус" description={goal ? displayWebMapText(goal.title, goal.sphere) : system?.orchestrator.recommendedFocus ?? 'Натисни на сектор колеса й обери 1 сферу фокусу.'} tone="success" />
          <Card collapse={embedded} title="Обмеження" description={system?.orchestrator.primaryConstraint ?? 'Після генерації тут зʼявиться головне вузьке місце системи.'} tone="critical" />
          {!embedded && <Card title="Daily cycle" description={system?.dailyCycle.prompt ?? 'Після генерації система підкаже, який вузол відстежувати в daily cycle.'} />}
          {embedded && <Card collapse title="ЛАНЦЮГИ ВПЛИВУ" description={impactDescription} />}
          {!embedded && <Card title="Seed example" description={`Health ${system?.seed.scoreFrom ?? 4}→${system?.seed.scoreTo ?? 7} · ${system?.seed.timeframeMonths ?? 3}м · ${system?.seed.solutions.join(', ') ?? ''}`} />}
        </div>
      </section>

      {!embedded && <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        {embedded && <button type="button" onClick={() => { if (dailyControls.current) { dailyControls.current.open = true; dailyControls.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } }} className="min-h-11 w-full rounded-2xl border border-blue-400/25 bg-[#0c2037] p-3 text-left text-white"><span className="block font-semibold">ЩОДЕННІ ДІЇ</span><span className="mt-1 block break-words text-sm text-slate-300">{todayAction ?? 'Дія ще не визначена.'}</span></button>}
        <div className={embedded ? 'rounded-2xl border border-blue-400/25 bg-[#0c2037] p-3 text-white' : cn('space-y-4', visionTokens.section)}>
          <details ref={dailyControls} open={!embedded}><summary className={embedded ? 'min-h-11 cursor-pointer font-semibold text-[var(--text-primary)]' : 'hidden'}>{embedded ? 'ШЛЯХ РОЗВИТКУ · ВІДКРИТИ' : ''}</summary>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className={visionTokens.overlineSoft}>{embedded ? 'ШЛЯХ РОЗВИТКУ' : 'Growth loop'}</p>
              <h2 className={visionTokens.titleMd}>{goal ? displayWebMapText(goal.title, goal.sphere) : 'Обери фокус'}</h2>
            </div>
            <button type="button" onClick={() => dispatch({ type: 'GOAL_SET', goalId: goal?.id ?? null })} className={visionTokens.chipActive}>
              Обрати фокус
            </button>
          </div>

          <Card collapse={embedded} title="Місячний план" description={monthPlan?.focus ?? 'План ще не визначений. Система візьме першу дію з активної цілі.'} />
          {embedded && <Card collapse title="ЩОДЕННІ ДІЇ" description={system?.dailyCycle.prompt ?? 'Після генерації система підкаже, який вузол відстежувати у щоденних діях.'} />}

          <div className={visionTokens.sectionSoft}>
            <p className="text-xs uppercase tracking-[0.22em] text-white/45">Ранок</p>
            <p className="mt-2 text-base font-medium text-white">{state.dayAction ?? 'Одна дія на день ще не визначена'}</p>
            <button type="button" onClick={() => dispatch({ type: 'DAY_ACTION_SET', action: todayAction })} className="hero-cta-primary mt-4 h-11 w-full rounded-2xl">
              Почати
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="День" description={state.dayResult ? 'Результат вже зафіксований. Система бачить твій патерн.' : 'Якщо дія зависає до вечора, система маркує це як ризик зриву.'} tone={state.dayResult ? 'default' : 'critical'} />
            <div className={visionTokens.sectionSoft}>
              <p className="text-xs uppercase tracking-[0.22em] text-white/45">Вечір</p>
              <p className="mt-2 text-sm text-white/72">Ти зробила дію?</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={() => dispatch({ type: 'DAY_RESULT_SET', result: 'done' })} className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-white">Зроблено</button>
                <button type="button" onClick={() => dispatch({ type: 'DAY_RESULT_SET', result: 'not_started' })} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-medium text-white">Не почала</button>
                <button type="button" onClick={() => dispatch({ type: 'DAY_RESULT_SET', result: 'postponed' })} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-medium text-white">Відклала</button>
                <button type="button" onClick={() => dispatch({ type: 'DAY_RESULT_SET', result: 'dropped' })} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-medium text-white">Кинула</button>
              </div>
            </div>
          </div>

          {state.skipHistory.length >= 3 ? (
            <Card title="Патерн" description="Ти відкладаєш системно. Це зупиняє систему раніше, ніж вона доходить до результату." tone="critical" />
          ) : null}
          </details>
        </div>

        <div className="space-y-4">
          {!embedded && <Card title="Сьогодні" description={todayAction ?? 'Одна дія зʼявиться після вибору фокусу.'} tone="success" />}
          {!embedded && <Card title="Ланцюг впливу" description={impactDescription} />}
        </div>
      </section>}

      <section hidden={embedded && vm.activeTab !== 'goals'} style={embedded && vm.activeTab !== 'goals' ? { display: 'none' } : undefined} className={embedded ? 'rounded-2xl border border-amber-400/60 bg-amber-400/5 p-3 text-[var(--text-primary)]' : visionTokens.section}>
        {!embedded && <p className={visionTokens.overline}>WEB-Карта</p>}
        {embedded ? <div className="min-w-0"><div className="flex items-center gap-3"><Crown aria-hidden="true" className="h-7 w-7 shrink-0 text-amber-300" /><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-amber-200">ГОЛОВНА ЦІЛЬ РОКУ</p><p className="mt-1 break-words text-sm font-semibold">{vm.header.mainGoal ? displayWebMapText(vm.header.mainGoal.title, vm.header.mainGoal.sphere) : 'Ще не визначена'}</p></div><button type="button" onClick={() => { setMainGoalEditorOpen((open) => !open); setPendingMainGoalId(vm.header.mainGoal?.id ?? null) }} aria-label="ЗМІНИТИ ГОЛОВНУ ЦІЛЬ" aria-expanded={mainGoalEditorOpen} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-amber-200"><ChevronRight aria-hidden="true" className={`h-6 w-6 transition-transform ${mainGoalEditorOpen ? 'rotate-90' : ''}`} /></button></div>{mainGoalEditorOpen && <div className="mt-3 border-t border-amber-300/20 pt-3"><p className="text-sm text-slate-200">Обери ціль і підтвердь зміну. Поточний прогрес та історія збережуться.</p><div className="mt-2 space-y-2">{vm.goals.goals.map((item) => <label key={item.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-amber-300/20 px-3 text-sm"><input type="radio" name="main-goal" checked={pendingMainGoalId === item.id} onChange={() => setPendingMainGoalId(item.id)} /> <span className="min-w-0 break-words">{displayWebMapText(item.title, item.sphere)}</span></label>)}</div><button type="button" disabled={!pendingMainGoalId || pendingMainGoalId === vm.header.mainGoal?.id || setPrimaryGoalState.isLoading} onClick={() => void handlePrimaryGoalConfirmation()} className="hero-cta-primary mt-3 min-h-11 w-full rounded-xl text-sm">{setPrimaryGoalState.isLoading ? 'ЗБЕРЕЖЕННЯ…' : 'ПІДТВЕРДИТИ ГОЛОВНУ ЦІЛЬ'}</button>{setPrimaryGoalState.isError && <p role="alert" className="mt-2 text-sm text-rose-200">Не вдалося зберегти головну ціль. Спробуй ще раз.</p>}</div>}</div> : <>
        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            {!embedded && strategyHeader}
            {!embedded && <p className="mt-2 max-w-3xl text-sm text-white/70">{vm.header.identity ?? 'Сформуй систему цілей, місячних фокусів і точок контролю.'}</p>}
            <p className={embedded ? 'mt-2 text-xs text-[var(--text-secondary)]' : 'mt-2 text-xs uppercase tracking-[0.22em] text-white/40'}>
              Редагування після першого збереження закрите
            </p>
            {!embedded && currentIdentity ? (
              <p className="mt-3 text-sm text-white/64">
                Система веде тебе як {currentIdentity}.
              </p>
            ) : null}
          </div>
          <div className={visionTokens.pillLg}>
            <div>ГОЛОВНА ЦІЛЬ РОКУ</div>
            <div className="mt-1 font-medium text-white">{vm.header.mainGoal ? displayWebMapText(vm.header.mainGoal.title, vm.header.mainGoal.sphere) : 'Ще не визначена'}</div>
          </div>
        </div>
        </>}
      </section>

      <section hidden={embedded && vm.activeTab !== 'coach'} style={embedded && vm.activeTab !== 'coach' ? { display: 'none' } : undefined} className={embedded ? 'rounded-2xl border border-blue-400/25 bg-[#0c2037] p-4 text-white' : visionTokens.section}>
        <p className={embedded ? 'text-xs font-semibold text-blue-300' : visionTokens.overline}>{embedded ? 'ПОРАДИ AI-МЕНТОРА' : 'AI Рекомендації'}</p>

        <div className={embedded ? 'mt-3 grid gap-2' : 'mt-5 grid gap-4 md:grid-cols-3'}>
          {[
            'Оптимальний порядок дій',
            embedded ? 'Ризики бездіяльності' : 'Ризики якщо ігнорувати',
            embedded ? 'Прогноз на 14 днів' : 'Прогноз через 14 днів',
          ].map((item) => (
            <div key={item} className={embedded ? 'rounded-xl border border-blue-400/20 bg-white/5 px-3 py-2' : visionTokens.aiCard}>

              <div className="relative">
                <div className={embedded ? 'flex min-h-8 items-center gap-2 text-white/90' : 'flex items-center gap-2 text-white/60'}>
                  <Sparkles className="h-4 w-4" />
                  <span className="text-sm">{item}</span>
                </div>

              </div>
            </div>
          ))}
        </div>
      </section>


      {!embedded && tabs}

      {vm.activeTab === 'goals' && <GoalsTab {...vm.goals} compact={embedded} />}
      {vm.activeTab === 'months' && <MonthsTab {...vm.months} goals={vm.goals.goals} compact={embedded} onOpenDailyCycle={embedded ? () => isTelegramMiniApp() ? navigate('/miniapp/daily-cycle', { state: { webMapReturn: { month: vm.months.selectedMonth?.month, year: vm.months.selectedMonth?.year } } }) : navigate(`${ROUTES.CYCLE}?section=cycle`) : undefined} />}
      {vm.activeTab === 'analysis' && <Card collapse={embedded} title={embedded ? 'ЩОМІСЯЧНИЙ АНАЛІЗ' : 'Аналіз місяця'} description={vm.analysis.currentMonth?.aiAnalysis ?? 'Аналіз зʼявиться після запуску місячного огляду.'} />}
      {vm.activeTab === 'coach' && (embedded ? <details className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4 text-[var(--text-primary)]"><summary className="min-h-11 cursor-pointer font-semibold">ЗАПИТАТИ КОУЧА</summary><CoachTab {...vm.coach} /></details> : <CoachTab {...vm.coach} />)}
    </div>
  )
}
