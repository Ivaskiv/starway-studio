import { useCallback, useEffect, useRef, useState } from 'react'
import { resolveApiUrl } from '@/services/api'
import { buildAuthHeaders } from '../model/session'
import type {
  AbTestQuestion,
  AbTestResultType,
} from '../model/types'

export type RetestAttempt = {
  id: string
  userId: string
  status: 'DRAFT' | 'COMPLETED' | 'CANCELLED'
  revision: number
  questions: AbTestQuestion[]
  answers: Array<{
    questionId: string
    answerId: string
    question: string
    answer: string
    answeredAt: string
  }>
  result: {
    type: AbTestResultType
    dominantScore: number
    categoryBreakdown: Record<AbTestResultType, number>
    description: string
    title: string
  } | null
  startedAt: string
  completedAt: string | null
}

async function request<T>(
  path: string,
  method = 'GET',
  body?: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(resolveApiUrl(path), {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })

  if (!response.ok) {
    throw new Error(
      response.status === 409
        ? 'Дані змінилися. Онови збережене проходження.'
        : 'Не вдалося виконати запит. Спробуй ще раз.',
    )
  }

  return response.json() as Promise<T>
}

export function useRetest(userId: string, enabled: boolean) {
  const [attempt, setAttempt] = useState<RetestAttempt | null>(null)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const pending = useRef(false)
  const generation = useRef(0)

  const restore = useCallback((value: RetestAttempt | null) => {
    setAttempt(value)

    if (!value) {
      setCurrentIndex(0)
      return
    }

    const unanswered = value.questions.findIndex(question =>
      !value.answers.some(answer => answer.questionId === question.id),
    )

    setCurrentIndex(
      unanswered === -1
        ? Math.max(0, value.questions.length - 1)
        : unanswered,
    )
  }, [])

  const reload = useCallback(async () => {
    if (!enabled || !userId || pending.current) return

    const version = generation.current
    pending.current = true
    setLoading(true)
    setError(null)

    try {
      const data = await request<{ attempt: RetestAttempt | null }>(
        '/ab-test/attempts/active',
      )

      if (generation.current === version) {
        restore(data.attempt)
      }
    } catch (cause) {
      if (generation.current === version) {
        setError(cause instanceof Error ? cause.message : 'Помилка завантаження')
      }
    } finally {
      if (generation.current === version) {
        pending.current = false
        setLoading(false)
      }
    }
  }, [enabled, userId, restore])

  useEffect(() => {
    generation.current += 1
    pending.current = false
    restore(null)
    setBusy(false)
    setError(null)

    if (!enabled || !userId) {
      setLoading(false)
      return
    }

    void reload()

    return () => {
      generation.current += 1
      pending.current = false
    }
  }, [enabled, userId, reload, restore])

  async function mutate(
    path: string,
    method: string,
    body: Record<string, unknown>,
    resetIndex = false,
  ) {
    if (!enabled || !userId || pending.current) return

    const version = generation.current
    pending.current = true
    setBusy(true)
    setError(null)

    try {
      const saved = await request<RetestAttempt>(path, method, body)

      if (generation.current !== version) return

      if (saved.status === 'CANCELLED') {
        restore(null)
      } else if (resetIndex) {
        restore(saved)
      } else {
        setAttempt(saved)
      }

      return true
    } catch (cause) {
      if (generation.current === version) {
        setError(cause instanceof Error ? cause.message : 'Помилка збереження')
      }
    } finally {
      if (generation.current === version) {
        pending.current = false
        setBusy(false)
      }
    }
  }

  const currentQuestion = attempt?.questions[currentIndex] ?? null

  const selectedAnswerId = attempt?.answers.find(
    answer => answer.questionId === currentQuestion?.id,
  )?.answerId

  const isLastQuestion =
    Boolean(attempt) &&
    currentIndex === (attempt?.questions.length ?? 0) - 1

  async function start() {
    return mutate('/ab-test/attempts', 'POST', {}, true)
  }

  async function cancel() {
    if (!attempt || attempt.status !== 'DRAFT') return false

    return mutate(
      `/ab-test/attempts/${encodeURIComponent(attempt.id)}/cancel`,
      'POST',
      { revision: attempt.revision },
    )
  }

  async function selectAnswer(answerId: string) {
    if (!attempt || attempt.status !== 'DRAFT' || !currentQuestion) return

    await mutate(
      `/ab-test/attempts/${encodeURIComponent(attempt.id)}/answer`,
      'PUT',
      {
        revision: attempt.revision,
        questionId: currentQuestion.id,
        answerId,
      },
    )
  }

  function back() {
    if (pending.current) return
    setCurrentIndex(index => Math.max(0, index - 1))
  }

  async function next() {
    if (
      pending.current ||
      error ||
      !attempt ||
      attempt.status !== 'DRAFT' ||
      !selectedAnswerId
    ) return

    if (!isLastQuestion) {
      setCurrentIndex(index => index + 1)
      return
    }

    if (!attempt.questions.every(question =>
      attempt.answers.some(answer => answer.questionId === question.id),
    )) {
      setError('Дай відповіді на всі запитання.')
      return
    }

    await mutate(
      `/ab-test/attempts/${encodeURIComponent(attempt.id)}/complete`,
      'POST',
      { revision: attempt.revision },
    )
  }

  return {
    attempt,
    currentIndex,
    currentQuestion,
    selectedAnswerId,
    isLastQuestion,
    loading,
    busy,
    error,
    canAdvance: Boolean(selectedAnswerId) && !busy && !loading && !error,
    start,
    cancel,
    reload,
    selectAnswer,
    back,
    next,
  }
}
