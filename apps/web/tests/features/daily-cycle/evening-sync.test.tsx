// @vitest-environment jsdom
import { act, createElement, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { useDailyCycleFlowSync } from '@/features/daily-cycle/helpers/useDailyCycleFlowSync'

const noOp = vi.fn()
const defaultStep = { step: 'evening', resumeFrom: 0 }
const questions: any[] = []
function Harness({ serverAnswers, entryId = 'entry' }: { serverAnswers: Record<string, string> | null; entryId?: string | null }) {
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState(false)
  const lastSyncedSessionRef = useRef<string | null>(null)
  const sessionSyncKeyRef = useRef<string | null>(null)
  useDailyCycleFlowSync({ submitted, session: 'evening', todayGeneratedTasksCount: 0, dateKey: '2026-11-21', refetchMicroTasks: noOp, refetchTodayEntry: noOp, setMicrotaskGenerationState: noOp, shouldRedirectCompletedRecoveryMorning: false, recoveryMode: false, sessionAlreadyCompleted: false, morningAnswersCount: 0, morningHasGeneratedTasks: false, sessionCompletedAt: null, embedded: true, navigate: noOp as any, answers: {}, step: 4, eveningAnalysisPending: pending, recoveryEntryId: null, sessionEntryId: entryId, sessionFinalizedAt: null, sessionFinalizedSession: null, isRecoverableDate: false, isHistoricalLockedDate: false, hasEveningSession: true, hasMorningSession: true, setSubmitted, setValidationMessage: noOp, setAnswers: noOp, setStep: noOp, setQuestionSnapshot: noOp, morningQuestionSeed: questions, sessionAnswersFromContent: serverAnswers, userId: 'owner', resumeFromUrl: false, sessionResumeIndex: 4, questionSnapshotLength: 0, questions, lastSyncedSessionRef, cycleStateActiveStep: defaultStep, cycleStateHasUnfinishedYesterday: false, setRecoveryDateKey: noOp, setEveningAnalysisPending: setPending, sendSessionHandoff: noOp as any, telegramBotActive: false, sessionSyncKeyRef })
  return <><button onClick={() => { setPending(true); setSubmitted(true) }}>submit</button><output>{String(submitted)}:{String(pending)}</output></>
}

describe('evening state synchronization', () => {
  it('does not dismiss submitted analysis when the server returns a fresh unfinished entry', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(createElement(Harness, { serverAnswers: null })))
    await act(async () => container.querySelector('button')!.click())
    expect(container.querySelector('output')!.textContent).toBe('true:true')
    await act(async () => root.render(createElement(Harness, { serverAnswers: { win: 'saved' } })))
    expect(container.querySelector('output')!.textContent).toBe('true:true')
    await act(async () => root.unmount())
  })
  it('restores analysis only when all five evening answers are present', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(createElement(Harness, { serverAnswers: { energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd', win: 'e' } })))
    expect(container.querySelector('output')!.textContent).toBe('true:true')
    await act(async () => root.unmount())
    const second = createRoot(container)
    await act(async () => second.render(createElement(Harness, { serverAnswers: { energy_in: 'a' } })))
    expect(container.querySelector('output')!.textContent).toBe('false:true')
    await act(async () => second.unmount())
  })
  it('restores analysis when the saved entry arrives after the initial render', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(createElement(Harness, { serverAnswers: null, entryId: null })))
    await act(async () => root.render(createElement(Harness, { serverAnswers: { energy_in: 'a', energy_out: 'b', program: 'c', power_source: 'd', win: 'e' }, entryId: 'entry' })))
    expect(container.querySelector('output')!.textContent).toBe('true:true')
    await act(async () => root.unmount())
  })
})
