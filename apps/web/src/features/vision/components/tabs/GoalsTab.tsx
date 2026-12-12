import { useEffect, useRef, useState } from 'react'
import { Info, X } from 'lucide-react'

import { BaseModal } from '@/features/modals/BaseModal'
import { useCreateWebMapGoalMutation, type WebMapGoal } from '@/features/web-map/services/web-map.api'

import { GoalCard } from '../GoalCard'

export function GoalsTab({ goals, compact = false }: { goals: WebMapGoal[]; compact?: boolean }) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [progressInfoOpen, setProgressInfoOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [actions, setActions] = useState(['', '', ''])
  const requestId = useRef<string | null>(null)
  const progressInfoCloseRef = useRef<HTMLButtonElement | null>(null)
  const [createGoal, createGoalState] = useCreateWebMapGoalMutation()
  const canCreate = goals.length < 5
  const completedGoals = goals.filter(goal => goal.progress >= 100).length
  const normalizedActions = actions.map(action => action.trim()).filter(Boolean)
  const isDraftValid = title.trim().length >= 8 && normalizedActions.length >= 3 && normalizedActions.length <= 5

  const resetDraft = () => {
    setTitle('')
    setActions(['', '', ''])
    requestId.current = null
  }

  const handleCreate = async () => {
    if (!isDraftValid || createGoalState.isLoading) return
    requestId.current ??= globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
    try {
      await createGoal({ requestId: requestId.current, title: title.trim(), actions: normalizedActions }).unwrap()
      resetDraft()
      setCreating(false)
    } catch {
      // Preserve the draft and request identity so the user can safely retry.
    }
  }

  useEffect(() => {
    if (!progressInfoOpen) return

    progressInfoCloseRef.current?.focus()
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProgressInfoOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [progressInfoOpen])

  return (
    <div className={compact ? 'space-y-2' : 'space-y-4'}>
      {compact && <div className="flex min-h-11 items-center justify-between gap-2"><h2 className="text-base font-semibold text-[var(--text-primary)]">МОЇ ЦІЛІ РОКУ <span className="text-[var(--text-subtle)]">{completedGoals}/{goals.length}</span></h2><button type="button" aria-label="ЯК РАХУЄТЬСЯ ПРОГРЕС" aria-expanded={progressInfoOpen} onClick={() => setProgressInfoOpen(true)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sky-300 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"><Info aria-hidden="true" className="h-5 w-5" /></button></div>}
      {(compact && !showAll ? goals.slice(0, 5) : goals).map((goal, index) => (
        <GoalCard
          key={goal.id}
          goal={goal}
          compact={compact}
          position={compact ? index + 1 : undefined}
          expanded={expanded === goal.id}
          onToggle={() => setExpanded(prev => prev === goal.id ? null : goal.id)}
        />
      ))}
      {compact && goals.length > 5 && <button type="button" className="min-h-11 w-full text-[var(--text-subtle)]" onClick={() => setShowAll(value => !value)}>{showAll ? 'ЗГОРНУТИ' : 'УСІ ЦІЛІ ТА ДІЇ'}</button>}
      {compact && canCreate && !creating && <button type="button" className="hero-cta-primary min-h-12 w-full rounded-2xl px-4 text-sm font-semibold" onClick={() => setCreating(true)}>ДОДАТИ ЦІЛЬ</button>}
      {compact && creating && (
        <section aria-label="Нова ціль року" className="space-y-3 rounded-2xl border border-blue-400/25 bg-[#0c2037] p-3">
          <label className="block text-sm font-semibold" htmlFor="web-map-goal-title">Вимірюваний результат</label>
          <input id="web-map-goal-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={240} className="min-h-11 w-full rounded-xl border border-blue-400/25 bg-[#07192d] px-3 text-sm text-white" placeholder="Що саме буде досягнуто?" />
          <p className="text-xs text-[var(--text-secondary)]">Додайте 3–5 стратегічних дій.</p>
          {actions.map((action, index) => <div key={index}>
            <label className="sr-only" htmlFor={`web-map-goal-action-${index}`}>Стратегічна дія {index + 1}</label>
            <input id={`web-map-goal-action-${index}`} value={action} onChange={event => setActions(current => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} maxLength={240} className="min-h-11 w-full rounded-xl border border-blue-400/25 bg-[#07192d] px-3 text-sm text-white" placeholder={`Стратегічна дія ${index + 1}`} />
          </div>)}
          {actions.length < 5 && <button type="button" className="min-h-11 text-sm font-semibold text-blue-300" onClick={() => setActions(current => [...current, ''])}>ДОДАТИ ДІЮ</button>}
          <div className="flex gap-2">
            <button type="button" className="min-h-11 flex-1 rounded-xl border border-blue-400/25 text-sm font-semibold" onClick={() => { resetDraft(); setCreating(false) }}>СКАСУВАТИ</button>
            <button type="button" className="hero-cta-primary min-h-11 flex-1 rounded-xl px-3 text-sm font-semibold disabled:opacity-50" disabled={!isDraftValid || createGoalState.isLoading} onClick={() => void handleCreate()}>{createGoalState.isLoading ? 'ЗБЕРЕЖЕННЯ…' : 'ЗБЕРЕГТИ ЦІЛЬ'}</button>
          </div>
          {createGoalState.isError && <p role="alert" className="text-sm text-rose-300">Не вдалося додати ціль. Перевірте дані та спробуйте ще раз.</p>}
        </section>
      )}
      <BaseModal isOpen={progressInfoOpen} onClose={() => setProgressInfoOpen(false)} fitVisualViewport containerClassName="z-[100] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.5rem))]" panelClassName="max-h-[78dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-blue-400/25 bg-[#071b32] p-5 text-[var(--text-primary)] shadow-2xl">
        <section role="dialog" aria-modal="true" aria-labelledby="goals-progress-explanation-title">
          <div className="flex items-start justify-between gap-3">
            <h3 id="goals-progress-explanation-title" className="text-base font-semibold tracking-wide">ЯК РАХУЄТЬСЯ ПРОГРЕС</h3>
            <button ref={progressInfoCloseRef} type="button" aria-label="Закрити пояснення прогресу" onClick={() => setProgressInfoOpen(false)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[var(--text-secondary)] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"><X aria-hidden="true" className="h-5 w-5" /></button>
          </div>
          <div className="mt-4 space-y-5 text-sm leading-6 text-[var(--text-secondary)]">
            <section>
              <h4 className="text-xs font-semibold tracking-widest text-sky-200">ЗАВЕРШЕНІ ЦІЛІ</h4>
              <p className="mt-1">{completedGoals}/{goals.length} означає: із {goals.length} річних цілей {completedGoals === 0 ? 'жодна ще не позначена як повністю завершена.' : `${completedGoals} позначено як повністю завершені.`}</p>
              <p className="mt-2">Коли ще одна ціль досягає підтвердженого стану завершення, показник збільшується на одну ціль.</p>
            </section>
            <section>
              <h4 className="text-xs font-semibold tracking-widest text-sky-200">ПРОГРЕС ОКРЕМОЇ ЦІЛІ</h4>
              <p className="mt-1">Відсоток біля кожної цілі показує її збережений рівень виконання.</p>
              <ul className="mt-2 space-y-1">
                <li>0% — прогрес не зафіксовано.</li>
                <li>50% — зафіксовано частковий прогрес.</li>
                <li>100% — ціль має повний показник виконання.</li>
              </ul>
            </section>
            <section>
              <h4 className="text-xs font-semibold tracking-widest text-sky-200">ЯК ОНОВИТИ ПРОГРЕС</h4>
              <p className="mt-1">Відкрити потрібну ціль → змінити відсоток виконання → натиснути «ЗБЕРЕГТИ».</p>
            </section>
            <section>
              <h4 className="text-xs font-semibold tracking-widest text-sky-200">ВАЖЛИВО</h4>
              <p className="mt-1">Виконання щоденної дії не означає автоматичного завершення річної цілі.</p>
            </section>
          </div>
        </section>
      </BaseModal>
    </div>
  )
}
