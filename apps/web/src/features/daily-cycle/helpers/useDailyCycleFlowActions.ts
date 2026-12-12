import toast from 'react-hot-toast'
import { useRef } from 'react'
import type { NavigateFunction } from 'react-router-dom'

import { ROUTES } from '@/config/routes'

import type { DailyQuestion } from './dailyCycleFlow.types'
import { clearDraft } from './dailyCycleFlow.utils'

type SubmitDailyCycle = (payload: {
  session: 'morning' | 'evening'
  answers: Record<string, string>
  date: string
  finalize?: boolean
}) => { unwrap: () => Promise<{ id: string; status?: string }> }

type SaveSessionAnswer = (payload: {
  entryId: string
  session: 'morning' | 'evening'
  questionId: string
  answer: string
  date: string
  lastQuestionIndex: number
}) => { unwrap: () => Promise<{ id: string }> }

type SaveMorningAnswer = (payload: {
  date: string
  answers: Record<string, string>
}) => { unwrap: () => Promise<unknown> }

type GenerateDeepLink = (payload: {
  action: 'resume_task'
  source: 'web'
  target: 'telegram'
  payload: {
    session: 'morning' | 'evening'
    step: number
    answers: Record<string, string>
    date: string
  }
}) => { unwrap: () => Promise<{ telegramUrl: string }> }

type UseDailyCycleFlowActionsParams = {
  session: 'morning' | 'evening'
  dateKey: string
  recoveryMode: boolean
  step: number
  currentQuestionId: string
  currentQuestionAnswer: string
  questions: DailyQuestion[]
  sessionAlreadyCompleted: boolean
  submitted: boolean
  submittedEntryId: string | null
  sessionEntryId: string | null
  answers: Record<string, string>
  sessionAnswersFromContent: Record<string, string> | null
  hasAccess: boolean
  userId: string
  embedded: boolean
  telegramBotActive: boolean
  telegramLinkUrl?: string
  submitDailyCycle: SubmitDailyCycle
  saveSessionAnswer: SaveSessionAnswer
  saveMorningAnswer: SaveMorningAnswer
  generateDeepLink: GenerateDeepLink
  refetchTodayEntry: () => Promise<unknown> | unknown
  refetchRequestedEntry?: () => Promise<unknown> | unknown
  refetchDailyHistory: () => Promise<unknown> | unknown
  refetchMicroTasks: () => Promise<unknown> | unknown
  onComplete?: () => void
  onEveningConfirmed?: () => void
  onOpenMicroTasks?: (dateKey?: string) => void
  navigate: NavigateFunction
  setValidationMessage: (value: string | null) => void
  setIsSubmitting: (value: boolean) => void
  setSubmittedEntryId: (value: string | null) => void
  setEveningAnalysisPending: (value: boolean) => void
  setSubmitted: (value: boolean) => void
  setStep: (updater: (current: number) => number) => void
}

export function useDailyCycleFlowActions({
  session,
  dateKey,
  recoveryMode,
  step,
  currentQuestionId,
  currentQuestionAnswer,
  questions,
  sessionAlreadyCompleted,
  submitted,
  submittedEntryId,
  sessionEntryId,
  answers,
  sessionAnswersFromContent,
  hasAccess,
  userId,
  embedded,
  telegramBotActive,
  telegramLinkUrl,
  submitDailyCycle,
  saveSessionAnswer,
  saveMorningAnswer,
  generateDeepLink,
  refetchTodayEntry,
  refetchRequestedEntry,
  refetchDailyHistory,
  refetchMicroTasks,
  onComplete,
  onEveningConfirmed,
  onOpenMicroTasks,
  navigate,
  setValidationMessage,
  setIsSubmitting,
  setSubmittedEntryId,
  setEveningAnalysisPending,
  setSubmitted,
  setStep,
}: UseDailyCycleFlowActionsParams) {
  const finalizingEveningRef = useRef({ dateKey, active: false })
  const nextInFlightRef = useRef(false)
  const newEntryRef = useRef<{ key: string; id: string } | null>(null)
  const submitDate = `${dateKey}T12:00:00.000Z`
  const effectiveAnswers = Object.keys(answers).length > 0 ? answers : (sessionAnswersFromContent ?? {})

  const handleFinishDay = async () => {
    try {
      await submitDailyCycle({
        session,
        answers: effectiveAnswers,
        date: submitDate,
        finalize: true,
      }).unwrap()
    } catch {
      toast.error('Не вдалося завершити день. Спробуйте ще раз.')
      return
    }

    try {
      await Promise.all([
        refetchTodayEntry(),
        refetchRequestedEntry?.(),
        refetchDailyHistory(),
        refetchMicroTasks(),
      ])
    } catch {
      // ignore refresh issues
    }

    if (embedded) {
      await Promise.resolve(onComplete?.())
      return
    }

    navigate('/dashboard/ai-mentor?section=cycle')
  }

  const handleNext = async () => {
    console.info('[DailyCycle] next clicked', {
      session,
      dateKey,
      recoveryMode,
      step,
      currentQuestionId,
      answerPresent: Boolean(currentQuestionAnswer.trim()),
      sessionAlreadyCompleted,
      submitted,
      submittedEntryId,
      sessionEntryId,
    })

    if (!currentQuestionAnswer.trim()) {
      setValidationMessage('Потрібно відповісти на питання, щоб перейти далі.')
      return
    }

    setValidationMessage(null)

    if (nextInFlightRef.current) return
    nextInFlightRef.current = true
    try {
      {
        try {
          const entryKey = `${userId}:${dateKey}`
          if (!sessionEntryId && newEntryRef.current?.key !== entryKey) {
            newEntryRef.current = { key: entryKey, id: crypto.randomUUID() }
          }
          const saved = await saveSessionAnswer({
            entryId: sessionEntryId ?? newEntryRef.current!.id,
            session,
            questionId: currentQuestionId,
            answer: currentQuestionAnswer.trim(),
            date: submitDate,
            lastQuestionIndex: Math.min(step + 1, questions.length - 1),
          }).unwrap()
          if (!sessionEntryId) newEntryRef.current = { key: entryKey, id: saved.id }
        } catch (error) {
          console.warn('[DailyCycle] step autosave failed', { session, dateKey, step, error })
          setValidationMessage('Не вдалося зберегти відповіді. Спробуйте ще раз.')
          return
        }
      }

      const isLastStep = step === questions.length - 1
      if (!isLastStep) {
        setStep(current => current + 1)
        return
      }

      setIsSubmitting(true)
      try {
        const saved = await submitDailyCycle({
          session,
          answers: effectiveAnswers,
          date: submitDate,
          finalize: session === 'morning',
        }).unwrap()
        setSubmittedEntryId(saved.id)

        if (session === 'evening') {
          setEveningAnalysisPending(true)
          setSubmitted(true)
          if (hasAccess && !recoveryMode) {
            void Promise.resolve().then(() => refetchTodayEntry()).catch(error => {
              console.warn('[DailyCycle] refresh after evening save failed', error)
            })
          }
          return
        }

        clearDraft(userId, session, dateKey)
        if (hasAccess && !recoveryMode) {
          await refetchTodayEntry()
        }

        void refetchMicroTasks()
        setSubmitted(true)
      } catch (error) {
        console.error('[DailyCycle] submit failed:', error)
        setValidationMessage('Не вдалося зберегти відповіді. Спробуйте ще раз.')
      } finally {
        setIsSubmitting(false)
      }
    } finally {
      nextInFlightRef.current = false
    }
  }

  const handleOpenTelegram = async () => {
    if (!telegramBotActive) {
      if (telegramLinkUrl) {
        window.open(telegramLinkUrl, '_blank', 'noopener,noreferrer')
      }
      return
    }

    try {
      const result = await generateDeepLink({
        action: 'resume_task',
        source: 'web',
        target: 'telegram',
        payload: { session, step, answers: effectiveAnswers, date: submitDate },
      }).unwrap()
      window.open(result.telegramUrl, '_blank', 'noopener,noreferrer')
    } catch (error) {
      console.error('[DailyCycle] telegram resume link failed:', error)
      if (telegramLinkUrl) {
        window.open(telegramLinkUrl, '_blank', 'noopener,noreferrer')
      }
    }
  }

  const handleAnswerBlur = () => {
    if (session !== 'morning') return
    void saveMorningAnswer({
      date: submitDate,
      answers,
    }).unwrap().catch(error => {
      console.warn('[DailyCycle] morning autosave failed', {
        session,
        dateKey,
        error,
      })
    })
  }

  const handleGoToTasks = () => {
    if (embedded && onOpenMicroTasks) {
      onOpenMicroTasks(dateKey)
      return
    }
    navigate(`${ROUTES.TASKS}?date=${dateKey}`)
  }

  const handleGoToAllTasks = () => {
    if (embedded && onOpenMicroTasks) {
      onOpenMicroTasks()
      return
    }
    navigate(ROUTES.TASKS)
  }

  const handleFinalizeEvening = async () => {
    if (finalizingEveningRef.current.dateKey !== dateKey) finalizingEveningRef.current = { dateKey, active: false }
    if (finalizingEveningRef.current.active) return
    finalizingEveningRef.current.active = true
    let finalized = false
    try {
      const saved = await submitDailyCycle({
        session: 'evening',
        answers: effectiveAnswers,
        date: submitDate,
        finalize: true,
      }).unwrap()
      if (saved.status === 'COMPLETED' || saved.status === 'COMPLETED_LATE') onEveningConfirmed?.()
      finalized = true
      await Promise.all([refetchTodayEntry(), refetchDailyHistory()]).catch(error => {
        console.warn('[DailyCycle] refresh after evening finalization failed', error)
      })
      setEveningAnalysisPending(false)
      if (embedded) {
        await Promise.resolve(onComplete?.())
        return
      }
      if (recoveryMode) {
        navigate('/dashboard/cycle?session=morning')
        return
      }
      navigate('/dashboard/ai-mentor?section=cycle')
    } catch (error) {
      console.error('[DailyCycle] finalize evening failed', { session, dateKey, error })
      toast.error('Не вдалося завершити вечір. Спробуйте ще раз.')
    } finally {
      if (!finalized) finalizingEveningRef.current.active = false
    }
  }

  return {
    handleAnswerBlur,
    handleFinishDay,
    handleFinalizeEvening,
    handleGoToAllTasks,
    handleGoToTasks,
    handleNext,
    handleOpenTelegram,
  }
}
