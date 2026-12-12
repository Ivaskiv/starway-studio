import { useEffect, useRef, useState } from 'react'
import { api } from '@/services/api'
import { Button } from '@/ui'
import SessionSuccess from '@/features/daily-cycle/components/session/SessionSuccess'
import type { DayAnalysis } from '@/features/daily-cycle/types/daily.types'
import type { MicroTask } from '@/features/microTask/types/types'

const retryApi = api.injectEndpoints({
  endpoints: builder => ({
    retryMorningMicrotasks: builder.mutation<{ result: 'completed' | 'already_existing' | 'failed' }, string>({
      query: entryId => ({ url: `/daily/entry/${encodeURIComponent(entryId)}/microtasks/retry`, method: 'POST', timeout: 60000 }),
    }),
  }),
})

type DailyCycleCompletionStateProps = {
  session: 'morning' | 'evening'
  embedded: boolean
  tasks: MicroTask[]
  analysis: DayAnalysis | null
  onFinishDay: () => void
  onFinalizeEvening: () => void
  eveningAnalysisPending: boolean
  entryId?: string | null
  tasksError?: boolean
  refetchTasks?: () => Promise<MicroTask[]>
}

export function DailyCycleCompletionState({
  session,
  embedded,
  tasks,
  analysis,
  onFinishDay,
  onFinalizeEvening,
  eveningAnalysisPending,
  entryId,
  tasksError = false,
  refetchTasks,
}: DailyCycleCompletionStateProps) {
  if (session === 'morning' && entryId && refetchTasks) {
    return <MorningCompletion embedded={embedded} tasks={tasks} entryId={entryId} tasksError={tasksError} refetchTasks={refetchTasks} onFinishDay={onFinishDay} />
  }

  if (session === 'evening' && eveningAnalysisPending) {
    return (
      <SessionSuccess
        session="evening"
        embedded={embedded}
        stage="analysis"
        analysis={analysis}
        onFinishDay={() => {
          void onFinalizeEvening()
        }}
      />
    )
  }

  return (
    <SessionSuccess
      session={session}
      tasks={tasks}
      embedded={embedded}
      analysis={session === 'evening' ? analysis : null}
      onFinishDay={() => {
        void onFinishDay()
      }}
    />
  )
}

function MorningCompletion({ embedded, tasks, entryId, tasksError, refetchTasks, onFinishDay }: {
  embedded: boolean
  tasks: MicroTask[]
  entryId: string
  tasksError: boolean
  refetchTasks: () => Promise<MicroTask[]>
  onFinishDay: () => void
}) {
  const [timedOut, setTimedOut] = useState(false)
  const [error, setError] = useState(false)
  const inFlight = useRef(false)
  const [pending, setPending] = useState(false)
  const [retry] = retryApi.useRetryMorningMicrotasksMutation()

  useEffect(() => {
    setTimedOut(false)
    setError(false)
    if (tasks.length > 0) return
    const timer = window.setTimeout(() => setTimedOut(true), 24000)
    return () => window.clearTimeout(timer)
  }, [entryId, tasks.length])

  const handleRetry = async () => {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setError(false)
    try {
      const result = await retry(entryId).unwrap()
      if (result.result !== 'completed' && result.result !== 'already_existing') throw new Error('Generation failed')
      let timer: number | undefined
      const refreshed = await Promise.race([
        refetchTasks(),
        new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new Error('Task refresh timed out')), 15000) }),
      ]).finally(() => window.clearTimeout(timer))
      if (!refreshed.some(task => task.generatedFromEntryId === entryId)) throw new Error('Tasks not found')
    } catch {
      setError(true)
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  if (tasks.length > 0 || (!timedOut && !tasksError)) {
    return <SessionSuccess session="morning" embedded={embedded} tasks={tasks} onFinishDay={onFinishDay} />
  }

  const card = (
    <div className="mx-auto w-full max-w-4xl rounded-[28px] border border-white/10 bg-[rgba(7,10,21,0.92)] px-5 py-8 text-center">
      <h2 className="text-2xl font-semibold text-white">Ранкова сесія збережена</h2>
      <p className="mt-2 text-sm text-white/65">{error ? 'Не вдалося створити або завантажити мікрозавдання. Спробуй ще раз.' : 'Не вдалося завантажити мікрозавдання.'}</p>
      <div className="mt-5">
        <Button onClick={() => { void handleRetry() }} disabled={pending} size="lg" variant="solid">
          ПОВТОРИТИ СТВОРЕННЯ ЗАВДАНЬ
        </Button>
      </div>
    </div>
  )
  return embedded ? card : <div className="fixed inset-0 z-40 overflow-y-auto bg-black/70 px-4 py-6">{card}</div>
}
