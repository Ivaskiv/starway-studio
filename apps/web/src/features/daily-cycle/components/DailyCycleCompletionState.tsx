import { useRef, useState } from 'react'
import { useRetryMorningMicrotasksMutation } from '@/features/daily-cycle/services/daily.api'
import SessionSuccess from '@/features/daily-cycle/components/session/SessionSuccess'
import type { DayAnalysis } from '@/features/daily-cycle/types/daily.types'
import type { MicroTask } from '@/features/microTask/types/types'

type DailyCycleCompletionStateProps = {
  session: 'morning' | 'evening'
  embedded: boolean
  tasks: MicroTask[]
  taskCapacityReached?: boolean
  analysis: DayAnalysis | null
  onFinishDay: () => void
  onFinalizeEvening: () => void
  eveningAnalysisPending: boolean
  entryId?: string | null
  tasksError?: boolean
  tasksLoading?: boolean
  refetchTasks?: () => Promise<MicroTask[]>
  onGoToTasks?: () => void
  onGoToEvening?: () => void
  onReturnToJournal?: () => void
}

export function DailyCycleCompletionState({
  session,
  embedded,
  tasks,
  taskCapacityReached = false,
  analysis,
  onFinishDay,
  onFinalizeEvening,
  eveningAnalysisPending,
  entryId,
  tasksError = false,
  tasksLoading = false,
  refetchTasks,
  onGoToTasks,
  onGoToEvening,
  onReturnToJournal,
}: DailyCycleCompletionStateProps) {
  if (session === 'morning' && entryId && refetchTasks) {
    return <MorningCompletion embedded={embedded} tasks={tasks} taskCapacityReached={taskCapacityReached} entryId={entryId} tasksError={tasksError} tasksLoading={tasksLoading} refetchTasks={refetchTasks} onFinishDay={onFinishDay} onGoToTasks={onGoToTasks} onGoToEvening={onGoToEvening} onReturnToJournal={onReturnToJournal} />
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
      onGoToTasks={onGoToTasks}
      onGoToEvening={onGoToEvening}
      onReturnToJournal={onReturnToJournal}
      embedded={embedded}
      analysis={session === 'evening' ? analysis : null}
      onFinishDay={() => {
        void onFinishDay()
      }}
    />
  )
}

function MorningCompletion({ embedded, tasks, taskCapacityReached, entryId, tasksError, tasksLoading, refetchTasks, onFinishDay, onGoToTasks, onGoToEvening, onReturnToJournal }: {
  embedded: boolean
  tasks: MicroTask[]
  taskCapacityReached: boolean
  entryId: string
  tasksError: boolean
  tasksLoading: boolean
  refetchTasks: () => Promise<MicroTask[]>
  onFinishDay: () => void
  onGoToTasks?: () => void
  onGoToEvening?: () => void
  onReturnToJournal?: () => void
}) {
  const [error, setError] = useState(false)
  const inFlight = useRef(false)
  const [pending, setPending] = useState(false)
  const [retry] = useRetryMorningMicrotasksMutation()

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
      const activeAutoTasks = refreshed.filter(task => task.taskKind !== 'manual' && task.source !== 'manual' && task.status === 'PENDING' && (!task.dueAt || new Date(task.dueAt).getTime() >= Date.now()))
      if (!refreshed.some(task => task.generatedFromEntryId === entryId) && activeAutoTasks.length < 2) throw new Error('Tasks not found')
    } catch {
      setError(true)
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <SessionSuccess session="morning" embedded={embedded} tasks={tasks} taskCapacityReached={taskCapacityReached} onFinishDay={onFinishDay}
      onGoToTasks={onGoToTasks} onGoToEvening={onGoToEvening} onReturnToJournal={onReturnToJournal}
      tasksLoading={tasksLoading} tasksUnavailable={tasksError} generationPending={pending} generationError={error}
      onSuggestActions={() => { void handleRetry() }} onRetryTasks={() => { void refetchTasks().catch(() => undefined) }} />
  )
}
