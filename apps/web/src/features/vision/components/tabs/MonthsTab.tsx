import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Route, Target } from 'lucide-react'

import { BaseModal } from '@/features/modals/BaseModal'
import { useConfirmMonthPlanMutation, useGenerateMonthPlanAiDraftMutation, type MonthPlan, type WebMapGoal } from '@/features/web-map/services/web-map.api'
import { displayWebMapText } from '@/features/vision/utils/webMap.utils'

const MONTH_FORMATTER = new Intl.DateTimeFormat('uk-UA', { month: 'long', year: 'numeric' })
const EMPTY_GOALS: WebMapGoal[] = []
type ModalMode = 'edit' | 'view' | null
type PlanningMode = 'manual' | 'ai'

function monthLabel(month: number, year: number) {
  return MONTH_FORMATTER.format(new Date(year, month - 1, 1))
}

function adjacentMonth(month: number, year: number, direction: -1 | 1) {
  const date = new Date(year, month - 1 + direction, 1)
  return { month: date.getMonth() + 1, year: date.getFullYear() }
}

type MonthsTabProps = {
  months: MonthPlan[]
  selectedMonth?: Pick<MonthPlan, 'month' | 'year'> | null
  selectMonth?: (month: number, year: number) => void
  compact?: boolean
  onOpenDailyCycle?: () => void
  goals?: WebMapGoal[]
  historicalGoals?: Array<Pick<WebMapGoal, 'id' | 'title' | 'sphere'>>
}

export function MonthsTab({ months, selectedMonth, selectMonth, compact = false, onOpenDailyCycle, goals = EMPTY_GOALS, historicalGoals = [] }: MonthsTabProps) {
  const [modalMode, setModalMode] = useState<ModalMode>(null)
  const [focus, setFocus] = useState('')
  const [actions, setActions] = useState(['', '', ''])
  const [goalId, setGoalId] = useState('')
  const [planningMode, setPlanningMode] = useState<PlanningMode>('manual')
  const [aiConsent, setAiConsent] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [aiDraftError, setAiDraftError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const modalRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const [confirmMonthPlan, confirmState] = useConfirmMonthPlanMutation()
  const [generateMonthPlanAiDraft, aiDraftState] = useGenerateMonthPlanAiDraftMutation()
  const fallbackDate = new Date()
  const month = selectedMonth?.month ?? fallbackDate.getMonth() + 1
  const year = selectedMonth?.year ?? fallbackDate.getFullYear()
  const plan = months.find((item) => item.month === month && item.year === year) ?? null
  const isResult = plan?.status === 'done' || plan?.status === 'skipped'
  const selectAdjacentMonth = (direction: -1 | 1) => {
    const next = adjacentMonth(month, year, direction)
    selectMonth?.(next.month, next.year)
  }

  useEffect(() => {
    setModalMode(null)
    setPlanningMode('manual')
    setAiConsent(false)
    setValidationError(null)
    setAiDraftError(null)
    setSaveSuccess(false)
  }, [month, year])

  useEffect(() => {
    if (modalMode) return
    setFocus(plan?.focus ?? '')
    setActions([...(plan?.actions ?? []), '', '', ''].slice(0, 3))
    setGoalId(plan?.goalIds.length ? (goals.some(goal => goal.id === plan.goalIds[0]) ? plan.goalIds[0] : '') : goals[0]?.id ?? '')
  }, [modalMode, month, year, plan?.id, plan?.focus, plan?.goalIds, plan?.actions, goals])

  useEffect(() => {
    if (!modalMode) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setModalMode(null)
        triggerRef.current?.focus()
      }
    }
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus())
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [modalMode])

  const closeModal = () => {
    setModalMode(null)
    triggerRef.current?.focus()
  }

  const openModal = (mode: Exclude<ModalMode, null>, trigger: HTMLButtonElement) => {
    triggerRef.current = trigger
    setValidationError(null)
    setAiDraftError(null)
    setSaveSuccess(false)
    setPlanningMode('manual')
    setAiConsent(false)
    setModalMode(mode)
  }

  const trapFocus = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab') return
    const focusable = modalRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])')
    if (!focusable?.length) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const savePlan = async () => {
    const savedActions = actions.map((action) => action.trim()).filter(Boolean)
    if (!goalId || focus.trim().length < 3 || savedActions.length < 2 || savedActions.length > 3) {
      setValidationError('Оберіть річну ціль, вкажіть фокус і додайте від 2 до 3 дій.')
      return
    }
    setValidationError(null)
    try {
      await confirmMonthPlan({ year, month, goalId, focus: focus.trim(), actions: savedActions }).unwrap()
      setSaveSuccess(true)
      setModalMode('view')
    } catch {
      // The mutation state exposes the recoverable error without discarding user input.
    }
  }

  const generateAiDraft = async () => {
    if (!aiConsent) return
    if (!goalId) {
      setAiDraftError('Оберіть річну ціль перед формуванням AI-чернетки.')
      return
    }
    setAiDraftError(null)
    setAiConsent(false)
    try {
      const draft = await generateMonthPlanAiDraft({ year, month, goalId, consent: aiConsent }).unwrap()
      setGoalId(draft.goalId)
      setFocus(draft.focus)
      setActions([...draft.actions, '', '', ''].slice(0, 3))
      setPlanningMode('manual')
    } catch (error) {
      const code = typeof error === 'object' && error && 'data' in error
        ? (error as { data?: { error?: unknown } }).data?.error
        : undefined
      setAiDraftError(typeof code === 'string' && code ? code : 'Не вдалося сформувати AI-чернетку. Спробуйте ще раз.')
    }
  }

  if (!compact) {
    return (
      <div className="grid grid-cols-3 gap-4">
        {months.map((item) => (
          <div key={item.id}>
            {item.month}/{item.year}
            <div>{item.focus}</div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <section className="space-y-3 text-white" aria-label="План місяця">
      <div className="flex min-h-11 items-center justify-between rounded-2xl border border-blue-400/25 bg-[#0c2037] px-2">
        <button type="button" aria-label="Попередній місяць" onClick={() => selectAdjacentMonth(-1)} className="flex h-11 w-11 items-center justify-center rounded-xl text-sky-200">
          <ChevronLeft aria-hidden="true" className="h-6 w-6" />
        </button>
        <p className="text-sm font-semibold capitalize">{monthLabel(month, year)}</p>
        <button type="button" aria-label="Наступний місяць" onClick={() => selectAdjacentMonth(1)} className="flex h-11 w-11 items-center justify-center rounded-xl text-sky-200">
          <ChevronRight aria-hidden="true" className="h-6 w-6" />
        </button>
      </div>

      <article className="rounded-2xl border border-blue-400/25 bg-[#0c2037] p-3">
        <div className="flex items-start gap-3">
          <Target aria-hidden="true" className="mt-0.5 h-7 w-7 shrink-0 text-sky-300" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold">МІСЯЧНИЙ ФОКУС</h2>
            <p className="mt-1 break-words text-sm text-slate-300">{plan?.focus?.trim() || 'Місячний фокус ще не сформований.'}</p>
          </div>
        </div>
      </article>

      <details className="rounded-2xl border border-blue-400/25 bg-[#0c2037] px-3">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold">
          <span className="min-w-0"><span className="flex items-center gap-2"><CalendarDays aria-hidden="true" className="h-5 w-5 text-sky-300" /> МІСЯЧНИЙ ПЛАН</span><span className="mt-1 block text-xs font-normal text-slate-300">Ключові дії та пріоритети</span></span>
          <ChevronRight aria-hidden="true" className="h-5 w-5 text-sky-200" />
        </summary>
        {plan?.actions.length ? <ol className="space-y-2 pb-3 text-sm leading-5 text-slate-300">{plan.actions.slice(0, 3).map((action, index) => <li key={`${index}-${action}`} className="break-words">{index + 1}. {action}</li>)}</ol> : <p className="pb-3 text-sm leading-5 text-slate-300">Дії для цього місяця ще не сформовані.</p>}
      </details>

      <button type="button" onClick={onOpenDailyCycle} disabled={!onOpenDailyCycle} className="flex min-h-11 w-full items-center gap-3 rounded-2xl border border-blue-400/25 bg-[#0c2037] p-3 text-left disabled:opacity-60">
        <CalendarDays aria-hidden="true" className="h-7 w-7 shrink-0 text-sky-300" />
        <span className="min-w-0 flex-1"><span className="block text-base font-semibold">ЩОДЕННІ ДІЇ</span><span className="mt-1 block text-sm text-slate-300">Ранок · День · Вечір</span></span>
        <ChevronRight aria-hidden="true" className="h-5 w-5 text-sky-200" />
      </button>

      <details className="rounded-2xl border border-blue-400/25 bg-[#0c2037] px-3">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold">
          <span className="min-w-0"><span className="flex items-center gap-2"><Route aria-hidden="true" className="h-5 w-5 text-sky-300" /> ШЛЯХ РОЗВИТКУ</span><span className="mt-1 block text-xs font-normal text-slate-300">Системні зміни цього місяця</span></span>
          <ChevronRight aria-hidden="true" className="h-5 w-5 text-sky-200" />
        </summary>
        <p className="pb-3 text-sm leading-5 text-slate-300">{plan?.aiAnalysis?.trim() || 'Системні зміни цього місяця ще не збережені.'}</p>
      </details>

      <button
        type="button"
        disabled={confirmState.isLoading}
        onClick={(event) => openModal(!plan || plan.status === 'planned' ? 'edit' : 'view', event.currentTarget)}
        className="hero-cta-primary min-h-11 w-full rounded-2xl text-sm disabled:cursor-not-allowed disabled:opacity-55"
      >
        {!plan ? 'СФОРМУВАТИ ПЛАН' : plan.status === 'planned' ? 'ПЕРЕГЛЯНУТИ ПЛАН' : isResult ? 'ПЕРЕГЛЯНУТИ РЕЗУЛЬТАТ' : 'ВІДКРИТИ ПЛАН МІСЯЦЯ'}
      </button>

      <BaseModal isOpen={modalMode !== null} onClose={closeModal} fitVisualViewport containerClassName="z-[100] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(5.5rem,env(safe-area-inset-bottom))]" panelClassName="max-h-[80vh] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-blue-400/25 bg-[#07192d] p-4 shadow-xl">
        <section ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="month-plan-title" onKeyDown={trapFocus} className="min-w-0 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><h2 id="month-plan-title" className="text-lg font-semibold">ПЛАН МІСЯЦЯ</h2><p className="mt-1 text-sm capitalize text-slate-300">{monthLabel(month, year)}</p></div>
            <button ref={closeButtonRef} type="button" aria-label="Закрити план місяця" onClick={closeModal} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-2xl leading-none text-white/80">×</button>
          </div>
          {saveSuccess && <p role="status" className="mt-3 text-sm text-emerald-200">План збережено.</p>}
          {modalMode === 'view' ? <div className="mt-4 space-y-3 text-sm text-slate-200">
            <p><span className="text-slate-400">Річна ціль:</span> {plan ? displayWebMapText([...goals, ...historicalGoals].find((goal) => goal.id === plan.goalIds[0])?.title ?? 'Не вказано', [...goals, ...historicalGoals].find((goal) => goal.id === plan.goalIds[0])?.sphere ?? '') : 'Дані оновлюються…'}</p>
            <p><span className="text-slate-400">Фокус:</span> {plan?.focus ?? 'Дані оновлюються…'}</p>
            {plan?.actions.length ? <ol className="space-y-2"><li className="text-slate-400">Дії:</li>{plan.actions.slice(0, 3).map((action, index) => <li key={`${index}-${action}`}>{index + 1}. {action}</li>)}</ol> : null}
            {plan?.status === 'active' && <button type="button" onClick={() => { setSaveSuccess(false); setModalMode('edit') }} className="mt-2 min-h-11 w-full rounded-xl border border-blue-400/25 text-sm font-semibold text-sky-100">ЗМІНИТИ ПЛАН</button>}
          </div> : <div className="mt-4">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Спосіб формування плану">
              <button type="button" aria-pressed={planningMode === 'manual'} onClick={() => setPlanningMode('manual')} className={planningMode === 'manual' ? 'min-h-11 rounded-xl border border-sky-300/50 bg-sky-500/15 px-2 text-xs font-semibold text-sky-100' : 'min-h-11 rounded-xl border border-white/10 bg-white/[0.03] px-2 text-xs font-semibold text-slate-300'}>СТВОРИТИ ВРУЧНУ</button>
              <button type="button" aria-pressed={planningMode === 'ai'} onClick={() => setPlanningMode('ai')} className={planningMode === 'ai' ? 'min-h-11 rounded-xl border border-sky-300/50 bg-sky-500/15 px-2 text-xs font-semibold text-sky-100' : 'min-h-11 rounded-xl border border-white/10 bg-white/[0.03] px-2 text-xs font-semibold text-slate-300'}>СФОРМУВАТИ З AI</button>
            </div>
            {planningMode === 'ai' ? <div className="mt-4 space-y-3 text-sm text-slate-300">
              <p>Для AI-планування до OpenAI призначені лише: вибрані місяць і рік, текст річної цілі, її стратегічні дії та збережений прогрес, а також фокус, дії й результати попереднього місяця, якщо вони стосуються цієї цілі.</p>
              <p>Внутрішній ID користувача, Telegram ID, контакти, платіжні дані та повні відповіді бачення окремо не передаються. Текст цілі та дій може містити особисті дані, які ви самі внесли.</p>
              <label className="flex items-start gap-2"><input type="checkbox" checked={aiConsent} onChange={(event) => setAiConsent(event.target.checked)} className="mt-1" /> <span>Я погоджуюсь на передачу описаного контексту до OpenAI для створення цієї чернетки.</span></label>
              <button type="button" disabled={!aiConsent || !goalId || aiDraftState.isLoading} onClick={() => void generateAiDraft()} className="hero-cta-primary min-h-11 w-full rounded-xl text-sm disabled:cursor-not-allowed disabled:opacity-55">{aiDraftState.isLoading ? 'ФОРМУВАННЯ…' : 'ЗГЕНЕРУВАТИ ЧЕРНЕТКУ'}</button>
              {aiDraftError && <p role="alert" className="text-sm text-rose-200">{aiDraftError}</p>}
            </div> : <div>
              <p className="mt-3 text-sm text-slate-300">Сформуйте план вручну.</p>
              <label className="mt-3 block text-xs text-slate-300">Річна ціль<select value={goalId} onChange={(event) => setGoalId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-blue-400/25 bg-[#0c2037] px-3 text-sm text-white"><option value="">Оберіть ціль</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{displayWebMapText(goal.title, goal.sphere)}</option>)}</select></label>
              <label className="mt-3 block text-xs text-slate-300">Фокус<input value={focus} onChange={(event) => setFocus(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-blue-400/25 bg-[#0c2037] px-3 text-sm text-white" /></label>
              {actions.map((action, index) => <label key={index} className="mt-3 block text-xs text-slate-300">Дія {index + 1}<input value={action} onChange={(event) => setActions((current) => current.map((item, actionIndex) => actionIndex === index ? event.target.value : item))} className="mt-1 min-h-11 w-full rounded-xl border border-blue-400/25 bg-[#0c2037] px-3 text-sm text-white" /></label>)}
              {validationError && <p role="alert" className="mt-3 text-sm text-rose-200">{validationError}</p>}
              {confirmState.isError && <p role="alert" className="mt-3 text-sm text-rose-200">Не вдалося зберегти план. Спробуй ще раз.</p>}
              <button type="button" disabled={confirmState.isLoading} onClick={() => void savePlan()} className="hero-cta-primary mt-4 min-h-11 w-full rounded-xl text-sm">{confirmState.isLoading ? 'ЗБЕРЕЖЕННЯ…' : 'ЗБЕРЕГТИ ПЛАН'}</button>
            </div>}
          </div>}
        </section>
      </BaseModal>

    </section>
  )
}
