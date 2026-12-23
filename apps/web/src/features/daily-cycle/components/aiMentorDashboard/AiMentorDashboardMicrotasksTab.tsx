import { useState } from 'react'
import { RefreshCcw, X } from 'lucide-react'

import { MicroTaskList } from '@/features/microTask/components/MicroTaskList'
import { useUpdateMicroTaskDetailsMutation } from '@/features/microTask/services/microTask.api'
import type { MicroTask as MicroTaskItem } from '@/features/microTask/types/types'
import { TaskDeadlineFields, changedDeadline, deadlineFields } from '@/features/microTask/components/TaskDeadlineFields'
import { isTelegramMiniApp } from '@/features/social/utils/telegramWebApp'

import RecoveryMicrotasksPanel from './RecoveryMicrotasksPanel'
import type { DashboardState } from '../../hooks/dashboard/useDashboardState'

type Props = {
  state: DashboardState
}

export default function AiMentorDashboardMicrotasksTab({ state }: Props) {
  const [updateTaskDetails] = useUpdateMicroTaskDetailsMutation()
  const [editingActionId, setEditingActionId] = useState<string | null>(null)
  const [addingAction, setAddingAction] = useState(false)
  const [actionTitle, setActionTitle] = useState('')
  const [actionDescription, setActionDescription] = useState('')
  const [deadline, setDeadline] = useState(() => deadlineFields())
  const [deadlineError, setDeadlineError] = useState(false)
  const [actionSaving, setActionSaving] = useState(false)
  const [actionError, setActionError] = useState(false)
  const compactDay = isTelegramMiniApp(state.location.pathname)
  const saveAction = async () => {
    const title = actionTitle.trim()
    if (!title || actionSaving) return
    let dueAt: string | undefined
    if (editingActionId) {
      try { dueAt = changedDeadline(deadline, state.visibleMicroTasks.find(task => task.id === editingActionId)?.dueAt) }
      catch { setDeadlineError(true); return }
    }
    setActionSaving(true)
    setActionError(false)
    try {
      if (editingActionId) await updateTaskDetails({ id: editingActionId, title, description: actionDescription.trim(), ...(dueAt ? { dueAt } : {}) }).unwrap()
      else await state.createManualTask({ title, description: actionDescription.trim() || undefined, date: state.activeMicrotaskDateKey, replaceExisting: false }).unwrap()
      setActionTitle('')
      setActionDescription('')
      setAddingAction(false)
      setEditingActionId(null)
      await state.refetchMicroTasks()
    } catch {
      setActionError(true)
    } finally {
      setActionSaving(false)
    }
  }
  const recoveryTasks = state.visibleMicroTasks.filter(task => (
    task.status === 'manual'
    || task.taskKind === 'manual'
    || task.source === 'manual'
  ))


  const showPrompt = state.microtaskPromptActive && state.microtaskPromptStage === 'choice'
    && (state.microtaskPromptIntent !== 'generate' || !state.hasTasksToday)

  return (
    <div className="relative space-y-3.5">
      {showPrompt ? (
        <div
          className="absolute inset-0 z-20 flex items-start justify-center bg-[var(--bg-primary)] px-4 py-4"
          onClick={state.closeMicrotaskPrompt}
        >
          <div
            className="relative w-full max-w-xl bg-[var(--bg-primary)] p-4"
            onClick={event => event.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Закрити"
              className="absolute right-0 top-0 z-30 inline-flex h-11 w-11 items-center justify-center text-[var(--text-secondary)]"
              onClick={state.closeMicrotaskPrompt}
            >
              <X className="h-4 w-4" />
            </button>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[rgb(var(--accent-soft-rgb))]">
              {state.isRecoveryMicrotaskDate
                ? 'ДОЗАВЕРШЕННЯ ВЧОРАШНЬОГО ДНЯ'
                : 'МІКРОЗАВДАННЯ НА СЬОГОДНІ'}
            </p>
            {state.microtaskPromptStage === 'choice' ? (
              <>
                <h3 className="mt-3 text-xl font-semibold text-white">
                  {state.microtaskPromptTitle}
                </h3>
                <p className="mt-2 text-sm leading-6 text-white/60">
                  {state.microtaskPromptBody}
                </p>
                {state.microtaskPromptIntent === 'regenerate' ? (
                  <div className="mt-3 rounded-2xl border border-amber-300/25 bg-amber-400/10 px-4 py-3 text-xs text-amber-100">
                    <p className="font-semibold">
                      {state.hasRegeneratedMicroTasks || state.hasServerRegeneratedMicroTasks
                        ? 'Ліміт на перегенерацію вже використано сьогодні.'
                        : 'Перегенерацію можна використати лише один раз на день.'}
                    </p>
                    <p className="mt-1 text-amber-50/85">
                      {state.hasRegeneratedMicroTasks || state.hasServerRegeneratedMicroTasks
                        ? 'Новий аналіз на сьогодні більше недоступний. Можеш працювати з поточним списком або відредагувати його вручну.'
                        : 'Вона замінює тільки авто-завдання цього дня і після використання стане недоступною до завтра.'}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-white/45">
                    Якщо напишеш свої завдання, авто-завдання цього дня буде замінено новим списком.
                  </p>
                )}
                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    className="btn-liquid-dashboard btn-liquid-dashboard--primary flex-1"
                    disabled={
                      state.microtaskPromptIntent === 'regenerate'
                        ? (state.isRegeneratingMicroTasks || state.hasRegeneratedMicroTasks || state.hasServerRegeneratedMicroTasks)
                        : state.isGeneratingMicroTasks
                    }
                    onClick={() => {
                      if (state.microtaskPromptIntent === 'regenerate') {
                        void state.handleRegenerateMicroTasks()
                        return
                      }
                      void state.handleGenerateMicroTasks()
                    }}
                  >
                    {state.microtaskPromptIntent === 'regenerate'
                      ? (state.hasRegeneratedMicroTasks || state.hasServerRegeneratedMicroTasks
                        ? 'Ліміт уже використано'
                        : state.isRegeneratingMicroTasks
                          ? 'Оновлюємо список...'
                          : 'Перегенерувати 1 раз')
                      : (state.isGeneratingMicroTasks ? 'Генеруємо...' : 'Згенерувати')}
                  </button>
                  <button
                    type="button"
                    className="btn-liquid-dashboard btn-liquid-dashboard--ice flex-1"
                    onClick={state.openEditMicrotaskList}
                  >
                    Редагувати список
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="mt-3 text-xl font-semibold text-white">
                  Редагувати список завдань
                </h3>
                <p className="mt-2 text-sm leading-6 text-white/60">
                  Кожен рядок стане окремим завданням. Після збереження поточний список цього дня буде повністю замінено.
                </p>
                <textarea
                  value={state.manualTaskText}
                  onChange={event => state.setManualTaskText(event.target.value)}
                  placeholder={'1. Закрити одну ключову дію\n2. Дописати важливий лист\n3. Повернутись до вечірньої рефлексії'}
                  className="mt-4 min-h-28 w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-white/35 focus:border-[rgba(var(--accent-rgb),0.4)]"
                />
                <p className="mt-2 text-xs text-white/45">
                  Один рядок = одне завдання. Старий список цього дня буде замінено без дублювання.
                </p>
                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    className="btn-liquid-dashboard btn-liquid-dashboard--primary flex-1"
                    onClick={state.handleSaveManualTask}
                    disabled={!state.manualTaskText.trim()}
                  >
                    Зберегти
                  </button>
                  <button
                    type="button"
                    className="btn-liquid-dashboard btn-liquid-dashboard--ice flex-1"
                    onClick={() => {
                      state.setManualTaskText(state.visibleMicroTasks.length > 0 ? state.serializeVisibleMicroTaskList() : '')
                      state.setMicrotaskPromptStage('choice')
                    }}
                  >
                    Назад
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {showPrompt ? null : state.isPausedTrial ? (
        <div className="dashboard-liquid-card--soft p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-200">
            Мікрозавдання · Пауза
          </p>
          <p className="mt-3 text-lg font-semibold text-white">
            Нові завдання зараз не формуються
          </p>
          <p className="mt-2 text-sm leading-6 text-white/60">
            Trial уже завершився, тому новий денний цикл і мікрозавдання не запускаються. Твої звіти й минула історія при цьому лишаються доступними.
          </p>
          <div className="dashboard-card-actions mt-5">
            <button
              type="button"
              className="btn-liquid-dashboard btn-liquid-dashboard--ice"
              onClick={state.openReportsTab}
            >
              Перейти до звітів
            </button>
            <button
              type="button"
              className="btn-liquid-dashboard btn-liquid-dashboard--primary"
              onClick={() => state.setIsExpiredTrialModalOpen(true)}
            >
              Відновити доступ
            </button>
          </div>
        </div>
      ) : (
        <>
          <nav aria-label="Щоденний цикл" className="flex gap-2">
            <button type="button" className="hero-cta-secondary min-h-11 min-w-0 flex-1 px-2 text-xs" onClick={state.startMorningFromCycle}>РАНОК</button>
            <button type="button" aria-current="page" className="hero-cta-primary min-h-11 min-w-0 flex-1 px-2 text-xs">ДЕНЬ</button>
            <button type="button" className="hero-cta-secondary min-h-11 min-w-0 flex-1 px-2 text-xs" onClick={state.openEveningSession}>ВЕЧІР</button>
          </nav>
          {!compactDay && <div data-testid="day-progress" className="flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--text-secondary)]">
            <span>{state.activeMicrotaskDateLabel}</span>
            <span>{state.visibleMicroTaskProgress.completedCount}/{state.visibleMicroTasks.length} виконано</span>
            {state.hasTasksToday && !state.isRecoveryMicrotaskDate ? (
              <button type="button" data-testid="regen-btn" className="inline-flex min-h-11 items-center gap-1.5 px-2 text-xs text-[var(--text-secondary)] disabled:opacity-50" onClick={() => state.openMicrotaskPrompt('regenerate')} disabled={!state.canRegenerateTasks}>
                <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" /> Перегенерувати
              </button>
            ) : null}
          </div>}

          {compactDay && !state.hasTasksToday && <h2 className="text-sm font-semibold text-[var(--text-primary)]">Мікрозавдання</h2>}
          {state.isRecoveryMicrotaskDate ? (
            <>
              <div className="rounded-[20px] border border-amber-300/25 bg-amber-400/10 px-4 py-3 text-sm text-[#F6D78E]">
                Дозавершення вчорашнього дня: тут лишаються тільки твої власні мікродії. AI-завдання і перегенерація для вчора не використовуються.
              </div>

              <RecoveryMicrotasksPanel
                dateLabel={state.activeMicrotaskDateLabel}
                tasks={recoveryTasks}
                onAddTask={state.openManualTaskComposer}
                onCompleteTask={state.handleCompleteMicroTask}
                onSkipTask={state.handleSkipMicroTask}
                onContinueToEvening={state.openEveningSession}
              />
            </>
          ) : !state.hasTasksToday ? (
            <div className="dashboard-liquid-card--soft p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[rgb(var(--accent-soft-rgb))]">
                Мікрозавдання на сьогодні
              </p>
              <p className="mt-3 text-lg font-semibold text-white">
                Найчастіше це одне завдання на день
              </p>
              <p className="mt-2 text-sm leading-6 text-white/60">
                Іноді система запропонує два. Також ти завжди можеш відредагувати список вручну.
              </p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  className="btn-liquid-dashboard btn-liquid-dashboard--primary"
                  onClick={() => state.openMicrotaskPrompt('generate')}
                  disabled={state.isGeneratingMicroTasks}
                >
                  {state.isGeneratingMicroTasks ? 'Генеруємо...' : 'Згенерувати'}
                </button>
                <button
                  type="button"
                  className="btn-liquid-dashboard btn-liquid-dashboard--ice"
                  onClick={state.openManualTaskComposer}
                >
                  Редагувати список
                </button>
              </div>
            </div>
          ) : (
            <>
              {state.hasRegeneratedMicroTasks || state.hasServerRegeneratedMicroTasks ? (
                <div className="grid gap-3 rounded-2xl border border-amber-300/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <p className="font-medium text-amber-50">Перегенерацію вже використано</p>
                    <p className="mt-1 text-xs text-amber-50/85">
                      На сьогодні новий автоматичний список більше недоступний. Можеш працювати з цими завданнями або відредагувати список вручну.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-liquid-dashboard btn-liquid-dashboard--ice w-full sm:w-auto"
                    onClick={state.openEditMicrotaskList}
                  >
                    Редагувати список
                  </button>
                </div>
              ) : null}
              <div className={state.isRegeneratingMicroTasks ? 'pointer-events-none opacity-60' : ''}>
                <MicroTaskList
                  compactFilters={compactDay}
                  compactDay={compactDay}
                  onRegenerate={compactDay && !state.isRecoveryMicrotaskDate ? () => state.openMicrotaskPrompt('regenerate') : undefined}
                  regenerateDisabled={!state.canRegenerateTasks}
                  tasks={state.visibleMicroTasks}
                  isLoading={state.isFetchingMicroTasks && !state.hasTasksToday}
                  activeEmptyText="Немає активних завдань."
                  onComplete={state.handleCompleteMicroTask}
                  onDelete={(taskId) => {
                    void state.deleteTask(taskId)
                  }}
                  onSkip={state.handleSkipMicroTask}
                  onSetProgress={(taskId, progressPercent) => {
                    void state.updateProgress(taskId, progressPercent)
                  }}
                  onToggleStep={(taskId, stepIndex, done) => {
                    const manual = state.visibleMicroTasks.find(task => task.id === taskId && task.status === 'manual')
                    if (manual) {
                      const nextSteps = Array.isArray(manual.stepsCompleted) ? [...manual.stepsCompleted] : []
                      nextSteps[stepIndex] = done
                      const updated: MicroTaskItem = {
                        ...manual,
                        stepsCompleted: nextSteps,
                      }
                      state.setManualMicroTask(updated)
                      state.saveVisibleManualTask(updated)
                      return
                    }
                    void state.updateStep(taskId, stepIndex, done)
                  }}
                  onEdit={taskId => {
                    const task = state.visibleMicroTasks.find(item => item.id === taskId)
                    if (!task) return
                    setEditingActionId(taskId)
                    setActionTitle(task.title)
                    setActionDescription(task.description ?? '')
                    setDeadline(deadlineFields(task.dueAt))
                    setDeadlineError(false)
                    setActionError(false)
                    setAddingAction(true)
                  }}
                />
              </div>
            </>
          )}
          {!state.isRecoveryMicrotaskDate ? (
            <div className="space-y-2">
              {!addingAction ? null : (
                <form className="space-y-2" onSubmit={event => { event.preventDefault(); void saveAction() }}>
                  <label className="block text-sm text-[var(--text-primary)]" htmlFor="own-action-title">Назва</label>
                  <input id="own-action-title" value={actionTitle} onChange={event => setActionTitle(event.target.value)} required className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 text-[var(--text-primary)]" />
                  <label className="block text-sm text-[var(--text-primary)]" htmlFor="own-action-description">Опис (необов’язково)</label>
                  <textarea id="own-action-description" value={actionDescription} onChange={event => setActionDescription(event.target.value)} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-[var(--text-primary)]" />
                  {editingActionId && <TaskDeadlineFields value={deadline} onChange={value => { setDeadline(value); setDeadlineError(false) }} disabled={actionSaving} />}
                  {deadlineError && <p role="alert" className="text-sm text-[var(--semantic-warning)]">Вкажи коректну майбутню дату й час.</p>}
                  {actionError ? <p role="alert" className="text-sm text-[var(--semantic-warning)]">Не вдалося зберегти дію. Спробуй ще раз.</p> : null}
                  <div className="flex justify-center gap-2"><button type="button" disabled={actionSaving} onClick={() => setAddingAction(false)} className="hero-cta-secondary min-h-11 px-3">СКАСУВАТИ</button><button type="submit" disabled={actionSaving || !actionTitle.trim()} className="hero-cta-primary min-h-11 px-3">ЗБЕРЕГТИ</button></div>
                </form>
              )}
            </div>
          ) : null}
          {state.microtaskPromptStage === 'edit' ? (
            <div className="manual-form rounded-[24px]">
              <p className={`text-[11px] font-semibold uppercase tracking-[0.22em] ${state.isRecoveryMicrotaskDate ? 'text-[#F2B24B]' : 'text-[rgb(var(--accent-soft-rgb))]'}`}>
                {state.isRecoveryMicrotaskDate ? 'Своя мікродія за вчора' : 'Власне завдання'}
              </p>
              <textarea
                data-testid="manual-task-input"
                value={state.manualTaskText}
                onChange={event => state.setManualTaskText(event.target.value)}
                placeholder={state.isRecoveryMicrotaskDate ? 'Яку саме мікродію ти зробила вчора?' : 'Що конкретно потрібно зробити сьогодні?'}
                className={`mt-4 min-h-28 w-full rounded-2xl bg-[rgba(255,255,255,0.04)] px-4 py-3 text-sm text-[var(--text-secondary)] outline-none transition-colors placeholder:text-[var(--text-muted)] ${state.isRecoveryMicrotaskDate ? 'border border-[rgba(242,178,75,0.18)] focus:border-[rgba(242,178,75,0.34)]' : 'border border-[rgba(255,255,255,0.1)] focus:border-[rgba(var(--accent-rgb),0.3)]'}`}
                autoFocus
              />
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  className="btn-liquid-dashboard btn-liquid-dashboard--ice flex-1"
                  onClick={() => {
                    state.setManualTaskText('')
                    state.setMicrotaskPromptStage('choice')
                    state.setMicrotaskPromptIntent(null)
                  }}
                >
                  Скасувати
                </button>
                <button
                  type="button"
                  data-testid="manual-task-save"
                  className="btn-liquid-dashboard btn-liquid-dashboard--primary flex-1"
                  onClick={state.handleSaveManualTask}
                  disabled={!state.manualTaskText.trim()}
                >
                  {state.isRecoveryMicrotaskDate ? 'Додати дію' : 'Зберегти'}
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
