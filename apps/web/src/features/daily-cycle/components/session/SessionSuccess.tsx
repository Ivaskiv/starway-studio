import {
  useCreateManualMicroTaskMutation,
  useDeleteMicroTaskMutation,
  useGetMicroTasksQuery,
  useUpdateMicroTaskDetailsMutation,
} from '@/features/microTask/services/microTask.api'
import { Textarea } from '@/ui/Textarea'
import {
  CheckCircle2,
  Compass,
  Lightbulb,
  ListChecks,
  Loader2,
  Plus,
  Trophy,
} from 'lucide-react'
import { useRef, useState } from 'react'

import type { DayAnalysis } from '@/features/daily-cycle/types/daily.types'
import { MicroTaskCard } from '@/features/microTask/components/MicroTaskCard'
import {
  TaskDeadlineFields,
  changedDeadline,
  deadlineFields,
} from '@/features/microTask/components/TaskDeadlineFields'
import type { MicroTask } from '@/features/microTask/types/types'

interface SessionSuccessProps {
  session: 'morning' | 'evening'
  tasks?: MicroTask[]
  embedded?: boolean
  onFinishDay: () => void
  stage?: 'saved' | 'analysis'
  analysis?: DayAnalysis | null
  onGoToTasks?: () => void
  onGoToEvening?: () => void
  onReturnToJournal?: () => void
  tasksUnavailable?: boolean
  tasksLoading?: boolean
  generationPending?: boolean
  generationError?: boolean
  onSuggestActions?: () => void
  onRetryTasks?: () => void
  taskCapacityReached?: boolean
  completionSummary?: {
    date: string
    morningSaved: boolean
    eveningSaved: boolean
    tasksLabel: string
    tasksPending?: boolean
    onRetryAnalysis?: () => void
    isRetryingAnalysis?: boolean
    analysisRetryError?: boolean
    win?: string
    onReturnToTelegram?: () => void
  }
}

export function SessionSuccess({
  session,
  tasks = [],
  embedded = false,
  onFinishDay,
  stage = 'saved',
  analysis,
  onGoToTasks,
  onGoToEvening,
  onReturnToJournal,
  tasksUnavailable = false,
  tasksLoading = false,
  generationPending = false,
  generationError = false,
  onSuggestActions,
  onRetryTasks,
  taskCapacityReached = false,
  completionSummary,
}: SessionSuccessProps) {
  const [manualSelected, setManualSelected] = useState(false)
  const isMorning = session === 'morning'
  if (!isMorning) {
    const seen = new Set<string>()
    const unique = (values: string[]) =>
      values.filter((value) => {
        const key = value
          .trim()
          .replace(/[.!?…]+$/u, '')
          .toLocaleLowerCase('uk')
        if (!key || seen.has(key)) return false
        seen.add(key)
        return true
      })
    const sections = analysis
      ? ([
          ['ГОЛОВНИЙ ВИСНОВОК', unique([analysis.main_insight])],
          ['СТАН УПРОДОВЖ ДНЯ', unique([analysis.state_comparison ?? ''])],
          ['ЩО СПРАЦЮВАЛО', unique(analysis.what_worked)],
          ['ЦІЛІ ТА ДІЇ', unique([analysis.goals_actions ?? ''])],
          ['ПЕРЕШКОДИ ТА МОЖЛИВІ ЗАКОНОМІРНОСТІ', unique([analysis.obstacle_analysis ?? ''])],
          ['ВІД СТАНУ ДО ДІЙ', unique([analysis.decision_chain ?? ''])],
          [
            'ЩО ЗАВАЖАЛО',
            unique([analysis.energy_drain_summary, ...analysis.drain_chips]),
          ],
          ['ФОКУС НА ЗАВТРА', unique(analysis.tomorrow)],
        ] as const)
      : []
    const hasAnalysis = sections.some(([, items]) => items.length > 0)
    const content = (
      <div className="mx-auto w-full min-w-0 max-w-4xl break-words p-4 text-left">
        {stage === 'saved' && completionSummary ? (
          <CheckCircle2
            aria-hidden="true"
            strokeWidth={1.6}
            className="mx-auto mb-3 h-9 w-9 text-[var(--semantic-success)] opacity-75"
          />
        ) : null}
        <h2
          className={`text-2xl font-semibold text-[var(--text-primary)] ${stage === 'saved' && completionSummary ? 'text-center' : ''}`}
        >
          {stage === 'analysis' ? 'Аналіз дня' : 'День завершено'}
        </h2>
        {stage === 'analysis' ? (
          <div className="mt-4 space-y-4">
            {hasAnalysis ? (
              sections.map(([heading, items]) =>
                items.length ? (
                  <section key={heading}>
                    <h3 className="text-xs font-medium text-[var(--text-muted)]">
                      {heading}
                    </h3>
                    <ul className="mt-2 space-y-2 text-sm leading-relaxed text-[var(--text-primary)]">
                      {items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </section>
                ) : null
              )
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">
                Аналіз дня недоступний. Відповіді збережено.
              </p>
            )}
          </div>
        ) : null}
        {stage === 'saved' && completionSummary
          ? (() => {
              const used = new Set<string>()
              const take = (value?: string) => {
                const text = value?.trim() ?? ''
                const key = text
                  .replace(/[.!?…]+$/u, '')
                  .toLocaleLowerCase('uk')
                if (!key || used.has(key)) return ''
                used.add(key)
                return text
              }
              const win = take(completionSummary.win)
              const insight = take(analysis?.main_insight)
              const tomorrow = (analysis?.tomorrow ?? [])
                .map(take)
                .filter(Boolean)
              return (
                <div className="mt-2 space-y-3 text-sm text-[var(--text-primary)]">
                  <p className="pb-1 text-center text-[var(--text-secondary)]">
                    {completionSummary.date}
                  </p>
                  <section className="space-y-3 rounded-2xl bg-[var(--bg-secondary)] p-4">
                    <h3 className="text-sm font-semibold text-[rgb(var(--accent-soft-rgb))]">
                      ПІДСУМОК ДНЯ
                    </h3>
                    <p className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <CheckCircle2
                          aria-hidden="true"
                          className={`h-4 w-4 shrink-0 ${completionSummary.morningSaved ? 'text-[var(--semantic-success)]' : 'text-[var(--text-muted)]'}`}
                        />
                        Ранкова сесія
                      </span>
                      <span
                        className={
                          completionSummary.morningSaved
                            ? 'text-[var(--semantic-success)]'
                            : 'text-[var(--semantic-warning)]'
                        }
                      >
                        {completionSummary.morningSaved
                          ? 'Збережено'
                          : 'Немає підтвердження'}
                      </span>
                    </p>
                    <p className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <CheckCircle2
                          aria-hidden="true"
                          className={`h-4 w-4 shrink-0 ${completionSummary.eveningSaved ? 'text-[var(--semantic-success)]' : 'text-[var(--text-muted)]'}`}
                        />
                        Вечірня сесія
                      </span>
                      <span
                        className={
                          completionSummary.eveningSaved
                            ? 'text-[var(--semantic-success)]'
                            : 'text-[var(--semantic-warning)]'
                        }
                      >
                        {completionSummary.eveningSaved
                          ? 'Збережено'
                          : 'Немає підтвердження'}
                      </span>
                    </p>
                    <p className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <ListChecks
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 text-[rgb(var(--accent-soft-rgb))]"
                        />
                        Мікрозавдання
                      </span>
                      <span
                        className={`text-right ${completionSummary.tasksPending ? 'text-[var(--semantic-warning)]' : ''}`}
                      >
                        {completionSummary.tasksLabel}
                      </span>
                    </p>
                  </section>
                  {win ? (
                    <section className="rounded-2xl bg-[var(--bg-secondary)] p-4">
                      <h3 className="flex items-center gap-2 font-semibold">
                        <Trophy
                          aria-hidden="true"
                          className="h-5 w-5 shrink-0 text-[rgb(var(--accent-soft-rgb))]"
                        />
                        ТВОЯ ПЕРЕМОГА
                      </h3>
                      <p className="mt-3 whitespace-pre-wrap leading-relaxed">
                        {win}
                      </p>
                    </section>
                  ) : null}
                  {insight ? (
                    <section className="rounded-2xl bg-[var(--bg-secondary)] p-4">
                      <h3 className="flex items-center gap-2 font-semibold">
                        <Lightbulb
                          aria-hidden="true"
                          className="h-5 w-5 shrink-0 text-[rgb(var(--accent-soft-rgb))]"
                        />
                        ГОЛОВНЕ УСВІДОМЛЕННЯ
                      </h3>
                      <p className="mt-3 whitespace-pre-wrap leading-relaxed">
                        {insight}
                      </p>
                    </section>
                  ) : null}
                  {sections.filter(([heading]) => ['СТАН УПРОДОВЖ ДНЯ', 'ЦІЛІ ТА ДІЇ', 'ПЕРЕШКОДИ ТА МОЖЛИВІ ЗАКОНОМІРНОСТІ', 'ВІД СТАНУ ДО ДІЙ'].includes(heading)).map(([heading, items]) => items.length ? (
                    <section key={heading} className="rounded-2xl bg-[var(--bg-secondary)] p-4">
                      <h3 className="font-semibold">{heading}</h3>
                      <p className="mt-3 whitespace-pre-wrap leading-relaxed">{items[0]}</p>
                    </section>
                  ) : null)}
                  {tomorrow.length ? (
                    <section className="rounded-2xl bg-[var(--bg-secondary)] p-4">
                      <h3 className="flex items-center gap-2 font-semibold">
                        <Compass
                          aria-hidden="true"
                          className="h-5 w-5 shrink-0 text-[rgb(var(--accent-soft-rgb))]"
                        />
                        ОРІЄНТИР НА ЗАВТРА
                      </h3>
                      <ul className="mt-3 space-y-2 leading-relaxed">
                        {tomorrow.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </section>
                  ) : null}
                  {!analysis && completionSummary.onRetryAnalysis ? (
                    <section className="rounded-2xl bg-[var(--bg-secondary)] p-4">
                      <p className="text-[var(--semantic-warning)]">
                        {completionSummary.analysisRetryError
                          ? 'Не вдалося створити аналіз. Спробуй ще раз.'
                          : 'Аналіз дня недоступний.'}
                      </p>
                      <button
                        type="button"
                        disabled={completionSummary.isRetryingAnalysis}
                        onClick={completionSummary.onRetryAnalysis}
                        className="mt-2 min-h-11 text-left font-semibold text-[var(--text-primary)] underline disabled:opacity-60"
                      >
                        {completionSummary.isRetryingAnalysis
                          ? 'Готуємо аналіз…'
                          : 'СТВОРИТИ АНАЛІЗ ДНЯ'}
                      </button>
                    </section>
                  ) : null}
                </div>
              )
            })()
          : null}
        {stage === 'analysis' ? (
          <button
            type="button"
            onClick={onFinishDay}
            className="hero-cta-primary mt-4 min-h-11 w-full px-4 text-center"
          >
            ЗАВЕРШИТИ ДЕНЬ
          </button>
        ) : (
          <button
            type="button"
            onClick={onFinishDay}
            className="mt-3 min-h-11 w-full rounded-xl !bg-[rgb(var(--accent-rgb))] px-4 text-center font-semibold text-[var(--on-accent)]"
          >
            НАЗАД
          </button>
        )}
        {stage === 'saved' && completionSummary?.onReturnToTelegram ? (
          <button
            type="button"
            onClick={completionSummary.onReturnToTelegram}
            className="mt-3 min-h-11 w-full rounded-xl border border-[var(--border-strong)] px-4 text-center font-medium text-[var(--text-primary)]"
          >
            ПОВЕРНУТИСЯ В TELEGRAM
          </button>
        ) : null}
      </div>
    )
    if (embedded) return content
    return (
      <div className="fixed inset-0 z-40 overflow-y-auto bg-[var(--bg-primary)] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
        {content}
      </div>
    )
  }

  const initialChoice = !manualSelected && tasks.length === 0

  const card = (
    <div className="mx-auto w-full min-w-0 max-w-4xl overflow-hidden break-words text-center">
      <div className="flex items-center gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-secondary)] px-4 py-3 text-left">
        <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--semantic-success)]" />
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Ранкову сесію збережено</h2>
      </div>

      {isMorning ? (
        <div className="space-y-4 py-4">
          {taskCapacityReached ? (
            <p className="text-sm text-white/70">
              У тебе вже є активні завдання. Продовж їх виконання
            </p>
          ) : null}
          {tasksLoading ? (
            <p role="status" className="text-sm text-white/70">Завантажуємо збережені дії…</p>
          ) : tasksUnavailable ? (
            <div role="alert" className="space-y-2 text-sm text-white/70">
              <p>Не вдалося завантажити збережені дії.</p>
              <button type="button" onClick={onRetryTasks} className="hero-cta-secondary min-h-11 w-full">СПРОБУВАТИ ЩЕ РАЗ</button>
            </div>
          ) : tasks.length > 0 ? (
            <section className="text-left">
              <h3 className="text-sm font-semibold text-[rgb(var(--accent-soft-rgb))]">РЕКОМЕНДОВАНІ ДІЇ</h3>
              <RecommendedActions tasks={tasks} />
            </section>
          ) : onSuggestActions ? (
            <div className="space-y-3 text-left">
              <h3 className="text-lg font-semibold leading-snug text-[var(--text-primary)]">Як складемо план дня?</h3>
              {generationError ? <p role="alert" className="text-sm text-[var(--semantic-warning)]">Не вдалося отримати рекомендації. Спробуй ще раз.</p> : null}
              <button type="button" onClick={onSuggestActions} disabled={generationPending} className="hero-cta-primary min-h-11 w-full px-4 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)] disabled:opacity-60">
                <span className="block">{generationPending ? 'ГОТУЄМО РЕКОМЕНДАЦІЇ…' : generationError ? 'СПРОБУВАТИ ЩЕ РАЗ' : 'Запропонувати дії'}</span>
                {!generationPending && !generationError ? <span className="mt-1 block text-sm font-normal normal-case">Рекомендації з урахуванням доступних цілей і відповідей</span> : null}
              </button>
            </div>
          ) : null}
          {manualSelected ? <OwnDailyActions /> : (
            <button type="button" onClick={() => setManualSelected(true)} className="hero-cta-secondary min-h-11 w-full px-4 py-3 text-left !border-[var(--border-strong)] !text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"><span className="block">Запишу самостійно</span><span className="mt-1 block text-sm font-normal normal-case">Додавання власних дій</span></button>
          )}
          <button type="button" onClick={onReturnToJournal ?? onGoToTasks} className="min-h-11 w-full rounded-xl px-4 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]">Зроблю пізніше</button>
          {!initialChoice ? <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={onReturnToJournal}
              className="hero-cta-secondary min-h-11 w-full px-4 text-center"
            >
              НАЗАД
            </button>
            <button
              type="button"
              onClick={onGoToTasks}
              className="hero-cta-primary min-h-11 w-full px-4 text-center"
            >
              ПЕРЕЙТИ ДО ЗАВДАНЬ
            </button>
            <button
              type="button"
              onClick={onGoToEvening}
              className="hero-cta-secondary min-h-11 w-full px-4 text-center"
            >
              ПЕРЕЙТИ ДО ВЕЧІРНЬОЇ СЕСІЇ
            </button>
          </div> : null}
        </div>
      ) : null}
    </div>
  )

  if (embedded) return card

  return (
    <div className="fixed inset-0 z-40 flex items-start overflow-y-auto bg-black/70 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      {card}
    </div>
  )
}

export default SessionSuccess

function RecommendedActions({ tasks }: { tasks: MicroTask[] }) {
  const [updateTask] = useUpdateMicroTaskDetailsMutation()
  const [deleteTask] = useDeleteMicroTaskMutation()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [deadline, setDeadline] = useState(() => deadlineFields())
  const [deadlineError, setDeadlineError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const inFlight = useRef(false)

  const save = async () => {
    if (!editingId || !title.trim() || inFlight.current) return
    let dueAt: string | undefined
    try {
      dueAt = changedDeadline(
        deadline,
        tasks.find((task) => task.id === editingId)?.dueAt
      )
    } catch {
      setDeadlineError(true)
      return
    }
    inFlight.current = true
    setSaving(true)
    setError(false)
    try {
      await updateTask({
        id: editingId,
        title: title.trim(),
        description: description.trim(),
        ...(dueAt ? { dueAt } : {}),
      }).unwrap()
      setEditingId(null)
    } catch {
      setError(true)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const remove = async (id: string) => {
    if (inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setError(false)
    try {
      await deleteTask(id).unwrap()
      setDeletingId(null)
      if (editingId === id) setEditingId(null)
    } catch {
      setError(true)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <ol className="mt-2 space-y-2">
      {tasks.map((task, index) => (
        <li key={task.id} className="min-w-0 space-y-2">
          <MicroTaskCard
            compactOwn
            task={task}
            position={index + 1}
            onComplete={() => {}}
            onEdit={() => {
              if (saving) return
              setEditingId(task.id)
              setDeletingId(null)
              setTitle(task.title)
              setDescription(task.description ?? '')
              setDeadline(deadlineFields(task.dueAt))
              setDeadlineError(false)
              setError(false)
            }}
            onDelete={() => {
              if (saving) return
              setDeletingId(task.id)
              setEditingId(null)
              setError(false)
            }}
          />

          {editingId === task.id && (
            <div className="space-y-2">
              <Textarea
                aria-label="Назва дії"
                value={title}
                disabled={saving}
                rows={3}
                size="sm"
                onChange={(event) => setTitle(event.target.value)}
              />
              <Textarea
                aria-label="Деталі дії"
                value={description}
                disabled={saving}
                rows={3}
                size="sm"
                onChange={(event) => setDescription(event.target.value)}
              />
              <TaskDeadlineFields
                value={deadline}
                onChange={(value) => {
                  setDeadline(value)
                  setDeadlineError(false)
                }}
                disabled={saving}
              />
              {deadlineError && (
                <p
                  role="alert"
                  className="text-sm text-[var(--semantic-warning)]"
                >
                  Вкажи коректну майбутню дату й час.
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditingId(null)}
                  className="hero-cta-secondary min-h-11 flex-1 text-xs"
                >
                  СКАСУВАТИ
                </button>
                <button
                  type="button"
                  disabled={saving || !title.trim()}
                  onClick={() => void save()}
                  className="hero-cta-primary min-h-11 flex-1 text-xs"
                >
                  ЗБЕРЕГТИ
                </button>
              </div>
            </div>
          )}

          {deletingId === task.id && (
            <div className="space-y-2">
              <p className="text-sm">Видалити цю дію?</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setDeletingId(null)}
                  className="hero-cta-secondary min-h-11 flex-1 text-xs"
                >
                  СКАСУВАТИ
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void remove(task.id)}
                  className="min-h-11 flex-1 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--semantic-danger)]"
                >
                  ВИДАЛИТИ
                </button>
              </div>
            </div>
          )}
        </li>
      ))}
      {error && (
        <li
          role="alert"
          className="py-2 text-sm text-[var(--semantic-warning)]"
        >
          Не вдалося зберегти зміни. Спробуй ще раз.
        </li>
      )}
    </ol>
  )
}

export function OwnDailyActions() {
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())

  const { currentData, isLoading, isError, refetch } = useGetMicroTasksQuery()
  const [createTask] = useCreateManualMicroTaskMutation()
  const [updateTask] = useUpdateMicroTaskDetailsMutation()
  const [deleteTask] = useDeleteMicroTaskMutation()
  const [title, setTitle] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [addDeadline, setAddDeadline] = useState(() => ({
    date,
    time: '23:59',
  }))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editDeadline, setEditDeadline] = useState(() => deadlineFields())
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deadlineError, setDeadlineError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const [saved, setSaved] = useState(false)
  const [refreshError, setRefreshError] = useState(false)
  const inFlight = useRef(false)

  const isOwnActionForDay = (task: MicroTask) =>
    (task.source === 'manual' ||
      task.taskKind === 'manual' ||
      task.status === 'manual') &&
    (task.activityDate
      ? task.activityDate.slice(0, 10) === date
      : task.createdAt
        ? new Intl.DateTimeFormat('sv-SE', {
            timeZone: 'Europe/Kyiv',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(task.createdAt)) === date
        : false)

  const tasks = (currentData ?? [])
    .filter(isOwnActionForDay)
    .sort(
      (left, right) =>
        (left.createdAt ?? '').localeCompare(right.createdAt ?? '') ||
        left.id.localeCompare(right.id)
    )

  const addAction = async () => {
    const value = title.trim()
    if (!value || inFlight.current) return
    let dueDate: string | undefined
    try {
      dueDate = changedDeadline(addDeadline)
    } catch {
      setDeadlineError(true)
      return
    }
    if (!dueDate) {
      setDeadlineError(true)
      return
    }

    inFlight.current = true
    setSaving(true)
    setError(false)
    setSaved(false)
    setRefreshError(false)

    try {
      const created = await createTask({
        title: value,
        date,
        dueDate,
        replaceExisting: false,
      }).unwrap()
      setTitle('')
      setAddOpen(false)
      setAddDeadline({ date, time: '23:59' })
      try {
        const refreshed = await refetch().unwrap()
        const persisted = refreshed.find((task) => task.id === created.id)
        if (!persisted || !isOwnActionForDay(persisted)) {
          setRefreshError(true)
          return
        }
        setSaved(true)
      } catch {
        setRefreshError(true)
      }
    } catch {
      setError(true)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const saveEdit = async () => {
    if (!editingId || !editTitle.trim() || inFlight.current) return
    let dueAt: string | undefined
    try {
      dueAt = changedDeadline(
        editDeadline,
        tasks.find((task) => task.id === editingId)?.dueAt
      )
    } catch {
      setDeadlineError(true)
      return
    }
    inFlight.current = true
    setSaving(true)
    setError(false)
    try {
      await updateTask({
        id: editingId,
        title: editTitle.trim(),
        description: editDescription.trim(),
        ...(dueAt ? { dueAt } : {}),
      }).unwrap()
      setEditingId(null)
    } catch {
      setError(true)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!deletingId || inFlight.current) return
    inFlight.current = true
    setSaving(true)
    setError(false)
    try {
      await deleteTask(deletingId).unwrap()
      setDeletingId(null)
    } catch {
      setError(true)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <section className="space-y-3 border-t border-[var(--border)] pt-3 text-left">
      <h3 className="text-sm font-semibold text-[rgb(var(--accent-soft-rgb))]">
        ВЛАСНІ ДІЇ НА ДЕНЬ
      </h3>
      <p className="text-xs text-[var(--text-muted)]">
        Запиши конкретні дії, які плануєш виконати сьогодні. Час за Києвом.
      </p>

      {isLoading ? (
        <p role="status" className="text-sm text-[var(--text-muted)]">
          Завантажуємо твої дії…
        </p>
      ) : isError ? (
        <button
          type="button"
          onClick={() => void refetch()}
          className="min-h-11 text-sm text-[var(--text-muted)]"
        >
          Не вдалося завантажити. Повторити
        </button>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => (
            <div key={task.id}>
              <MicroTaskCard
                compactOwn
                task={task}
                position={1}
                onComplete={() => {}}
                onEdit={() => {
                  setAddOpen(false)
                  setDeletingId(null)
                  setEditingId(task.id)
                  setEditTitle(task.title)
                  setEditDescription(task.description ?? '')
                  setEditDeadline(deadlineFields(task.dueAt))
                  setDeadlineError(false)
                  setError(false)
                }}
                onDelete={() => {
                  setAddOpen(false)
                  setEditingId(null)
                  setDeletingId(task.id)
                  setError(false)
                }}
              />
              {editingId === task.id ? (
                <div className="space-y-2 py-2">
                  <Textarea
                    aria-label="Назва дії"
                    value={editTitle}
                    disabled={saving}
                    rows={3}
                    size="sm"
                    onChange={(event) => setEditTitle(event.target.value)}
                  />
                  <Textarea
                    aria-label="Деталі дії"
                    value={editDescription}
                    disabled={saving}
                    rows={3}
                    size="sm"
                    onChange={(event) => setEditDescription(event.target.value)}
                  />
                  <TaskDeadlineFields
                    value={editDeadline}
                    onChange={(value) => {
                      setEditDeadline(value)
                      setDeadlineError(false)
                    }}
                    disabled={saving}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setEditingId(null)}
                      className="hero-cta-secondary min-h-11 flex-1 text-xs"
                    >
                      СКАСУВАТИ
                    </button>
                    <button
                      type="button"
                      disabled={saving || !editTitle.trim()}
                      onClick={() => void saveEdit()}
                      className="hero-cta-primary min-h-11 flex-1 text-xs"
                    >
                      ЗБЕРЕГТИ
                    </button>
                  </div>
                </div>
              ) : null}
              {deletingId === task.id ? (
                <div className="space-y-2 py-2">
                  <p className="text-sm">Видалити цю дію?</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setDeletingId(null)}
                      className="hero-cta-secondary min-h-11 flex-1 text-xs"
                    >
                      СКАСУВАТИ
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void remove()}
                      className="min-h-11 flex-1 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--semantic-danger)]"
                    >
                      ВИДАЛИТИ
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {!addOpen ? (
        <button
          type="button"
          onClick={() => {
            setEditingId(null)
            setDeletingId(null)
            setDeadlineError(false)
            setAddOpen(true)
          }}
          className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-dashed border-[var(--border-strong)] px-3 text-left text-sm text-[var(--text-secondary)]"
        >
          <Plus
            className="h-5 w-5 text-[rgb(var(--accent-soft-rgb))]"
            aria-hidden="true"
          />
          Запиши свою дію…
        </button>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault()
            void addAction()
          }}
        >
          <Textarea
            aria-label="Власна дія на день"
            placeholder="Запиши свою дію…"
            value={title}
            disabled={saving}
            rows={3}
            size="sm"
            onChange={(event) => setTitle(event.target.value)}
          />
          <TaskDeadlineFields
            value={addDeadline}
            onChange={(value) => {
              setAddDeadline(value)
              setDeadlineError(false)
            }}
            disabled={saving}
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => setAddOpen(false)}
            className="hero-cta-secondary min-h-11 w-full text-sm"
          >
            СКАСУВАТИ
          </button>
          <button
            type="submit"
            disabled={saving || !title.trim() || isLoading || isError}
            className="hero-cta-secondary min-h-11 w-full text-sm"
          >
            {saving ? 'ЗБЕРІГАЄМО…' : '+ ДОДАТИ ТА ЗБЕРЕГТИ'}
          </button>
        </form>
      )}

      {deadlineError && (
        <p role="alert" className="text-sm text-[var(--semantic-warning)]">
          Вкажи коректну майбутню дату й час.
        </p>
      )}

      {saved && !refreshError && (
        <p
          role="status"
          className="text-center text-xs text-[var(--semantic-success)]"
        >
          Дію збережено
        </p>
      )}

      {refreshError && (
        <button
          type="button"
          onClick={() =>
            void refetch()
              .unwrap()
              .then(() => setRefreshError(false))
              .catch(() => setRefreshError(true))
          }
          className="min-h-11 text-sm text-[var(--semantic-warning)]"
        >
          Запис прийнято сервером, але не знайдено у списку. Оновити
        </button>
      )}

      {error && (
        <p role="alert" className="text-sm text-[var(--semantic-warning)]">
          Не вдалося зберегти дію. Спробуй ще раз.
        </p>
      )}
    </section>
  )
}
