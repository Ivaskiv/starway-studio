import { afterEach, describe, expect, it, vi } from 'vitest'

const getRefreshTokenMock = vi.fn<() => string | null>(() => null)
const isTelegramMiniAppMock = vi.fn<(pathname?: string) => boolean>(() => false)

vi.mock('@/features/auth/services/auth.slice', () => ({
  clearAuth: vi.fn(() => ({ type: 'auth/clearAuth' })),
  setCredentials: vi.fn((payload: unknown) => ({ type: 'auth/setCredentials', payload })),
}))

vi.mock('@/features/auth/services/token', () => ({
  getRefreshToken: () => getRefreshTokenMock(),
  hasSessionHint: vi.fn(() => false),
}))

vi.mock('@/features/social/utils/telegramWebApp', () => ({
  isTelegramMiniApp: (pathname?: string) => isTelegramMiniAppMock(pathname),
}))

vi.mock('@/app/tagTypes', () => ({
  TAG_TYPES: [],
}))

describe('resolveApiUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('uses the Render production fallback when remote mode has no explicit API url', async () => {
    vi.stubEnv('VITE_API_MODE', 'remote')
    vi.stubEnv('VITE_API_BASE_URL', '')
    vi.stubEnv('VITE_API_URL', '')

    const { resolveApiUrl } = await import('./api')

    expect(resolveApiUrl('/access/state')).toBe('https://starway-api.onrender.com/api/access/state')
  })

  it('prefers an explicit remote API base url when it is configured', async () => {
    vi.stubEnv('VITE_API_MODE', 'remote')
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com')

    const { resolveApiUrl } = await import('./api')

    expect(resolveApiUrl('/access/state')).toBe('https://api.example.com/api/access/state')
  })

  it('keeps the same zoom endpoint path in local and remote modes', async () => {
    vi.stubEnv('VITE_API_MODE', 'local')
    let module = await import('./api')
    const localUrl = module.resolveApiUrl('/zoom/week')

    vi.resetModules()
    vi.stubEnv('VITE_API_MODE', 'remote')
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com')
    module = await import('./api')
    const remoteUrl = module.resolveApiUrl('/zoom/week')

    expect(new URL(localUrl, 'https://local.example').pathname).toBe('/api/zoom/week')
    expect(new URL(remoteUrl).pathname).toBe('/api/zoom/week')
  })

  it('keeps the agent prompt read path on the local API origin', async () => {
    vi.stubEnv('VITE_API_MODE', 'local')

    const { resolveApiUrl } = await import('./api')

    expect(resolveApiUrl('/admin/agents/sales/prompt')).toBe('/api/admin/agents/sales/prompt')
  })

  it('forces localhost browser origins onto the local /api contract even if remote env is stale', async () => {
    vi.stubEnv('VITE_API_MODE', '')
    vi.stubEnv('VITE_API_BASE_URL', 'https://starway-api.onrender.com/api')
    vi.stubGlobal('window', {
      location: {
        hostname: 'localhost',
      },
    })

    const { resolveApiUrl } = await import('./api')

    expect(resolveApiUrl('/auth/login')).toBe('/api/auth/login')
    expect(resolveApiUrl('/admin/agents/sales/prompt')).toBe('/api/admin/agents/sales/prompt')
  })

  it('defaults development builds to the local /api owner even when VITE_API_URL is stale', async () => {
    vi.stubEnv('VITE_API_MODE', '')
    vi.stubEnv('VITE_API_BASE_URL', '')
    vi.stubEnv('VITE_API_URL', 'https://starway-api.onrender.com')

    const { resolveApiUrl } = await import('./api')

    expect(resolveApiUrl('/auth/login')).toBe('/api/auth/login')
    expect(resolveApiUrl('/access/state')).toBe('/api/access/state')
  })
})

describe('Mini App authenticated transport', () => {
  const user = {
    id: 'telegram-user',
    role: 'USER',
    telegramUserId: '630111093',
  }

  afterEach(() => {
    vi.clearAllMocks()
    getRefreshTokenMock.mockReset()
    getRefreshTokenMock.mockReturnValue(null)
    isTelegramMiniAppMock.mockReset()
    isTelegramMiniAppMock.mockReturnValue(false)
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  async function loadBaseQuery(accessToken: string | null) {
    vi.stubEnv('VITE_API_MODE', 'remote')
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com')
    vi.stubGlobal('window', {
      location: { pathname: '/miniapp/zoom-calendar', hostname: 'miniapp.example.com', search: '' },
      Telegram: { WebApp: { initData: 'signed-init-data' } },
    })
    isTelegramMiniAppMock.mockReturnValue(true)

    const state = {
      auth: { accessToken, user },
    }
    const dispatch = vi.fn((action: { type?: string; payload?: { accessToken?: string; user?: typeof user } }) => {
      if (action.type === 'auth/setCredentials' && action.payload?.accessToken) {
        state.auth.accessToken = action.payload.accessToken
      }
      return action
    })
    const api = {
      getState: () => state,
      dispatch,
    }
    const { baseQueryWithReauth } = await import('./api')
    return { api, baseQueryWithReauth }
  }

  it('uses the established Bearer session for protected Mini App requests', async () => {
    const requests: Request[] = []
    vi.stubGlobal('fetch', vi.fn(async (request: Request) => {
      requests.push(request)
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }))
    const { api, baseQueryWithReauth } = await loadBaseQuery('valid-jwt')

    await baseQueryWithReauth('/protected', api as never, {})

    expect(requests).toHaveLength(1)
    expect(requests[0].headers.get('Authorization')).toBe('Bearer valid-jwt')
  })

  it('retries a rejected Mini App request with the newly refreshed Bearer token', async () => {
    getRefreshTokenMock.mockReturnValue('refresh-token')
    const requests: Request[] = []
    vi.stubGlobal('fetch', vi.fn(async (request: Request) => {
      requests.push(request)
      if (new URL(request.url).pathname === '/api/auth/refresh') {
        return new Response(JSON.stringify({ accessToken: 'new-jwt', refreshToken: 'next-refresh', user }), { status: 200 })
      }
      if (requests.filter(candidate => new URL(candidate.url).pathname === '/api/protected').length === 1) {
        return new Response(JSON.stringify({ message: 'expired' }), { status: 401 })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }))
    const { api, baseQueryWithReauth } = await loadBaseQuery('expired-jwt')

    await baseQueryWithReauth('/protected', api as never, {})

    expect(requests.map(request => [new URL(request.url).pathname, request.headers.get('Authorization')])).toEqual([
      ['/api/protected', 'Bearer expired-jwt'],
      ['/api/auth/refresh', 'Bearer expired-jwt'],
      ['/api/protected', 'Bearer new-jwt'],
    ])
  })

  it('shares a concurrent failed refresh and does not authenticate rejected requests', async () => {
    getRefreshTokenMock.mockReturnValue('refresh-fixture')
    const paths: string[] = []
    let releaseRefresh!: () => void
    const refreshGate = new Promise<void>(resolve => { releaseRefresh = resolve })
    vi.stubGlobal('fetch', vi.fn(async (request: Request) => {
      const path = new URL(request.url).pathname
      paths.push(path)
      if (path === '/api/auth/refresh') await refreshGate
      return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } })
    }))
    const { api, baseQueryWithReauth } = await loadBaseQuery('expired-fixture')
    const first = baseQueryWithReauth('/protected', api as never, {})
    const second = baseQueryWithReauth('/protected', api as never, {})
    await vi.waitFor(() => expect(paths.filter(path => path === '/api/auth/refresh')).toHaveLength(1))
    releaseRefresh()
    const results = await Promise.all([first, second])
    expect(paths.filter(path => path === '/api/auth/refresh')).toHaveLength(1)
    expect(paths.filter(path => path === '/api/auth/telegram')).toHaveLength(1)
    expect(results.every(result => result.error?.status === 401)).toBe(true)
    expect(api.dispatch.mock.calls.filter(([action]) => action.type === 'auth/setCredentials')).toHaveLength(0)
  })

  it('keeps initData transport for unauthenticated Telegram bootstrap and explicit token skips', async () => {
    const requests: Request[] = []
    vi.stubGlobal('fetch', vi.fn(async (request: Request) => {
      requests.push(request)
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }))
    const { api, baseQueryWithReauth } = await loadBaseQuery(null)

    await baseQueryWithReauth({
      url: '/auth/telegram',
      method: 'POST',
      headers: { 'x-skip-access-token': '1' },
      body: { initData: 'signed-init-data' },
    }, api as never, {})

    expect(requests[0].headers.get('Authorization')).toBe('tma signed-init-data')
    expect(requests[0].headers.get('x-skip-access-token')).toBeNull()
  })

  it('keeps non-Mini App requests on their existing Bearer path', async () => {
    const requests: Request[] = []
    vi.stubGlobal('fetch', vi.fn(async (request: Request) => {
      requests.push(request)
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }))
    const { api, baseQueryWithReauth } = await loadBaseQuery('web-jwt')
    isTelegramMiniAppMock.mockReturnValue(false)

    await baseQueryWithReauth('/protected', api as never, {})

    expect(requests[0].headers.get('Authorization')).toBe('Bearer web-jwt')
  })
})
