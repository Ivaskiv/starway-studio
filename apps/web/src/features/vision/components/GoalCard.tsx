// components/GoalCard.tsx
import { useUpdateGoalProgressMutation } from "@/features/web-map/services/web-map.api"
import type { WebMapGoal } from "@/features/web-map/services/web-map.api"
import { Button, Slider } from "@/ui"
import { useState } from "react"
import { displayWebMapText } from '@/features/vision/utils/webMap.utils'
import { ChevronRight } from 'lucide-react'

type GoalCardProps = {
  goal: WebMapGoal
  expanded: boolean
  onToggle: () => void
  compact?: boolean
  position?: number
}

const clampProgress = (value: number) => Math.max(0, Math.min(100, Math.round(value)))

const getNextGoalStatus = (
  progress: number,
  currentStatus: WebMapGoal['status'],
): WebMapGoal['status'] => {
  if (progress >= 100) return 'completed'
  if (progress >= 70) return 'on_track'
  if (progress > 0 && currentStatus === 'behind') return 'behind'
  return 'active'
}

export function GoalCard({ goal, expanded, onToggle, compact = false, position }: GoalCardProps) {
  const [progress, setProgress] = useState(goal.progress)
  const [update, { isLoading = false, isError = false, isSuccess = false } = {}] = useUpdateGoalProgressMutation()
  const normalizedProgress = clampProgress(progress)
  const isDirty = normalizedProgress !== clampProgress(goal.progress)

  const handleSave = async () => {
    if (!isDirty || isLoading) return
    try {
      const savedGoal = await update({
        id: goal.id,
        progress: normalizedProgress,
        status: getNextGoalStatus(normalizedProgress, goal.status),
      }).unwrap()
      setProgress(savedGoal.progress)
    } catch {
      // Mutation state renders the recoverable save error.
    }
  }

  return (
    <div className={compact ? 'min-w-0 rounded-2xl border border-blue-400/25 bg-[#0c2037] px-3 py-1 text-[var(--text-primary)]' : 'card'}>
      <button type="button" onClick={onToggle} aria-expanded={expanded} className={compact ? 'flex min-h-11 w-full items-center gap-2 text-left' : 'min-h-11 w-full text-left'}>
        {compact ? <>{position !== undefined && <span aria-label={`Ціль ${position}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-base font-semibold text-white">{position}</span>}<span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{displayWebMapText(goal.title, goal.sphere)}</span><progress className="miniapp-progressbar mt-1" max={100} value={clampProgress(progress)} aria-label={`Прогрес цілі ${displayWebMapText(goal.title, goal.sphere)}`} /></span><span className="shrink-0 text-xs text-[var(--text-secondary)]">{progress}%</span><ChevronRight aria-hidden="true" className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] ${expanded ? 'rotate-90' : ''}`} /></> : <>{displayWebMapText(goal.title, goal.sphere)} — {progress}%</>}
      </button>

      {expanded && (
        <>
          <p className={compact ? 'mt-2 whitespace-pre-wrap break-words text-sm leading-5 text-[var(--text-secondary)]' : undefined}>{goal.description ? displayWebMapText(goal.description, goal.sphere) : goal.description}</p>
          {compact && goal.actions.length > 0 && <ul className="my-2 list-inside list-disc space-y-1 text-sm text-[var(--text-secondary)]">{goal.actions.map((action, index) => <li key={index} className="break-words">{action}</li>)}</ul>}

          <Slider
            value={normalizedProgress}
            min={0}
            max={100}
            step={1}
            label="Прогрес цілі, %"
            aria-label={`Прогрес цілі ${displayWebMapText(goal.title, goal.sphere)} у відсотках`}
            onValueChange={setProgress}
          />

          <Button
            className={compact ? '!min-h-11 !rounded-lg !shadow-none' : undefined}
            disabled={!isDirty}
            loading={isLoading}
            loadingText="ЗБЕРЕЖЕННЯ…"
            onClick={() => void handleSave()}
          >
            ЗБЕРЕГТИ
          </Button>
          {isSuccess && !isDirty && <p role="status" className="mt-2 text-sm text-emerald-300">Прогрес збережено.</p>}
          {isError && <p role="alert" className="mt-2 text-sm text-rose-300">Не вдалося зберегти прогрес. Спробуй ще раз.</p>}
        </>
      )}
    </div>
  )
}
