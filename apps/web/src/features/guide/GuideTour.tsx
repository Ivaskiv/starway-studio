import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'

import { TOUR_EXCURSION, TOUR_STEPS, TOUR_TEXT } from './content/tourContent'
import { closeTour, foldTour, moveTour, startTour, takeAutoOffer, useGuideStore } from './guideStore'
import { isQuietStartScreen, resolveTourSave, shouldAutoOpenTour, type TourAction } from './guideTourState'
import { useGetGuideProgressQuery, useSaveGuideProgressMutation } from './services/guide.api'
import { useGuideSpeech } from './useGuideSpeech'
import { placeBubble, useSpotlight } from './useSpotlight'
import VegaMark from './VegaMark'

const AUTO_OPEN_DELAY_MS = 700
const SECONDARY_BUTTON = 'min-h-11 rounded-2xl border border-[var(--border)] px-4 text-sm text-[var(--text-secondary)]'

interface GuideTourProps {
  autoOpen?: boolean
  /** Turns a step route into the one this person may open. */
  resolveRoute: (route: string) => string
}

/** Live tour: opens the real screen of every step, lights the place and explains it in a bubble. */
export default function GuideTour({ autoOpen: allowAutoOpen = true, resolveRoute }: GuideTourProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { tour } = useGuideStore()
  const { data, isSuccess } = useGetGuideProgressQuery()
  const [save] = useSaveGuideProgressMutation()
  const { canSpeak, speaking, speak, stop } = useGuideSpeech()
  const current = data?.items.find(item => item.excursion === TOUR_EXCURSION)?.state
  const autoOpen = allowAutoOpen && shouldAutoOpenTour(isSuccess, current) && isQuietStartScreen(location.pathname, location.search)

  const item = tour ? TOUR_STEPS.find(step => step.id === tour.steps[tour.index]) ?? null : null
  const stepId = item?.id
  const isFolded = tour?.folded === true
  const isFull = tour?.full === true
  const isLast = tour ? tour.index === tour.steps.length - 1 : false
  const rect = useSpotlight(item?.at ?? NO_TARGET, Boolean(item) && !isFolded)
  const bubbleRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const [top, setTop] = useState<number | null>(null)

  const persist = useCallback((action: TourAction, step: number) => {
    const next = resolveTourSave(current, action, step)
    if (next) void save({ excursion: TOUR_EXCURSION, ...next })
  }, [current, save])

  useEffect(() => {
    if (!autoOpen) return undefined
    const timer = window.setTimeout(() => {
      if (!takeAutoOffer()) return
      startTour()
      persist('open', 0)
    }, AUTO_OPEN_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [autoOpen, persist])

  // Opens the screen once per step: afterwards the person is free to move.
  const openedStep = useRef<string | null>(null)
  useEffect(() => {
    if (!item) { openedStep.current = null; return }
    if (openedStep.current === item.id) return
    openedStep.current = item.id
    const target = resolveRoute(item.route)
    if (`${location.pathname}${location.search}` !== target) navigate(target)
  }, [item, location.pathname, location.search, navigate, resolveRoute])

  useLayoutEffect(() => {
    const place = () => setTop(placeBubble(rect, bubbleRef.current?.offsetHeight ?? 0, window.innerHeight))
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [rect, stepId, isFolded])

  const close = useCallback((action: 'skip' | 'finish') => {
    stop()
    if (tour?.full) persist(action, tour.index)
    closeTour()
  }, [persist, stop, tour])

  const go = (delta: 1 | -1) => {
    if (!tour) return
    stop()
    persist(delta === 1 ? 'next' : 'back', tour.index + delta)
    moveTour(delta)
  }

  useEffect(() => {
    if (!stepId || isFolded) return undefined
    nextRef.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close('skip') }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close, isFolded, stepId])

  if (!item || !tour || typeof document === 'undefined') return null

  if (isFolded) {
    return createPortal(
      <button
        type="button"
        aria-label={TOUR_TEXT.unfold}
        onClick={() => foldTour(false)}
        className="fixed bottom-28 left-4 z-[1000] flex min-h-12 items-center gap-2 rounded-full border border-[rgba(var(--accent-soft-rgb),0.7)] bg-[var(--surface)] py-1 pl-2 pr-4 text-sm font-semibold text-[var(--text-primary)] shadow-lg"
      >
        <VegaMark size={36} />
        {TOUR_TEXT.counter(tour.index + 1, tour.steps.length)}
      </button>,
      document.body,
    )
  }

  return createPortal(
    <div className="fixed inset-0 z-[1000]">
      {/* A whole tour keeps taps to itself; a single hint steps aside at the first tap. */}
      <div className={`absolute inset-0 ${rect ? '' : 'bg-black/70'}`} data-guide-tour-backdrop onClick={isFull ? undefined : () => close('finish')} />
      {rect ? (
        <div
          aria-hidden="true"
          data-guide-spotlight
          className="pointer-events-none absolute rounded-2xl border-2 border-[rgb(var(--accent-soft-rgb))] shadow-[0_0_0_9999px_rgba(0,0,0,0.7)] transition-all duration-200 motion-reduce:transition-none"
          style={rect}
        />
      ) : null}
      <div
        ref={bubbleRef}
        role="dialog"
        aria-modal="true"
        aria-label={item.title}
        data-guide-tour-step={item.id}
        className="absolute inset-x-3 mx-auto max-h-[80dvh] max-w-sm space-y-3 overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
        style={{ top: top ?? undefined, visibility: top === null ? 'hidden' : undefined }}
      >
        <div className="flex items-center gap-3">
          <VegaMark size={44} className="flex-none" />
          <h3 className="min-w-0 flex-1 text-lg font-medium text-[var(--text-primary)]">{item.title}</h3>
          {isFull ? <span className="flex-none text-xs tabular-nums text-[var(--text-muted)]">{TOUR_TEXT.counter(tour.index + 1, tour.steps.length)}</span> : null}
        </div>
        <div aria-live="polite" className="space-y-2">
          {item.lines.map(text => (
            <p key={text} className="text-sm leading-relaxed text-[var(--text-secondary)]">{text}</p>
          ))}
        </div>
        {isFull ? (
          <div className="flex flex-wrap gap-x-4 text-xs font-semibold text-[rgb(var(--accent-soft-rgb))]">
            {canSpeak ? (
              <button type="button" onClick={() => (speaking ? stop() : speak(`${item.title}. ${item.lines.join(' ')}`))} className="min-h-11">
                {speaking ? TOUR_TEXT.speakStop : TOUR_TEXT.speak}
              </button>
            ) : null}
            {tour.index > 0 && !isLast ? (
              <>
                <button type="button" onClick={() => { stop(); foldTour(true) }} className="min-h-11">{TOUR_TEXT.fold}</button>
                <button type="button" onClick={() => close('skip')} className="ml-auto min-h-11 text-[var(--text-muted)]">{TOUR_TEXT.skip}</button>
              </>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          {isFull ? (
            <button type="button" onClick={() => (tour.index === 0 ? close('skip') : go(-1))} className={SECONDARY_BUTTON}>
              {tour.index === 0 ? TOUR_TEXT.skip : TOUR_TEXT.back}
            </button>
          ) : null}
          <button
            ref={nextRef}
            type="button"
            onClick={() => (isLast ? close('finish') : go(1))}
            className="hero-cta-primary min-h-11 flex-1 rounded-2xl text-sm font-semibold"
          >
            {isLast ? TOUR_TEXT.done : tour.index === 0 ? TOUR_TEXT.start : TOUR_TEXT.next}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

const NO_TARGET: readonly string[] = []
