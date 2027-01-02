import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Check, ChevronRight, X } from 'lucide-react'

import { BaseModal } from '@/features/modals/BaseModal'

import { ASSISTANT_TEXT, GUIDE_NAME, GUIDE_QUESTIONS, TOUR_EXCURSION, TOUR_STEPS } from '../content/tourContent'
import { setGuidePanelOpen, showGuideStep, startTour, useGuideStore } from '../guideStore'
import { useGetGuideProgressQuery } from '../services/guide.api'
import VegaMark from '../VegaMark'
import { getFirstSteps, getGuideNotes, type GuideTarget } from './guideRules'
import { useGuideFacts } from './useGuideFacts'

/** The chat already has the guide at its top, and its input needs the whole bottom of the screen. */
const HIDDEN_ON = '/miniapp/mentor'
const LAST_STEP = TOUR_STEPS[TOUR_STEPS.length - 1].id

const ROW = 'flex min-h-14 w-full items-center gap-3 rounded-2xl border border-[var(--border)] bg-white/[0.03] px-4 py-3 text-left'
const HEADING = 'text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]'

/** One round button of the guide: what matters now, first steps, answers about the app. */
export default function GuideAssistant({ resolveRoute }: { resolveRoute: (route: string) => string }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { tour, panelOpen } = useGuideStore()
  const { facts, isLoading, refetch } = useGuideFacts()
  const { data: progress } = useGetGuideProgressQuery()

  useEffect(() => () => setGuidePanelOpen(false), [])

  const notes = facts ? getGuideNotes(facts) : []
  const steps = facts ? getFirstSteps(facts) : []
  const doneCount = steps.filter(step => step.done).length
  const nextStep = steps.find(step => !step.done)
  const saved = progress?.items.find(item => item.excursion === TOUR_EXCURSION)
  const resumeStep = saved && saved.state !== 'DONE' && saved.step > 0 && saved.step < TOUR_STEPS.length - 1 ? saved.step : 0
  // During the tour the button appears only for the step that tells about it.
  const isLauncherVisible = pathname !== HIDDEN_ON && (!tour || tour.steps[tour.index] === LAST_STEP)

  const open = () => {
    refetch()
    setGuidePanelOpen(true)
  }
  const go = (target: GuideTarget) => {
    if ('step' in target) { showGuideStep(target.step); return }
    setGuidePanelOpen(false)
    navigate(resolveRoute(target.route))
  }

  return (
    <>
      {isLauncherVisible ? (
        <button
          type="button"
          data-guide="launcher"
          aria-haspopup="dialog"
          aria-label={notes.length ? `${ASSISTANT_TEXT.open}. ${ASSISTANT_TEXT.badge(notes.length)}` : ASSISTANT_TEXT.open}
          onClick={open}
          className="fixed bottom-28 left-4 z-[65] flex h-14 w-14 items-center justify-center rounded-full border border-[rgba(var(--accent-soft-rgb),0.7)] bg-[var(--surface)] shadow-lg"
        >
          <VegaMark size={44} />
          {notes.length ? (
            <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-[rgb(var(--accent-soft-rgb))] px-1 text-xs font-bold text-[var(--on-accent)]">{notes.length}</span>
          ) : null}
        </button>
      ) : null}
      <BaseModal
        isOpen={panelOpen}
        onClose={() => setGuidePanelOpen(false)}
        fitVisualViewport
        containerClassName="z-[1000] items-center justify-center p-4"
        panelClassName="max-h-[88dvh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
      >
        <div role="dialog" aria-modal="true" aria-label={GUIDE_NAME} className="space-y-5 text-left">
          <header className="flex items-center gap-3">
            <VegaMark size={44} className="flex-none" />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-medium text-[var(--text-primary)]">{GUIDE_NAME}</h2>
              <p className="text-xs text-[var(--text-secondary)]">{ASSISTANT_TEXT.subtitle}</p>
            </div>
            <button type="button" aria-label={ASSISTANT_TEXT.close} onClick={() => setGuidePanelOpen(false)} className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-[var(--border)] text-[var(--text-primary)]">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>

          <section className="space-y-2" data-guide-notes>
            <h3 className={HEADING}>{ASSISTANT_TEXT.nowTitle}</h3>
            {facts ? (notes.length ? notes.map(note => (
              <button key={note.id} type="button" onClick={() => go(note.target)} className={ROW}>
                <span className="min-w-0 flex-1 text-sm text-[var(--text-primary)]">{note.text}</span>
                <ChevronRight className="h-5 w-5 flex-none text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
              </button>
            )) : <p className="text-sm text-[var(--text-secondary)]">{ASSISTANT_TEXT.nowEmpty}</p>) : isLoading ? (
              <p role="status" className="text-sm text-[var(--text-secondary)]">{ASSISTANT_TEXT.loading}</p>
            ) : (
              <div role="alert" className="text-sm text-[var(--text-secondary)]">
                <p>{ASSISTANT_TEXT.failed}</p>
                <button type="button" onClick={refetch} className="min-h-11 font-semibold text-[rgb(var(--accent-soft-rgb))]">{ASSISTANT_TEXT.retry}</button>
              </div>
            )}
          </section>

          {nextStep ? (
            <section className="space-y-2" data-guide-first-steps>
              <h3 className={`${HEADING} flex justify-between`}><span>{ASSISTANT_TEXT.stepsTitle}</span><span className="tabular-nums">{doneCount} / {steps.length}</span></h3>
              <ol className="space-y-1">
                {steps.map((step, index) => (
                  <li key={step.id} className="flex min-h-9 items-center gap-3 text-sm">
                    <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-semibold ${step.done ? 'bg-[var(--semantic-success)] text-[var(--bg-primary)]' : 'border border-[var(--border)] text-[var(--text-muted)]'}`}>
                      {step.done ? <Check className="h-4 w-4" aria-label="Виконано" /> : index + 1}
                    </span>
                    <span className={step.done ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'}>{step.title}</span>
                  </li>
                ))}
              </ol>
              <div className="rounded-2xl border border-[var(--border)] p-3">
                <p className="text-sm text-[var(--text-secondary)]">{nextStep.text}</p>
                <button type="button" onClick={() => go(nextStep.target)} className="hero-cta-primary mt-3 min-h-11 w-full rounded-2xl text-sm font-semibold">{ASSISTANT_TEXT.go}: {nextStep.title}</button>
              </div>
            </section>
          ) : null}

          <section className="space-y-2">
            <h3 className={HEADING}>{ASSISTANT_TEXT.questionsTitle}</h3>
            {GUIDE_QUESTIONS.map(item => (
              <details key={item.id} className="rounded-2xl border border-[var(--border)] px-4">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm text-[var(--text-primary)]">{item.question}</summary>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{item.answer}</p>
                <button type="button" onClick={() => showGuideStep(item.step)} className="min-h-11 text-sm font-semibold text-[rgb(var(--accent-soft-rgb))]">{ASSISTANT_TEXT.show}</button>
              </details>
            ))}
          </section>

          <div className="grid gap-2">
            <button type="button" onClick={() => startTour(resumeStep)} className="min-h-11 rounded-2xl border border-[var(--border)] text-sm font-semibold text-[var(--text-primary)]">
              {resumeStep ? ASSISTANT_TEXT.tourResume(resumeStep + 1) : ASSISTANT_TEXT.tour}
            </button>
            <button type="button" onClick={() => go({ route: '/miniapp/mentor' })} className="min-h-11 rounded-2xl border border-[var(--border)] text-sm font-semibold text-[var(--text-primary)]">{ASSISTANT_TEXT.coach}</button>
          </div>
        </div>
      </BaseModal>
    </>
  )
}
