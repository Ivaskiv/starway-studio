import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ show: vi.fn(), onClick: vi.fn(), hide: vi.fn() }))

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useEffect: (effect: () => void) => { effect() },
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [value, vi.fn()],
}))
vi.mock('@/features/auth/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: true }) }))
vi.mock('@/features/auth/context/AuthRestoreContext', () => ({ useAuthRestoreStatus: () => 'authenticated' }))
vi.mock('@/features/social/utils/telegramWebApp', () => ({ signalTelegramWebAppReady: vi.fn() }))

import { useMiniAppTelegram } from '@/features/social/hooks/useMiniAppTelegram'

describe('Mini App native button', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('window', { location: { hostname: 'localhost' } })
    vi.stubGlobal('Telegram', { WebApp: { MainButton: state, initData: '', initDataUnsafe: {} } })
  })

  it('does not show or register the unrelated default Continue button', () => {
    useMiniAppTelegram({ page: 'tracker', onOpenMentor: vi.fn(), onOpenStarway: vi.fn() })
    expect(state.show).not.toHaveBeenCalled()
    expect(state.onClick).not.toHaveBeenCalled()
  })
})
