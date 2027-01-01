import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Target } from 'lucide-react'

import { BaseModal } from '@/features/modals/BaseModal'
import { useConfirmMonthPlanMutation, type MonthPlan, type WebMapGoal } from '@/features/web-map/services/web-map.api'
import { buildMonthPlanDraft } from '@/features/vision/utils/monthPlanDraft'
import { displayWebMapText } from '@/features/vision/utils/webMap.utils'

const MONTH_FORMATTER = new Intl.DateTimeFormat('uk-UA', { month: 'long', year: 'numeric' })
const EMPTY_GOALS: WebMapGoal[] = []
type ModalMode = 'edit' | 'view' | null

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
  goals?: WebMapGoal[]
  historicalGoals?: Array<Pick<WebMapGoal, 'id' | 'title' | 'sphere'>>
}

export function MonthsTab({ months, selectedMonth, selectMonth, compact = false, goals = EMPTY_GOALS, historicalGoals = [] }: MonthsTabProps) {
  const [modalMode, setModalMode] = useState<ModalMode>(null)
  const [focus, setFocus] = useState('')
  const [actions, setActions] = useState(['', '', ''])
  const [goalId, setGoalId] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [draftReady, setDraftReady] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const modalRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const [confirmMonthPlan, confirmState] = useConfirmMonthPlanMutation()
  const fallbackDate = new Date()
  const month = selectedMonth?.month ?? fallbackDate.getMonth() + 1
  const year = selectedMonth?.year ?? fallbackDate.getFullYear()
  const plan = months.find((item) => item.month === month && item.year === year) ?? null
  const planSphere = [...goals, ...historicalGoals].find(goal => goal.id === plan?.goalIds[0])?.sphere ?? ''
  const displayPlan = (value: string) => displayWebMapText(value, planSphere)
  const selectAdjacentMonth = (direction: -1 | 1) => {
    const next = adjacentMonth(month, year, direction)
    selectMonth?.(next.month, next.year)
  }

  useEffect(() => {
    setModalMode(null)
    setValidationError(null)
    setDraftReady(false)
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
    setDraftReady(false)
    setSaveSuccess(false)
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
      setValidationError('Обери річну ціль, впиши фокус і додай 2 або 3 дії.')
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

  const fillFromGoal = () => {
    const goal = goals.find(item => item.id === goalId)
    if (!goal) {
      setDraftReady(false)
      setValidationError('Обери річну ціль, і план складеться з її кроків.')
      return
    }
    const draft = buildMonthPlanDraft(goal, months, { month, year })
    setFocus(draft.focus)
    setActions([...draft.actions, '', '', ''].slice(0, 3))
    setValidationError(null)
    setDraftReady(true)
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
            <p className="mt-1 break-words text-sm text-slate-300">{plan?.focus?.trim() ? displayPlan(plan.focus) : 'Місячний фокус ще не сформований.'}</p>
          </div>
        </div>
      </article>

      <button type="button" aria-label={plan ? 'Відкрити план місяця' : 'Сформувати план'} disabled={confirmState.isLoading} onClick={event => openModal(!plan || plan.status === 'planned' ? 'edit' : 'view', event.currentTarget)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-3 text-left disabled:opacity-55">
        <span className="min-w-0"><span className="flex items-center gap-2 text-sm font-semibold"><CalendarDays aria-hidden="true" className="h-5 w-5 text-[rgb(var(--accent-soft-rgb))]" /> МІСЯЧНИЙ ПЛАН</span><span className="mt-1 block text-xs text-[var(--text-secondary)]">{plan ? 'Ключові дії та пріоритети' : 'План на цей місяць ще не сформований'}</span></span>
        <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-[rgb(var(--accent-soft-rgb))]" />
      </button>
      {plan?.aiAnalysis?.trim() ? <section className="rounded-2xl bg-[var(--bg-secondary)] p-3"><h2 className="text-sm font-semibold">АНАЛІЗ МІСЯЦЯ</h2><p className="mt-2 text-sm leading-5 text-[var(--text-secondary)]">{displayPlan(plan.aiAnalysis)}</p></section> : null}

      <BaseModal isOpen={modalMode !== null} onClose={closeModal} fitVisualViewport containerClassName="z-[100] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]" panelClassName="max-h-[80vh] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-blue-400/25 bg-[#07192d] p-4 shadow-xl">
        <section ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="month-plan-title" onKeyDown={trapFocus} className="min-w-0 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><h2 id="month-plan-title" className="text-lg font-semibold">ПЛАН МІСЯЦЯ</h2><p className="mt-1 text-sm capitalize text-slate-300">{monthLabel(month, year)}</p></div>
            <button ref={closeButtonRef} type="button" aria-label="Закрити план місяця" onClick={closeModal} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-2xl leading-none text-white/80">×</button>
          </div>
          {saveSuccess && <p role="status" className="mt-3 text-sm text-emerald-200">План збережено.</p>}
          {modalMode === 'view' ? <div className="mt-4 space-y-3 text-sm text-slate-200">
            <p><span className="text-slate-400">Річна ціль:</span> {plan ? displayWebMapText([...goals, ...historicalGoals].find((goal) => goal.id === plan.goalIds[0])?.title ?? 'Не вказано', [...goals, ...historicalGoals].find((goal) => goal.id === plan.goalIds[0])?.sphere ?? '') : 'Дані оновлюються…'}</p>
            <p><span className="text-slate-400">Фокус:</span> {plan?.focus ? displayPlan(plan.focus) : 'Дані оновлюються…'}</p>
            {plan?.actions.length ? <ol className="space-y-2"><li className="text-slate-400">Дії:</li>{plan.actions.slice(0, 3).map((action, index) => <li key={`${index}-${action}`}>{index + 1}. {displayPlan(action)}</li>)}</ol> : null}
            {plan?.status === 'active' && <button type="button" onClick={() => { setSaveSuccess(false); setModalMode('edit') }} className="mt-2 min-h-11 w-full rounded-xl border border-blue-400/25 text-sm font-semibold text-sky-100">ЗМІНИТИ ПЛАН</button>}
          </div> : <div className="mt-4">
            <div>
              <p className="text-sm text-slate-300">Заповни план самостійно або почни з кроків своєї цілі й відредагуй їх під себе.</p>
              <label className="mt-3 block text-xs text-slate-300">Річна ціль<select value={goalId} onChange={(event) => { setGoalId(event.target.value); setDraftReady(false) }} className="mt-1 min-h-11 w-full rounded-xl border border-blue-400/25 bg-[#0c2037] px-3 text-sm text-white"><option value="">Оберіть ціль</option>{goals.map((goal) => <option key={goal.id} value={goal.id}>{displayWebMapText(goal.title, goal.sphere)}</option>)}</select></label>
              <button type="button" onClick={fillFromGoal} className="mt-3 min-h-11 w-full rounded-xl border border-sky-300/50 bg-sky-500/15 px-3 text-sm font-semibold text-sky-100">СКЛАСТИ З КРОКІВ ЦІЛІ</button>
              {draftReady && <p role="status" className="mt-2 text-sm text-emerald-200">Чернетка готова. Перевір дії та збережи план.</p>}
              <label className="mt-3 block text-xs text-slate-300">Фокус<input value={focus} onChange={(event) => setFocus(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-blue-400/25 bg-[#0c2037] px-3 text-sm text-white" /></label>
              {actions.map((action, index) => <label key={index} className="mt-3 block text-xs text-slate-300">Дія {index + 1}<input value={action} onChange={(event) => setActions((current) => current.map((item, actionIndex) => actionIndex === index ? event.target.value : item))} className="mt-1 min-h-11 w-full rounded-xl border border-blue-400/25 bg-[#0c2037] px-3 text-sm text-white" /></label>)}
              {validationError && <p role="alert" className="mt-3 text-sm text-rose-200">{validationError}</p>}
              {confirmState.isError && <p role="alert" className="mt-3 text-sm text-rose-200">Не вдалося зберегти план. Спробуй ще раз.</p>}
              <button type="button" disabled={confirmState.isLoading} onClick={() => void savePlan()} className="hero-cta-primary mt-4 min-h-11 w-full rounded-xl text-sm">{confirmState.isLoading ? 'ЗБЕРЕЖЕННЯ…' : 'ЗБЕРЕГТИ ПЛАН'}</button>
            </div>
          </div>}
        </section>
      </BaseModal>

    </section>
  )
}
