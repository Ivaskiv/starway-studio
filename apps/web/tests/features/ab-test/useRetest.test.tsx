// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/services/api', () => ({
  resolveApiUrl: (path: string) => path,
}))

vi.mock('@/features/ab-test/model/session', () => ({
  buildAuthHeaders: () => ({ Authorization: 'Bearer test' }),
}))

import {
  useRetest,
  type RetestAttempt,
} from '@/features/ab-test/hooks/useRetest'

const mountedRoots = new Set<() => void>()

function renderHook<T, P>(
  hook: (props: P) => T,
  options?: { initialProps: P },
) {
  const container = document.createElement('div')
  document.body.append(container)

  const root = createRoot(container)
  const result = {} as { current: T }

  function Probe({ value }: { value: P }) {
    result.current = hook(value)
    return null
  }

  function rerender(props: P) {
    act(() => {
      root.render(<Probe value={props} />)
    })
  }

  function unmount() {
    act(() => root.unmount())
    container.remove()
    mountedRoots.delete(unmount)
  }

  mountedRoots.add(unmount)
  rerender(options?.initialProps as P)

  return { result, rerender, unmount }
}

async function waitFor(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {})
    assertion()
  })
}

const fetchMock = vi.fn()

const questions = Array.from({ length: 8 }, (_, index) => ({
  id: `q${index + 1}`,
  prompt: `Question ${index + 1}`,
  answers: [
    { id: 'state', text: 'State' },
    { id: 'action', text: 'Action' },
  ],
}))

const draft: RetestAttempt = {
  id: 'attempt-1',
  userId: 'owner',
  status: 'DRAFT',
  revision: 0,
  questions,
  answers: [],
  result: null,
  startedAt: '2026-12-17T10:00:00Z',
  completedAt: null,
}

function answered(count: number): RetestAttempt {
  return {
    ...draft,
    revision: count,
    answers: questions.slice(0, count).map(q => ({
      questionId: q.id,
      answerId: 'state',
      question: q.prompt,
      answer: 'State',
      answeredAt: '2026-12-17T10:01:00Z',
    })),
  }
}

function response(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  }
}

async function setup(attempt: RetestAttempt | null = draft) {
  fetchMock.mockResolvedValueOnce(response({ attempt }))

  const hook = renderHook(() => useRetest('owner', true))

  await waitFor(() => {
    expect(hook.result.current.loading).toBe(false)
  })

  return hook
}

describe('useRetest', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    for (const unmount of mountedRoots) unmount()
    vi.unstubAllGlobals()
  })

  it('does not request private data without an enabled session', () => {
    renderHook(() => useRetest('', false))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('restores the first unanswered question', async () => {
    const { result } = await setup(answered(3))

    expect(result.current.currentIndex).toBe(3)
    expect(result.current.currentQuestion?.id).toBe('q4')
    expect(result.current.attempt?.revision).toBe(3)
  })

  it('starts a new independent attempt', async () => {
    const { result } = await setup(null)

    fetchMock.mockResolvedValueOnce(response(draft))

    await act(async () => {
      await result.current.start()
    })

    expect(result.current.attempt?.id).toBe(draft.id)

    expect(fetchMock).toHaveBeenLastCalledWith(
      '/ab-test/attempts',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('waits for server persistence before advancing', async () => {
    const { result } = await setup()

    let finish!: (value: unknown) => void

    fetchMock.mockImplementationOnce(() =>
      new Promise(resolve => { finish = resolve }),
    )

    act(() => {
      void result.current.selectAnswer('state')
    })

    expect(result.current.busy).toBe(true)
    expect(result.current.canAdvance).toBe(false)

    await act(async () => {
      await result.current.next()
      await result.current.selectAnswer('action')
    })

    expect(result.current.currentIndex).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await act(async () => {
      finish(response(answered(1)))
    })

    expect(result.current.canAdvance).toBe(true)
    expect(result.current.attempt?.revision).toBe(1)

    await act(async () => {
      await result.current.next()
    })

    expect(result.current.currentQuestion?.id).toBe('q2')

    expect(fetchMock).toHaveBeenLastCalledWith(
      '/ab-test/attempts/attempt-1/answer',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          revision: 0,
          questionId: 'q1',
          answerId: 'state',
        }),
      }),
    )
  })

  it('preserves saved state on a revision conflict', async () => {
    const { result } = await setup(answered(2))

    fetchMock.mockResolvedValueOnce(
      response({ error: 'REVISION_CONFLICT' }, 409),
    )

    await act(async () => {
      await result.current.selectAnswer('action')
    })

    expect(result.current.attempt?.revision).toBe(2)
    expect(result.current.error).toBeTruthy()
    expect(result.current.canAdvance).toBe(false)

    fetchMock.mockResolvedValueOnce(
      response({ attempt: answered(3) }),
    )

    await act(async () => {
      await result.current.reload()
    })

    expect(result.current.error).toBeNull()
    expect(result.current.currentQuestion?.id).toBe('q4')
    expect(result.current.attempt?.revision).toBe(3)
  })

  it('blocks advance when saving fails', async () => {
    const { result } = await setup()

    fetchMock.mockRejectedValueOnce(new Error('Network error'))

    await act(async () => {
      await result.current.selectAnswer('state')
    })

    expect(result.current.error).toBeTruthy()
    expect(result.current.attempt?.answers).toEqual([])
    expect(result.current.canAdvance).toBe(false)
  })

  it('completes only the independent attempt', async () => {
    const { result } = await setup(answered(8))

    const completed: RetestAttempt = {
      ...answered(8),
      status: 'COMPLETED',
      revision: 9,
      completedAt: '2026-12-17T10:10:00Z',
      result: {
        type: 'STATE',
        dominantScore: 8,
        categoryBreakdown: {
          STATE: 8,
          GOAL: 0,
          CHOICE: 0,
          DECISION: 0,
          ACTION: 0,
        },
        title: 'Result',
        description: 'Saved report',
      },
    }

    fetchMock.mockResolvedValueOnce(response(completed))

    await act(async () => {
      await result.current.next()
    })

    expect(result.current.attempt).toEqual(completed)

    expect(fetchMock).toHaveBeenLastCalledWith(
      '/ab-test/attempts/attempt-1/complete',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ revision: 8 }),
      }),
    )

    for (const [url] of fetchMock.mock.calls) {
      expect(url).toMatch(/^\/ab-test\/attempts/)
    }
  })

  it('restores saved answers after remount', async () => {
    const first = await setup(answered(4))
    first.unmount()

    const second = await setup(answered(4))

    expect(second.result.current.currentIndex).toBe(4)
    expect(second.result.current.attempt?.answers).toHaveLength(4)
  })

  it('cancels a draft only after server confirmation', async () => {
    const { result } = await setup(answered(3))

    fetchMock.mockResolvedValueOnce(response({
      ...answered(3),
      status: 'CANCELLED',
      revision: 4,
    }))

    await act(async () => {
      expect(await result.current.cancel()).toBe(true)
    })

    expect(result.current.attempt).toBeNull()
    expect(result.current.currentIndex).toBe(0)

    expect(fetchMock).toHaveBeenLastCalledWith(
      '/ab-test/attempts/attempt-1/cancel',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ revision: 3 }),
      }),
    )
  })

  it('preserves the draft when cancellation fails', async () => {
    const { result } = await setup(answered(3))

    fetchMock.mockResolvedValueOnce(response({}, 409))

    await act(async () => {
      await result.current.cancel()
    })

    expect(result.current.attempt?.revision).toBe(3)
    expect(result.current.attempt?.answers).toHaveLength(3)
    expect(result.current.error).toBeTruthy()
  })

  it('clears private state when the session is disabled', async () => {
    fetchMock.mockResolvedValueOnce(
      response({ attempt: answered(3) }),
    )

    const { result, rerender } = renderHook(
      ({ enabled }) => useRetest('owner', enabled),
      { initialProps: { enabled: true } },
    )

    await waitFor(() => {
      expect(result.current.attempt?.answers).toHaveLength(3)
    })

    rerender({ enabled: false })

    expect(result.current.attempt).toBeNull()
    expect(result.current.currentIndex).toBe(0)
  })
})
