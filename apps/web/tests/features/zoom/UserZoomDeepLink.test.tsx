// @vitest-environment jsdom
import { createElement, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ZoomCalendarSession } from '@/features/zoom/zoom.types'

const state = vi.hoisted(() => ({ sessions: undefined as ZoomCalendarSession[] | undefined }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mutation = () => [vi.fn(), { isLoading: false, isFetching: false }]
vi.mock('@/features/subscription/components/TestPaymentButton', () => ({ TestPaymentButton: () => null }))
vi.mock('@/features/microTask/hooks/useMicroTasks', () => ({ useMicroTasks: () => ({ tasks: [] }) }))

vi.mock('@/features/daily-cycle/services/daily.api', () => ({
  useGetDailyHistoryQuery: () => ({ data: undefined }),
}))

vi.mock('@/features/gamification/services/gamification.api', () => ({
  useGetPathQuery: () => ({ data: undefined }),
}))

vi.mock('@/features/auth/services/accessApi', () => ({
  useGetFocusSimulationQuery: () => ({ data: undefined }),
  useActivateFocusSimulationMutation: () => [vi.fn(), { isLoading: false, isError: false }],
}))

vi.mock('@/app/hooks', () => ({ useAppSelector: (selector: (s: unknown) => unknown) => selector({ auth: { user: { id: 'user-1', role: 'USER', activeRole: 'USER', firstName: 'User' }, role: 'USER' } }) }))
vi.mock('@/features/auth/services/auth.slice', () => ({ selectCurrentUser: (s: any) => s.auth.user, selectUserRole: (s: any) => s.auth.role }))
vi.mock('@/features/auth/context/SessionOrchestratorContext', () => ({ useSessionOrchestrator: () => ({ authRestoreStatus: 'ready', restoreSession: vi.fn() }) }))
vi.mock('@/components/miniapp/MiniAppLayout', () => ({ default: ({ children }: any) => children }))
vi.mock('@/features/zoom/CoachZoomPanel', () => ({ CoachZoomPanel: () => null }))
vi.mock('@/features/auth/hooks/useSystemState', () => ({ useSystemState: () => ({ getModuleAccess: () => ({ isLocked: true }), state: { products: { owned: [], subscribed: [] } }, zoomAccess: { hasFocus: true }, isLoading: false }) }))
vi.mock('@/features/notifications/services/notifications.api', () => ({ useGetNotificationsQuery: () => ({ data: [] }), useMarkNotificationReadMutation: mutation }))
vi.mock('@/features/admin/services/ownership.api', () => ({ useGetUsersQuery: () => ({ data: [] }) }))
vi.mock('@/features/zoom/zoom.api', () => ({
  useGetCalendarSessionsQuery: () => ({ data: state.sessions, refetch: vi.fn() }),
  useGetLeaderboardQuery: () => ({ data: [] }), useGetPendingSwapsQuery: () => ({ data: [] }),
  useGetIndividualAvailabilityQuery: () => ({ data: [], refetch: vi.fn() }), useGetIndividualAvailabilitySummaryQuery: () => ({ data: [] }),
  useGetAvailablePrivateSlotsQuery: () => ({ data: [] }),
  useAcceptBattleMutation: mutation, useDeclineBattleMutation: mutation, useLogBattleProgressMutation: mutation,
  useAcceptSwapMutation: mutation, useDeclineSwapMutation: mutation, useCreateUserIndividualRequestMutation: mutation,
  useBookSlotMutation: mutation, useUnbookSlotMutation: mutation, useBookPrivateSlotMutation: mutation,
  useCancelPrivateBookingMutation: mutation, useCancelZoomCommerceRequestMutation: mutation, useCompleteZoomSessionMutation: mutation,
  useLazyGetZoomCompletionDraftQuery: mutation, useCreateSwapRequestMutation: mutation, useSaveSelfReportedAttendanceMutation: mutation,
  useCancelZoomSessionMutation: mutation, useCreateZoomSessionMutation: mutation, useUpdateZoomSessionMutation: mutation,
  useInitiateBattleMutation: mutation, useGetEligibleOpponentsQuery: () => ({ data: [] }),
}))
vi.mock('@/features/zoom/services/zoom.api', () => ({
  useGetMySessionsQuery: () => ({ data: { sessions: [], previousSessionRecap: null, latestWeeklyReport: null }, refetch: vi.fn() }),
  useGetAttendeesQuery: () => ({ data: [] }), useRegisterAttendeeMutation: mutation, useSubmitBookingQuestionMutation: mutation,
}))

const session = (id: string, topic: string): ZoomCalendarSession => ({
  id, topic, scheduledAt: '2099-11-20T12:00:00.000Z', status: 'SCHEDULED', type: 'group',
  zoomLink: '', isMyBooking: true, canEdit: false,
} as ZoomCalendarSession)
let root: Root | undefined
let container: HTMLDivElement
async function render(path: string) {
  const { default: Route } = await import('@/features/zoom/routes/MiniAppCalendarRoute')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  const update = async () => { await act(async () => root!.render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Route)))) }
  await update()
  return update
}
afterEach(async () => { if (root) await act(async () => root!.unmount()); root = undefined; container?.remove(); state.sessions = undefined })
describe('USER calendar session deep link', () => {
  it('opens only the requested session details after sessions load and does not reopen on refresh', async () => {
    const update = await render('/miniapp/zoom-calendar?zoomRole=user&sessionId=target')
    expect(container.querySelector('[aria-label="Закрити деталі сесії"]')).toBeNull()
    state.sessions = [session('other', 'Інша сесія'), session('target', 'Цільова сесія')]
    await update()
    const dialog = container.querySelector('[aria-label="Закрити деталі сесії"]')?.parentElement
    expect(dialog?.textContent).toContain('Цільова сесія')
    expect(dialog?.textContent).not.toContain('Інша сесія')
    await act(async () => (container.querySelector('[aria-label="Закрити деталі сесії"]') as HTMLButtonElement).click())
    await update()
    expect(container.querySelector('[aria-label="Закрити деталі сесії"]')).toBeNull()
  })
  it.each(['/miniapp/zoom-calendar?zoomRole=user', '/miniapp/zoom-calendar?zoomRole=user&sessionId=unknown'])('leaves the calendar unselected for %s', async (path) => {
    state.sessions = [session('other', 'Інша сесія')]
    await render(path)
    expect(container.querySelector('[aria-label="Закрити деталі сесії"]')).toBeNull()
    expect(container.textContent).toContain('Zoom Календар')
  })
})
