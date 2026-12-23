// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import JourneySection from '@/features/daily-cycle/components/JourneySection'

const api = vi.hoisted(() => ({
  subscription: { isActive: true, currentPeriodStart: '2026-10-02T12:00:00Z' },
  entry: undefined as unknown,
  tasks: [] as unknown[],
  trialLoading: false,
}))

vi.mock('@/features/auth/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }))
vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({
  useSessionOrchestrator: () => ({ appState: 'authenticated' }),
}))
vi.mock('@/features/auth/hooks/useSystemState', () => ({
  useSystemState: () => ({
    subscription: api.subscription,
    subscriptionActive: api.subscription.isActive,
    hasCoreAccess: true,
    getModuleAccess: () => undefined,
  }),
}))
vi.mock('@/features/auth/services/auth.api', () => ({
  useGetTelegramLinkUrlQuery: () => ({}),
  useGetTelegramStatusQuery: () => ({}),
}))
vi.mock('@/features/auth/services/deeplinks.api', () => ({ useGenerateDeepLinkMutation: () => [vi.fn(), {}] }))
vi.mock('@/features/daily-cycle/services/daily.api', () => ({
  useRetryDayAnalysisMutation: () => [vi.fn(), {}],
  useGetTodayEntryQuery: () => ({ data: api.entry }),
  useGetDailyHistoryQuery: () => ({}),
  useSkipPreviousDayMutation: () => [vi.fn(), {}],
}))
vi.mock('@/features/goals/services/goals.api', () => ({ useGetGoalsQuery: () => ({}) }))
vi.mock('@/features/microTask/hooks/useMicroTasks', () => ({ useMicroTasks: () => ({ tasks: api.tasks }) }))
vi.mock('@/features/notifications/services/notifications.api', () => ({
  useSendSessionHandoffMutation: () => [vi.fn(), {}],
}))
vi.mock('@/features/trial/services/trial.api', () => ({ useGetTrialStatusQuery: () => ({ isLoading: api.trialLoading }) }))
vi.mock('@/features/web-map/services/web-map.api', () => ({ useGetWebMapQuery: () => ({}) }))
vi.mock('@/features/wheel/services/wheel.api', () => ({ useGetLatestWheelAssessmentQuery: () => ({}) }))
vi.mock('@/features/zoom/services/zoom.api', () => ({ useGetUpcomingSessionQuery: () => ({}) }))

const date = '2026-11-25T12:00:00Z'
const morning = {
  morning: { identity: 'Відповідь' },
  morningMeta: { completedAt: date },
  finalizedAt: date,
  finalizedSession: 'morning',
}
const noop = () => undefined

describe('JourneySection daily cycle progress', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(date))
    api.entry = undefined
    api.tasks = []
    api.trialLoading = false
  })

  afterEach(() => vi.useRealTimers())

  it('keeps hook order as trial loading finishes', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    const root = createRoot(container)
    const screen = <MemoryRouter><JourneySection onOpenWheelFrame={noop} onOpenCycle={noop} onOpenMicroTasks={noop} onLockedOpen={noop} onOpenRecoveryDay={noop} onOpenFirstIncompleteRecoveryStep={noop} /></MemoryRouter>
    try {
      api.trialLoading = true
      await act(async () => root.render(screen))
      expect(container.textContent).toContain('Завантажуємо твій шлях')
      api.trialLoading = false
      await act(async () => root.render(<MemoryRouter><JourneySection onOpenWheelFrame={noop} onOpenCycle={noop} onOpenMicroTasks={noop} onLockedOpen={noop} onOpenRecoveryDay={noop} onOpenFirstIncompleteRecoveryStep={noop} /></MemoryRouter>))
      expect(container.textContent).toContain('МІЙ ШЛЯХ')
    } finally {
      await act(async () => root.unmount())
      vi.unstubAllGlobals()
    }
  })

  it.each([
    { label: 'no daily entry', content: undefined, taskStatus: undefined, percent: 0 },
    { label: 'completed morning with a pending task', content: morning, taskStatus: 'PENDING', percent: 25 },
    {
      label: 'completed cycle',
      content: {
        ...morning,
        evening: { reflection: 'Підсумок' },
        eveningMeta: { completedAt: date },
        finalizedAt: date,
        finalizedSession: 'evening',
      },
      taskStatus: 'COMPLETED',
      percent: 100,
    },
  ])('renders $percent% on subscription day 55 for $label', ({ content, taskStatus, percent }) => {
    if (content) api.entry = { id: 'entry-1', date, content }
    if (taskStatus) {
      api.tasks = [{ id: 'task-1', createdAt: date, generatedFromEntryId: 'entry-1', status: taskStatus }]
    }

    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(
      <MemoryRouter>
        <JourneySection
          onOpenWheelFrame={noop}
          onOpenCycle={noop}
          onOpenMicroTasks={noop}
          onLockedOpen={noop}
          onOpenRecoveryDay={noop}
          onOpenFirstIncompleteRecoveryStep={noop}
        />
      </MemoryRouter>,
    )

    expect(container.textContent).toContain('ДЕНЬ 55 · МІЙ ШЛЯХ')
    expect(container.textContent).toContain(`Прогрес ${percent}%`)
    expect(container.querySelector<HTMLElement>('[role="progressbar"] > div')?.style.width).toBe(`${percent}%`)
  })
})
