import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, GripVertical, Info, Trash2, X } from 'lucide-react'
import { Button } from '@/ui'
import { isWheelSphereId, WHEEL_CATEGORY_MAP } from '@/features/wheel/types/wheel.types'
import { displayWebMapText } from '@/features/vision/utils/webMap.utils'

import { BaseModal } from '@/features/modals/BaseModal'
import { useCreateWebMapGoalMutation, useEditWebMapGoalMutation, useDeleteWebMapGoalMutation, useGetWebMapQuery, useSetPrimaryGoalMutation, type WebMapGoal } from '@/features/web-map/services/web-map.api'

import { GoalCard } from '../GoalCard'

export function GoalsTab({ goals, compact = false }: { goals: WebMapGoal[]; compact?: boolean }) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [progressInfoOpen, setProgressInfoOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<WebMapGoal | null>(null)
  const [choosingMain, setChoosingMain] = useState(false)
  const [pendingMain, setPendingMain] = useState('')
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null)
  const [original, setOriginal] = useState<WebMapGoal | null>(null)
  const [title, setTitle] = useState('')
  const [actions, setActions] = useState<string[]>([])
  const requestId = useRef<string | null>(null)
  const dragIndex = useRef<number | null>(null)
  const progressInfoCloseRef = useRef<HTMLButtonElement | null>(null)
  const [createGoal, createGoalState] = useCreateWebMapGoalMutation()
  const [editGoal, editGoalState] = useEditWebMapGoalMutation()
  const [deleteGoal, deleteGoalState] = useDeleteWebMapGoalMutation()
  const [setPrimaryGoal, primaryState] = useSetPrimaryGoalMutation()
  const { data: map } = useGetWebMapQuery()
  const canCreate = map?.status === 'active' && goals.length < 5
  const completedGoals = goals.filter(goal => goal.progress >= 100).length
  const normalizedActions = actions.map(action => action.trim())
  const currentGoal = original ? goals.find(goal => goal.id === original.id) : null
  const stale = Boolean(original && (!currentGoal || currentGoal.title !== original.title || currentGoal.description !== original.description || JSON.stringify(currentGoal.actions) !== JSON.stringify(original.actions)))
  const isDraftValid = title.trim().length >= (formMode === 'create' ? 8 : 1) && title.trim().length <= 240 && actions.length <= 5 && normalizedActions.every(action => action.length > 0 && action.length <= 240)
  const changed = formMode === 'create' || Boolean(original && (title !== displayWebMapText(original.title, original.sphere) || JSON.stringify(actions) !== JSON.stringify(original.actions.map(action => displayWebMapText(action, original.sphere)))))
  const busy = createGoalState.isLoading || editGoalState.isLoading || deleteGoalState.isLoading

  const resetDraft = () => {
    setFormMode(null)
    setOriginal(null)
    setTitle('')
    setActions([])
    requestId.current = null
  }
  const startEdit = (goal: WebMapGoal) => {
    setOriginal(goal)
    setTitle(displayWebMapText(goal.title, goal.sphere))
    const existing = goal.actions.map(action => displayWebMapText(action, goal.sphere))
    setActions(existing)
    requestId.current = null
    setFormMode('edit')
  }
  const moveAction = (from: number, to: number) => {
    if (from === to || to < 0 || to >= actions.length) return
    setActions(current => {
      const next = [...current]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }
  const handleSave = async () => {
    if (!isDraftValid || !changed || stale || busy) return
    try {
      if (formMode === 'edit' && original) {
        await editGoal({ id: original.id, title: title.trim(), description: original.description ?? '', actions: normalizedActions }).unwrap()
      } else if (formMode === 'create') {
        requestId.current ??= globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
        await createGoal({ requestId: requestId.current, title: title.trim(), actions: normalizedActions }).unwrap()
      }
      resetDraft()
    } catch { /* The mutation state displays the error. */ }
  }
  const openDelete = (goal: WebMapGoal) => { deleteGoalState.reset(); setDeleteTarget(goal) }
  const handleDelete = async () => {
    if (!deleteTarget || deleteGoalState.isLoading) return
    try {
      await deleteGoal(deleteTarget.id).unwrap()
      if (original?.id === deleteTarget.id) resetDraft()
      setDeleteTarget(null)
    } catch { /* The mutation state displays the error. */ }
  }
  const confirmMain = async () => {
    if (!pendingMain || primaryState.isLoading) return
    try { await setPrimaryGoal({ goalId: pendingMain }).unwrap(); setChoosingMain(false); setPendingMain('') } catch { /* Mutation state displays the error. */ }
  }
  const mainGoalId = map?.mainGoalId !== undefined ? map.mainGoalId : goals.find(goal => goal.isMain)?.id ?? null
  const orderedGoals = goals.map(goal => ({ ...goal, isMain: goal.id === mainGoalId })).sort((a, b) => Number(b.isMain) - Number(a.isMain))
  const hasMain = orderedGoals.some(goal => goal.isMain)
  const deleteError = deleteGoalState.error
  const linkedPlanError = deleteError && 'data' in deleteError && typeof deleteError.data === 'object' && deleteError.data !== null && 'error' in deleteError.data && deleteError.data.error === 'GOAL_HAS_MONTH_PLANS'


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
      {<div className="flex min-h-11 items-center justify-between gap-2"><h2 className="text-base font-semibold text-[var(--text-primary)]">МОЇ ЦІЛІ РОКУ <span className="text-[var(--text-subtle)]">{completedGoals}/{goals.length}</span></h2><button type="button" aria-label="ЯК РАХУЄТЬСЯ ПРОГРЕС" aria-expanded={progressInfoOpen} onClick={() => setProgressInfoOpen(true)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sky-300 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"><Info aria-hidden="true" className="h-5 w-5" /></button></div>}
      {(compact && !showAll ? orderedGoals.slice(0, 5) : orderedGoals).map((goal, index) => (
        <GoalCard
          key={goal.id}
          goal={goal}
          compact={compact}
          position={compact ? index + 1 : undefined}
          expanded={expanded === goal.id}
          onToggle={() => setExpanded(prev => prev === goal.id ? null : goal.id)}
          onEdit={() => startEdit(goal)}
          editDisabled={Boolean(formMode)}
          onDelete={() => openDelete(goal)}
        />
      ))}
      {compact && goals.length > 5 && <button type="button" className="min-h-11 w-full text-[var(--text-subtle)]" onClick={() => setShowAll(value => !value)}>{showAll ? 'ЗГОРНУТИ' : 'УСІ ЦІЛІ ТА ДІЇ'}</button>}
      {map?.status === 'active' && goals.length > 0 && <div><Button variant="glass" onClick={() => setChoosingMain(value => !value)}>{hasMain ? 'ЗМІНИТИ ГОЛОВНУ ЦІЛЬ' : 'ОБРАТИ ГОЛОВНУ ЦІЛЬ'}</Button>{choosingMain && <div className="space-y-2 py-3">{goals.map(goal => <label key={goal.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="main-goal" value={goal.id} checked={pendingMain === goal.id} onChange={() => setPendingMain(goal.id)} /><span>{displayWebMapText(goal.title, goal.sphere)}</span></label>)}<Button variant="glass" disabled={!pendingMain || primaryState.isLoading} onClick={() => void confirmMain()}>ПІДТВЕРДИТИ ГОЛОВНУ ЦІЛЬ</Button>{primaryState.isError && <p role="alert">Не вдалося обрати головну ціль. Спробуйте ще раз.</p>}</div>}</div>}
      {canCreate && !formMode && <button type="button" className="hero-cta-primary min-h-12 w-full rounded-2xl px-4 text-sm font-semibold" onClick={() => setFormMode('create')}>ДОДАТИ ЦІЛЬ</button>}
      {formMode && <form aria-label={formMode === 'edit' ? 'Редагувати ціль' : 'Нова ціль року'} className="space-y-3 rounded-2xl border border-blue-400/25 bg-[#0c2037] p-3 mb-24" onSubmit={event => { event.preventDefault(); void handleSave() }}>
        <h3 className="text-base font-semibold">{formMode === 'edit' ? 'РЕДАГУВАТИ ЦІЛЬ' : 'НОВА ЦІЛЬ'}</h3>
        {original && <p className="text-sm text-[var(--text-secondary)]">{isWheelSphereId(original.sphere) ? WHEEL_CATEGORY_MAP.get(original.sphere)?.nameUk : 'Власна ціль'} · {original.progress}%</p>}
        <label className="block text-sm font-semibold" htmlFor="web-map-goal-title">Вимірюваний результат</label>
        <input id="web-map-goal-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={240} className="min-h-11 w-full rounded-xl border border-blue-400/25 bg-[#07192d] px-3 text-sm text-white" placeholder="Що саме буде досягнуто?" />
        <p className="text-xs text-[var(--text-secondary)]">Додайте до 5 кроків досягнення.</p>
        {actions.length > 5 && <p role="alert" className="text-sm text-amber-200">Збережено більше п’яти кроків. Видаліть зайві перед збереженням.</p>}
        {actions.map((action, index) => <div key={index} data-goal-step={index} className="flex min-w-0 items-center gap-1">
          <button type="button" aria-label={`Перетягнути крок ${index + 1}`} className="flex h-11 w-9 shrink-0 touch-none items-center justify-center" onPointerDown={event => { dragIndex.current = index; event.currentTarget.setPointerCapture(event.pointerId) }} onPointerUp={event => { const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-goal-step]'); const to = Number(target?.getAttribute('data-goal-step')); if (dragIndex.current !== null && target && Number.isInteger(to)) moveAction(dragIndex.current, to); dragIndex.current = null }} onPointerCancel={() => { dragIndex.current = null }}><GripVertical aria-hidden="true" className="h-4 w-4" /></button>
          <label className="sr-only" htmlFor={`web-map-goal-action-${index}`}>Крок {index + 1}</label><span aria-hidden="true">{index + 1}.</span>
          <div className="relative min-w-0 flex-1">
            <span aria-hidden="true" className="invisible block min-h-11 whitespace-pre-wrap break-all border border-transparent px-2 py-2 text-sm leading-5">{action + ' '}</span>
            <textarea id={`web-map-goal-action-${index}`} rows={1} value={action} onChange={event => setActions(current => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} maxLength={240} className="absolute inset-0 h-full min-h-11 w-full resize-none overflow-hidden break-all rounded-xl border border-blue-400/25 bg-[#07192d] px-2 py-2 text-sm leading-5 text-white" placeholder={`Крок ${index + 1}`} />
          </div>
          <div className="flex shrink-0 flex-col"><button type="button" aria-label={`Перемістити крок ${index + 1} вгору`} disabled={index === 0} onClick={() => moveAction(index, index - 1)} className="p-1 disabled:opacity-30"><ArrowUp aria-hidden="true" className="h-4 w-4" /></button><button type="button" aria-label={`Перемістити крок ${index + 1} вниз`} disabled={index === actions.length - 1} onClick={() => moveAction(index, index + 1)} className="p-1 disabled:opacity-30"><ArrowDown aria-hidden="true" className="h-4 w-4" /></button></div>
          <button type="button" aria-label={`Видалити крок ${index + 1}`} onClick={() => setActions(current => current.filter((_, itemIndex) => itemIndex !== index))} className="flex h-11 w-9 shrink-0 items-center justify-center"><Trash2 aria-hidden="true" className="h-4 w-4 !text-red-500 !stroke-red-500" /></button>
        </div>)}
        {actions.length < 5 && <button type="button" className="min-h-11 text-sm font-semibold text-blue-300" onClick={() => setActions(current => [...current, ''])}>ДОДАТИ КРОК</button>}
        {stale && <p role="alert">Ціль змінилася. Закрийте форму та відкрийте її знову.</p>}
        <div className="flex flex-wrap gap-2"><Button variant="glass" color="muted" onClick={resetDraft} disabled={busy}>СКАСУВАТИ</Button><Button type="submit" variant="glass" disabled={!isDraftValid || !changed || stale || busy} loading={busy} loadingText="ЗБЕРЕЖЕННЯ…">ЗБЕРЕГТИ ЦІЛЬ</Button></div>
        {(createGoalState.isError || editGoalState.isError || deleteGoalState.isError) && <p role="alert" className="text-sm text-rose-300">Не вдалося виконати дію. Спробуйте ще раз.</p>}
      </form>}
      <BaseModal isOpen={Boolean(deleteTarget)} onClose={() => !deleteGoalState.isLoading && setDeleteTarget(null)} fitVisualViewport panelClassName="max-w-md rounded-2xl border border-white/15 bg-[#071b32] p-5 text-[var(--text-primary)] shadow-2xl">
        <section role="dialog" aria-modal="true" aria-labelledby="delete-goal-prompt" className="space-y-4">
          <p id="delete-goal-prompt">{deleteTarget?.isMain ? 'Це твоя головна ціль року. Після видалення потрібно буде обрати нову головну ціль' : 'Видалити цю ціль?'}</p>
          {deleteGoalState.isError && <p role="alert">{linkedPlanError ? 'Ціль пов’язана з місячним планом. Її видалення зараз недоступне.' : 'Не вдалося видалити ціль. Спробуйте ще раз.'}</p>}
          <div className="flex flex-wrap gap-2"><Button variant="glass" color="muted" disabled={deleteGoalState.isLoading} onClick={() => setDeleteTarget(null)}>СКАСУВАТИ</Button><Button variant="glass" color="error" loading={deleteGoalState.isLoading} onClick={() => void handleDelete()}>{deleteTarget?.isMain ? 'ВСЕ ОДНО ВИДАЛИТИ' : 'ВИДАЛИТИ'}</Button></div>
        </section>
      </BaseModal>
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
