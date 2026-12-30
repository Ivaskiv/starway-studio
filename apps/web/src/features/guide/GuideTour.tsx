import { useCallback, useEffect, useState } from 'react'

import { BaseModal } from '@/features/modals/BaseModal'

import { TOUR_EXCURSION, TOUR_STEPS, TOUR_TEXT } from './content/tourContent'
import VegaMark from './VegaMark'
import { useGuideSpeech } from './useGuideSpeech'
import { GUIDE_TOUR_OPEN_EVENT, resolveTourSave, shouldAutoOpenTour, type TourAction } from './guideTourState'
import { useGetGuideProgressQuery, useSaveGuideProgressMutation } from './services/guide.api'

const AUTO_OPEN_DELAY_MS = 700

/** Mini App tour in a centered modal: opens once by itself, can be skipped and started again from the Profile. */
export default function GuideTour({ autoOpen: allowAutoOpen = true }: { autoOpen?: boolean }) {
  const { data, isSuccess } = useGetGuideProgressQuery()
  const [save] = useSaveGuideProgressMutation()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)
  const { canSpeak, speaking, speak, stop } = useGuideSpeech()
  const current = data?.items.find(item => item.excursion === TOUR_EXCURSION)?.state
  const autoOpen = allowAutoOpen && shouldAutoOpenTour(isSuccess, current)

  const persist = useCallback((action: TourAction, nextStep: number) => {
    const next = resolveTourSave(current, action, nextStep)
    if (next) void save({ excursion: TOUR_EXCURSION, ...next })
  }, [current, save])

  const start = useCallback(() => {
    setStep(0)
    setOpen(true)
    persist('open', 0)
  }, [persist])

  useEffect(() => {
    if (!autoOpen) return undefined
    const timer = window.setTimeout(start, AUTO_OPEN_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [autoOpen, start])

  useEffect(() => {
    window.addEventListener(GUIDE_TOUR_OPEN_EVENT, start)
    return () => window.removeEventListener(GUIDE_TOUR_OPEN_EVENT, start)
  }, [start])

  const isLast = step === TOUR_STEPS.length - 1
  const item = TOUR_STEPS[step]

  const close = (action: 'skip' | 'finish') => {
    stop()
    persist(action, step)
    setOpen(false)
  }
  const go = (delta: 1 | -1) => {
    stop()
    const nextStep = step + delta
    setStep(nextStep)
    persist(delta === 1 ? 'next' : 'back', nextStep)
  }

  return (
    <BaseModal
      isOpen={open}
      onClose={() => close('skip')}
      fitVisualViewport
      containerClassName="z-[1000] items-center justify-center p-4"
      panelClassName="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
    >
      <div className="space-y-3 text-left" role="dialog" aria-label={item.title} data-guide-tour-step={item.id}>
        <div className="flex gap-1.5" aria-hidden="true">
          {TOUR_STEPS.map((tourStep, index) => (
            <span key={tourStep.id} className={`h-1 flex-1 rounded-full ${index <= step ? 'bg-[rgb(var(--accent-soft-rgb))]' : 'bg-white/10'}`} />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <VegaMark size={48} className="flex-none" />
          <h3 className="text-lg font-medium text-[var(--text-primary)]">{item.title}</h3>
        </div>
        {item.lines.map(text => (
          <p key={text} className="text-sm leading-relaxed text-[var(--text-secondary)]">{text}</p>
        ))}
        {canSpeak ? (
          <button
            type="button"
            onClick={() => (speaking ? stop() : speak(`${item.title}. ${item.lines.join(' ')}`))}
            className="min-h-11 rounded-xl border border-[rgba(var(--accent-soft-rgb),0.34)] px-3 text-xs font-semibold text-[rgb(var(--accent-soft-rgb))]"
          >
            {speaking ? TOUR_TEXT.speakStop : TOUR_TEXT.speak}
          </button>
        ) : null}
        <div className="flex items-center gap-2 pt-2">
          {step === 0 ? (
            <button type="button" onClick={() => close('skip')} className="rounded-2xl border border-[var(--border)] px-4 py-3 text-sm text-[var(--text-secondary)]">
              {TOUR_TEXT.skip}
            </button>
          ) : (
            <button type="button" onClick={() => go(-1)} className="rounded-2xl border border-[var(--border)] px-4 py-3 text-sm text-[var(--text-secondary)]">
              {TOUR_TEXT.back}
            </button>
          )}
          <button
            type="button"
            onClick={() => (isLast ? close('finish') : go(1))}
            className="hero-cta-primary flex-1 rounded-2xl py-3 text-sm font-semibold"
          >
            {isLast ? TOUR_TEXT.done : TOUR_TEXT.next}
          </button>
        </div>
      </div>
    </BaseModal>
  )
}
