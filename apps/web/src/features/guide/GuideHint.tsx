import { useCallback } from 'react'

import InfoDot from '@/features/gamification/components/InfoDot'

import { resolveGuideHintSave } from './guideHintState'
import { useGetGuideProgressQuery, useSaveGuideProgressMutation } from './services/guide.api'

interface GuideHintProps {
  /** Stable key of the excursion this hint belongs to, e.g. `path`. */
  excursion: string
  title: string
  lines: readonly string[]
  rows?: ReadonlyArray<readonly [string, string]>
}

/** Tap-to-open hint: opens in a centered modal, closes with «Зрозуміло», stays on screen and can be opened again. */
export default function GuideHint({ excursion, title, lines, rows }: GuideHintProps) {
  const { data } = useGetGuideProgressQuery()
  const [save] = useSaveGuideProgressMutation()
  const current = data?.items.find(item => item.excursion === excursion)?.state

  const handleOpenChange = useCallback((open: boolean) => {
    const next = resolveGuideHintSave(current, open)
    if (next) void save({ excursion, state: next })
  }, [current, excursion, save])

  return <InfoDot title={title} lines={lines} rows={rows} onOpenChange={handleOpenChange} />
}
