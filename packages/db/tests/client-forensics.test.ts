import { afterEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ clients: [] as any[] }))
vi.mock('../generated/client/index.js', () => ({
  PrismaClient: class {
    middleware: any
    listeners: Record<string, (...args: any[]) => void> = {}
    $queryRaw = vi.fn(async () => [])
    $disconnect = vi.fn(async () => undefined)
    constructor() { state.clients.push(this) }
    $on(event: string, callback: (...args: any[]) => void) { this.listeners[event] = callback }
    $use(callback: unknown) { this.middleware = callback }
    $transaction(callback: (tx: unknown) => Promise<unknown>) { return callback({}) }
  },
}))

function clearSingleton() {
  const globalState = globalThis as typeof globalThis & { prisma?: unknown; __starwayDbKeepAliveInterval?: NodeJS.Timeout }
  if (globalState.__starwayDbKeepAliveInterval) clearInterval(globalState.__starwayDbKeepAliveInterval)
  delete globalState.prisma
  delete globalState.__starwayDbKeepAliveInterval
}

afterEach(() => {
  clearSingleton()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetModules()
  state.clients.length = 0
})

describe('Prisma pool forensic diagnostics', () => {
  it('reports pending operations and running transactions on P2024 without logging input values or changing the error', async () => {
    vi.stubEnv('NODE_ENV', 'test')
    vi.stubEnv('DB_FORENSIC_LOGGING', 'true')
    vi.stubEnv('DATABASE_URL', 'postgresql://user:password@db.example.test:5432/test')
    vi.stubEnv('DIRECT_URL', 'postgresql://user:password@db.example.test:5432/test')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { prisma } = await import('../src/client.js')
    const client = state.clients[0]
    client.listeners.query({ query: 'SELECT PRIVATE_VALUE', duration: 600, target: 'PRIVATE_TARGET' })
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    const transaction = prisma.$transaction(async () => held)
    const params = { model: 'User', action: 'findUnique', runInTransaction: false, args: { secret: 'PRIVATE_VALUE' }, dataPath: [] }
    const waiting = client.middleware(params, () => held)
    const timeout = Object.assign(new Error('sensitive provider details'), { code: 'P2024' })
    const failed = client.middleware({ ...params, model: 'NotificationJob', action: 'findMany' }, async () => { throw timeout })
    await expect(failed).rejects.toBe(timeout)
    const report = JSON.parse(warn.mock.calls.find(([message]) => message === '[DB_FORENSIC_P2024]')?.[1] as string)
    expect(report.pendingCount).toBe(3)
    expect(report.pending).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'transaction', phase: 'running', operation: 'interactive' }),
      expect.objectContaining({ kind: 'query', operation: 'User.findUnique' }),
      expect.objectContaining({ kind: 'query', operation: 'NotificationJob.findMany' }),
    ]))
    expect(JSON.stringify(warn.mock.calls)).not.toContain('PRIVATE_VALUE')
    expect(JSON.stringify(warn.mock.calls)).not.toContain('PRIVATE_TARGET')
    expect(JSON.stringify(warn.mock.calls)).not.toContain('sensitive provider details')
    expect(state.clients).toHaveLength(1)
    expect(client.$queryRaw).not.toHaveBeenCalled()
    client.listeners.error({ message: 'connection closed' })
    expect(state.clients).toHaveLength(1)
    expect(client.$queryRaw).not.toHaveBeenCalled()
    release()
    await Promise.all([transaction, waiting])
  })

  it('does not install diagnostic middleware or create a forensic client when disabled', async () => {
    vi.stubEnv('NODE_ENV', 'test')
    vi.stubEnv('DB_FORENSIC_LOGGING', 'false')
    vi.stubEnv('DATABASE_URL', 'postgresql://user:password@db.example.test:5432/test')
    vi.stubEnv('DIRECT_URL', 'postgresql://user:password@db.example.test:5432/test')
    await import('../src/client.js')
    expect(state.clients).toHaveLength(1)
    expect(state.clients[0].middleware).toBeUndefined()
  })
})
