// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { useDailyCycleFlowActions } from '@/features/daily-cycle/helpers/useDailyCycleFlowActions'

const notices = vi.hoisted(() => ({ loading: vi.fn(() => 'loading'), dismiss: vi.fn(), error: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: notices }))
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
afterEach(() => vi.clearAllMocks())

type Params = Parameters<typeof useDailyCycleFlowActions>[0]
function Harness({ params }: { params: Params }) {
  const { handleFinishDay, handleFinalizeEvening } = useDailyCycleFlowActions(params)
  return <><button onClick={() => { void handleFinishDay() }}>Finish</button><button onClick={() => { void handleFinalizeEvening() }}>Confirm</button></>
}
function setup(overrides: Partial<Params> = {}) {
  const submit = vi.fn().mockReturnValue({ unwrap: () => Promise.resolve({ id: 'entry', status: 'COMPLETED' }) })
  const navigate = vi.fn()
  const complete = vi.fn()
  const setPending = vi.fn()
  const params = {
    session: 'evening', dateKey: '2026-11-23', recoveryMode: false, step: 4, currentQuestionId: 'win', currentQuestionAnswer: 'відповідь',
    questions: [], sessionAlreadyCompleted: false, submitted: true, submittedEntryId: 'entry', sessionEntryId: 'entry',
    answers: { win: 'відповідь' }, sessionAnswersFromContent: null, hasAccess: true, userId: 'user', embedded: true,
    telegramBotActive: false, submitDailyCycle: submit, saveSessionAnswer: vi.fn(), saveMorningAnswer: vi.fn(), generateDeepLink: vi.fn(),
    refetchTodayEntry: vi.fn(), refetchDailyHistory: vi.fn(), refetchMicroTasks: vi.fn(), onComplete: complete, navigate,
    setValidationMessage: vi.fn(), setIsSubmitting: vi.fn(), setSubmittedEntryId: vi.fn(), setEveningAnalysisPending: setPending,
    setSubmitted: vi.fn(), setStep: vi.fn(), ...overrides,
  } as unknown as Params
  const container = document.createElement('div')
  const root = createRoot(container)
  return { params, submit, navigate, complete, setPending, container, root }
}

it.each(['COMPLETED', 'COMPLETED_LATE'])('shows completed state only after %s without navigation', async status => {
  const confirmed = vi.fn()
  const t = setup({ onEveningConfirmed: confirmed })
  t.submit.mockReturnValue({ unwrap: () => Promise.resolve({ id: 'entry', status }) })
  try {
    await act(async () => t.root.render(<Harness params={t.params} />))
    await act(async () => t.container.querySelectorAll('button')[1].click())
    expect(t.submit).toHaveBeenCalledOnce()
    expect(confirmed).toHaveBeenCalledOnce()
    expect(t.navigate).not.toHaveBeenCalled()
    expect(t.complete).not.toHaveBeenCalled()
    expect(t.setPending).toHaveBeenCalledWith(false)
    expect(notices.dismiss).toHaveBeenCalledWith('loading')
  } finally { await act(async () => t.root.unmount()) }
})

it('refreshes the requested recovery entry after confirmation', async () => {
  const requested = vi.fn(), today = vi.fn()
  const t = setup({ recoveryMode: true, refetchRequestedEntry: requested, refetchTodayEntry: today })
  try {
    await act(async () => t.root.render(<Harness params={t.params} />))
    await act(async () => t.container.querySelectorAll('button')[1].click())
    expect(requested).toHaveBeenCalledOnce()
    expect(today).not.toHaveBeenCalled()
    expect(t.setPending).toHaveBeenCalledWith(false)
    expect(t.navigate).not.toHaveBeenCalled()
  } finally { await act(async () => t.root.unmount()) }
})

it('does not resubmit an already completed day', async () => {
  const t = setup({ sessionAlreadyCompleted: true })
  try {
    await act(async () => t.root.render(<Harness params={t.params} />))
    await act(async () => t.container.querySelectorAll('button')[0].click())
    expect(t.submit).not.toHaveBeenCalled()
    expect(t.complete).not.toHaveBeenCalled()
    expect(t.setPending).toHaveBeenCalledWith(false)
  } finally { await act(async () => t.root.unmount()) }
})

it('ignores a double click while completing and accepts COMPLETED_LATE', async () => {
  let resolve!: (value: { id: string; status: string }) => void
  const request = new Promise<{ id: string; status: string }>(r => { resolve = r })
  const t = setup()
  t.submit.mockReturnValue({ unwrap: () => request })
  try {
    await act(async () => t.root.render(<Harness params={t.params} />))
    await act(async () => { const confirm = t.container.querySelectorAll('button')[1]; confirm.click(); confirm.click() })
    expect(t.submit).toHaveBeenCalledOnce()
    expect(t.setPending).not.toHaveBeenCalled()
    await act(async () => { resolve({ id: 'entry', status: 'COMPLETED_LATE' }); await request })
    expect(t.setPending).toHaveBeenCalledWith(false)
    expect(t.submit.mock.calls[0][0].answers).toEqual({ win: 'відповідь' })
  } finally { await act(async () => t.root.unmount()) }
})

it.each(['error', 'IN_PROGRESS', 'missing'])('retains analysis and allows retry after %s', async result => {
  const t = setup()
  t.submit.mockReturnValueOnce({ unwrap: () => result === 'error' ? Promise.reject(new Error('API error')) : Promise.resolve({ id: 'entry', status: result === 'missing' ? undefined : result }) })
  try {
    await act(async () => t.root.render(<Harness params={t.params} />))
    await act(async () => t.container.querySelectorAll('button')[1].click())
    expect(t.complete).not.toHaveBeenCalled()
    expect(t.navigate).not.toHaveBeenCalled()
    expect(t.setPending).not.toHaveBeenCalled()
    expect(notices.error).toHaveBeenCalledOnce()
    expect(notices.dismiss).toHaveBeenCalledWith('loading')
    await act(async () => t.container.querySelectorAll('button')[1].click())
    expect(t.submit).toHaveBeenCalledTimes(2)
    expect(t.setPending).toHaveBeenCalledWith(false)
  } finally { await act(async () => t.root.unmount()) }
})
