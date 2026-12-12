// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useDailyCycleFlowActions } from '@/features/daily-cycle/helpers/useDailyCycleFlowActions'

type ActionsParams = Parameters<typeof useDailyCycleFlowActions>[0]

const dateKey = '2026-11-24'
const noop = () => undefined
const baseParams = {
  dateKey,
  recoveryMode: false,
  step: 0,
  currentQuestionId: '',
  currentQuestionAnswer: '',
  questions: [],
  sessionAlreadyCompleted: true,
  submitted: true,
  submittedEntryId: null,
  sessionEntryId: null,
  answers: {},
  sessionAnswersFromContent: null,
  hasAccess: true,
  userId: 'user-1',
  embedded: true,
  telegramBotActive: true,
  submitDailyCycle: vi.fn(),
  saveSessionAnswer: vi.fn(),
  saveMorningAnswer: vi.fn(),
  generateDeepLink: vi.fn(),
  refetchTodayEntry: noop,
  refetchDailyHistory: noop,
  refetchMicroTasks: noop,
  setValidationMessage: noop,
  setIsSubmitting: noop,
  setSubmittedEntryId: noop,
  setEveningAnalysisPending: noop,
  setSubmitted: noop,
  setStep: noop,
} satisfies Omit<ActionsParams, 'session' | 'navigate'>

function CompletedSession(params: ActionsParams) {
  const { handleGoToTasks, handleGoToAllTasks } = useDailyCycleFlowActions(params)

  if (params.session === 'evening') {
    return <button onClick={handleGoToAllTasks}>Усі завдання</button>
  }

  return <button onClick={handleGoToTasks}>Мікрозавдання</button>
}

describe('Daily Cycle task navigation', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    container = document.createElement('div')
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  })

  async function clickTasks(session: ActionsParams['session'], onOpenMicroTasks?: ActionsParams['onOpenMicroTasks']) {
    const navigate = vi.fn()
    await act(async () => root.render(
      <CompletedSession {...baseParams} session={session} navigate={navigate} onOpenMicroTasks={onOpenMicroTasks} />,
    ))
    const button = container.querySelector('button')!
    expect(button.textContent).toBe(session === 'morning' ? 'Мікрозавдання' : 'Усі завдання')
    await act(async () => button.click())
    return navigate
  }

  it.each([
    ['morning', '/app/dashboard/tasks?date=2026-11-24'],
    ['evening', '/app/dashboard/tasks'],
  ] as const)('navigates once from standalone Mini App for %s', async (session, path) => {
    const navigate = await clickTasks(session)
    expect(navigate.mock.calls).toEqual([[path]])
  })

  it.each([
    { session: 'morning', args: [dateKey] },
    { session: 'evening', args: [] },
  ] as const)('delegates once to embedded dashboard for $session', async ({ session, args }) => {
    const onOpenMicroTasks = vi.fn()
    const navigate = await clickTasks(session, onOpenMicroTasks)
    expect(onOpenMicroTasks.mock.calls).toEqual([args])
    expect(navigate).not.toHaveBeenCalled()
  })
})
