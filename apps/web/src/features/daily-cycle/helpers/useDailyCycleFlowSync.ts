import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react'
import { NavigateFunction } from 'react-router-dom'

import { EVENING_QUESTIONS } from './dailyCycleFlow.constants'
import { clearDraft, loadDraft, saveDraft } from './dailyCycleFlow.utils'
import type { DailyQuestion } from './dailyCycleFlow.types'

type UseDailyCycleFlowSyncParams = {
  submitted: boolean
  session: 'morning' | 'evening'
  todayGeneratedTasksCount: number
  dateKey: string
  refetchMicroTasks: () => void | Promise<unknown>
  refetchTodayEntry: () => void | Promise<unknown>
  setMicrotaskGenerationState: (value: 'idle' | 'waiting' | 'timeout') => void
  shouldRedirectCompletedRecoveryMorning: boolean
  recoveryMode: boolean
  sessionAlreadyCompleted: boolean
  morningAnswersCount: number
  morningHasGeneratedTasks: boolean
  sessionCompletedAt: string | null
  embedded: boolean
  onOpenMicroTasks?: (dateKey?: string) => void
  navigate: NavigateFunction
  answers: Record<string, string>
  step: number
  eveningAnalysisPending: boolean
  recoveryEntryId: string | null
  sessionEntryId: string | null
  sessionFinalizedAt: string | null
  sessionFinalizedSession: string | null
  isRecoverableDate: boolean
  isHistoricalLockedDate: boolean
  hasEveningSession: boolean
  hasMorningSession: boolean
  setSubmitted: (value: boolean) => void
  setValidationMessage: (value: string | null) => void
  setAnswers: (value: Record<string, string>) => void
  setStep: (value: number | ((current: number) => number)) => void
  setQuestionSnapshot: (value: DailyQuestion[]) => void
  morningQuestionSeed: DailyQuestion[]
  sessionAnswersFromContent: Record<string, string> | null
  sessionQueryReady?: boolean
  userId: string
  resumeFromUrl: boolean
  sessionResumeIndex: number
  questionSnapshotLength: number
  questions: DailyQuestion[]
  lastSyncedSessionRef: MutableRefObject<string | null>
  cycleStateActiveStep: { step: string; resumeFrom?: number }
  cycleStateHasUnfinishedYesterday: boolean
  cycleStateYesterdayEntryDate?: string | Date
  initialDateKey?: string
  setRecoveryDateKey: (value: string | ((current: string | null) => string | null)) => void
  setEveningAnalysisPending: (value: boolean) => void
  sendSessionHandoff: (payload: {
    session: 'morning' | 'evening'
    step: number
    answers: Record<string, string>
    date: string
  }) => { unwrap: () => Promise<unknown> }
  telegramBotActive: boolean
  sessionSyncKeyRef: MutableRefObject<string | null>
}

export function useDailyCycleFlowSync({
  submitted,
  session,
  todayGeneratedTasksCount,
  dateKey,
  refetchMicroTasks,
  refetchTodayEntry,
  setMicrotaskGenerationState,
  shouldRedirectCompletedRecoveryMorning,
  recoveryMode,
  sessionAlreadyCompleted,
  morningAnswersCount,
  morningHasGeneratedTasks,
  sessionCompletedAt,
  embedded,
  onOpenMicroTasks,
  navigate,
  answers,
  step,
  eveningAnalysisPending,
  recoveryEntryId,
  sessionEntryId,
  sessionFinalizedAt,
  sessionFinalizedSession,
  isRecoverableDate,
  isHistoricalLockedDate,
  hasEveningSession,
  hasMorningSession,
  setSubmitted,
  setValidationMessage,
  setAnswers,
  setStep,
  setQuestionSnapshot,
  morningQuestionSeed,
  sessionAnswersFromContent,
  sessionQueryReady = true,
  userId,
  resumeFromUrl,
  sessionResumeIndex,
  questionSnapshotLength,
  questions,
  lastSyncedSessionRef,
  cycleStateActiveStep,
  setEveningAnalysisPending,
  sendSessionHandoff,
  telegramBotActive,
  sessionSyncKeyRef,
}: UseDailyCycleFlowSyncParams) {
  const loadedSessionKeyRef = useRef<string | null>(null)
  const pendingSessionRef = useRef<{ key: string; initialAnswers: Record<string, string> } | null>(null)
  const hydrationAnswersRef = useRef<Record<string, string> | null>(null)
  useEffect(() => {
    console.info('[DailyCycle] bootstrap', {
      session,
      dateKey,
      recoveryMode,
      sessionAlreadyCompleted,
      sessionCompletedAt,
      sessionFinalizedAt,
      sessionFinalizedSession,
      answersCount: Object.keys(answers).length,
      step,
      eveningAnalysisPending,
      recoveryEntryId,
      sessionEntryId,
    })
  }, [
    answers,
    dateKey,
    eveningAnalysisPending,
    recoveryEntryId,
    recoveryMode,
    session,
    sessionAlreadyCompleted,
    sessionCompletedAt,
    sessionEntryId,
    sessionFinalizedAt,
    sessionFinalizedSession,
    step,
  ])

  useEffect(() => {
    console.info('[DailyCycle] route context', {
      session,
      dateKey,
      recoveryMode,
      isRecoverableDate,
      isHistoricalLockedDate,
      sessionAlreadyCompleted,
      sessionCompletedAt,
      sessionEntryId,
      hasMorningSession,
      hasEveningSession,
      eveningAnalysisPending,
      step,
    })
  }, [
    dateKey,
    eveningAnalysisPending,
    hasEveningSession,
    hasMorningSession,
    isHistoricalLockedDate,
    isRecoverableDate,
    recoveryMode,
    session,
    sessionAlreadyCompleted,
    sessionCompletedAt,
    sessionEntryId,
    step,
  ])

  useEffect(() => {
    if (!submitted || session !== 'morning' || recoveryMode) return
    if (todayGeneratedTasksCount > 0) {
      setMicrotaskGenerationState('idle')
      return
    }

    setMicrotaskGenerationState('waiting')

    const timer = window.setInterval(() => {
      void refetchMicroTasks()
      void refetchTodayEntry()
    }, 4000)

    return () => window.clearInterval(timer)
  }, [
    dateKey,
    refetchMicroTasks,
    refetchTodayEntry,
    recoveryMode,
    session,
    setMicrotaskGenerationState,
    submitted,
    todayGeneratedTasksCount,
  ])

  useEffect(() => {
    if (!submitted || session !== 'morning') {
      setMicrotaskGenerationState('idle')
      return
    }

    if (todayGeneratedTasksCount > 0) {
      setMicrotaskGenerationState('idle')
    }
  }, [session, setMicrotaskGenerationState, submitted, todayGeneratedTasksCount])

  useEffect(() => {
    if (!shouldRedirectCompletedRecoveryMorning) return

    if (embedded) {
      onOpenMicroTasks?.(dateKey)
      return
    }

    navigate(`/dashboard/tasks?date=${dateKey}`, { replace: true })
  }, [
    dateKey,
    embedded,
    navigate,
    onOpenMicroTasks,
    shouldRedirectCompletedRecoveryMorning,
  ])

  useEffect(() => {
    const syncKey = `${session}:${dateKey}`
    if (pendingSessionRef.current?.key !== syncKey) {
      pendingSessionRef.current = { key: syncKey, initialAnswers: answers }
    }
    if (!sessionQueryReady) return
    const firstServerLoad = Boolean(sessionEntryId && loadedSessionKeyRef.current !== syncKey)
    if (firstServerLoad) loadedSessionKeyRef.current = syncKey
    const allEveningAnswersSaved = session === 'evening' && EVENING_QUESTIONS.every(
      question => Boolean(sessionAnswersFromContent?.[question.id]?.trim()),
    )
    const keepEveningAnalysis = session === 'evening' && (
      (submitted && eveningAnalysisPending && lastSyncedSessionRef.current === syncKey)
      || (allEveningAnswersSaved && firstServerLoad && Object.keys(answers).length === 0)
    )
    setSubmitted(sessionAlreadyCompleted || keepEveningAnalysis)
    if (keepEveningAnalysis && !sessionAlreadyCompleted) setEveningAnalysisPending(true)
    setValidationMessage(null)

    if (sessionAlreadyCompleted) {
      setAnswers(sessionAnswersFromContent ?? {})
      setStep(0)
      setQuestionSnapshot(session === 'morning' ? morningQuestionSeed : EVENING_QUESTIONS)
      clearDraft(userId, session, dateKey)
      lastSyncedSessionRef.current = `${session}:${dateKey}`
      return
    }

    if (lastSyncedSessionRef.current !== syncKey || (session === 'evening' && firstServerLoad && Object.keys(answers).length === 0)) {
      const draft = loadDraft(userId, session, dateKey)
      const liveEdits = answers !== pendingSessionRef.current.initialAnswers ? answers : {}
      const draftCurrentId = (session === 'morning' ? morningQuestionSeed : (draft?.questions ?? EVENING_QUESTIONS))[draft?.step ?? 0]?.id
      const draftCurrentAnswer = draftCurrentId && draft?.answers[draftCurrentId] !== undefined
        ? { [draftCurrentId]: draft.answers[draftCurrentId] }
        : {}
      const initialAnswers = { ...draft?.answers, ...sessionAnswersFromContent, ...draftCurrentAnswer, ...liveEdits }
      const initialStep = Object.keys(liveEdits).length > 0 ? step : Math.max(sessionResumeIndex, draft?.step ?? 0)
      const sourceQuestions = session === 'morning'
        ? morningQuestionSeed
        : draft?.questions && draft.questions.length > 0
          ? draft.questions
          : EVENING_QUESTIONS
      const firstIncompleteQuestion = sourceQuestions.findIndex(
        question => !(initialAnswers[question.id] ?? '').trim(),
      )

      hydrationAnswersRef.current = initialAnswers
      setAnswers(initialAnswers)
      setStep(resumeFromUrl && firstIncompleteQuestion >= 0 ? firstIncompleteQuestion : initialStep)
      setQuestionSnapshot(sourceQuestions)
      lastSyncedSessionRef.current = syncKey
    }
  }, [
    dateKey,
    lastSyncedSessionRef,
    morningQuestionSeed,
    recoveryMode,
    resumeFromUrl,
    session,
    sessionAlreadyCompleted,
    sessionAnswersFromContent,
    sessionQueryReady,
    sessionEntryId,
    sessionResumeIndex,
    setAnswers,
    setQuestionSnapshot,
    setStep,
    setSubmitted,
    setValidationMessage,
    userId,
  ])

  useEffect(() => {
    if (session !== 'evening') {
      setEveningAnalysisPending(false)
      return
    }

    const hasRecoveredEveningAnswers = Boolean(sessionAnswersFromContent && Object.keys(sessionAnswersFromContent).length > 0)
    if (!hasRecoveredEveningAnswers) return

    setEveningAnalysisPending(!sessionAlreadyCompleted)
  }, [dateKey, session, sessionAlreadyCompleted, sessionAnswersFromContent, sessionFinalizedAt, sessionFinalizedSession, setEveningAnalysisPending])

  useEffect(() => {
    if (session !== 'morning' || sessionAlreadyCompleted) return
    const hasStarted = step > 0 || Object.keys(answers).length > 0
    if (hasStarted || questionSnapshotLength > 0) return
    setQuestionSnapshot(morningQuestionSeed)
  }, [
    answers,
    morningQuestionSeed,
    questionSnapshotLength,
    session,
    sessionAlreadyCompleted,
    setQuestionSnapshot,
    step,
  ])

  useEffect(() => {
    if (sessionAlreadyCompleted) return
    const key = `${session}:${dateKey}`
    if (pendingSessionRef.current?.key !== key) return
    if (lastSyncedSessionRef.current !== key) {
      if (answers === pendingSessionRef.current.initialAnswers || Object.keys(answers).length === 0) return
      const draft = loadDraft(userId, session, dateKey)
      saveDraft(userId, session, dateKey, { answers: { ...draft?.answers, ...answers }, step, questions })
      return
    }
    if (hydrationAnswersRef.current && answers !== hydrationAnswersRef.current) return
    hydrationAnswersRef.current = null
    saveDraft(userId, session, dateKey, { answers, step, questions })
  }, [answers, dateKey, questions, session, sessionAlreadyCompleted, step, userId, sessionQueryReady])

  useEffect(() => {
    if (session !== 'morning' || recoveryMode || sessionAlreadyCompleted) return
    if (cycleStateActiveStep.step !== 'morning') return
    if ((cycleStateActiveStep.resumeFrom ?? 0) <= 0) return

    setStep(current => (current === 0 ? (cycleStateActiveStep.resumeFrom ?? 0) : current))
  }, [cycleStateActiveStep, recoveryMode, session, sessionAlreadyCompleted, setStep])

  useEffect(() => {
    if (session !== 'evening' || recoveryMode || sessionAlreadyCompleted) return
    if (cycleStateActiveStep.step !== 'evening') return
    if ((cycleStateActiveStep.resumeFrom ?? 0) <= 0) return

    setStep(current => (current === 0 ? (cycleStateActiveStep.resumeFrom ?? 0) : current))
  }, [cycleStateActiveStep, recoveryMode, session, sessionAlreadyCompleted, setStep])

  useEffect(() => {
    if (embedded || !userId || !telegramBotActive || sessionAlreadyCompleted || !sessionQueryReady || lastSyncedSessionRef.current !== `${session}:${dateKey}` || hydrationAnswersRef.current) return

    const syncKey = `${userId}:${session}:${dateKey}`
    if (sessionSyncKeyRef.current === syncKey) return
    sessionSyncKeyRef.current = syncKey

    void sendSessionHandoff({
      session,
      step,
      answers,
      date: `${dateKey}T12:00:00.000Z`,
    }).unwrap().catch(error => {
      console.warn('[DailyCycle] session handoff sync failed', {
        session,
        error,
      })
    })
  }, [
    answers,
    dateKey,
    embedded,
    sendSessionHandoff,
    session,
    sessionAlreadyCompleted,
    sessionSyncKeyRef,
    sessionQueryReady,
    step,
    telegramBotActive,
    userId,
  ])
}
