import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  save: vi.fn(),
  complete: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
}))

vi.mock('@/db/client.ts', () => ({
  prisma: {
    abTestAttempt: {
      findFirst: mocks.findFirst,
      findMany: mocks.findMany,
    },
  },
}))

vi.mock('@/modules/ab-test/attempts.service.ts', () => ({
  AbTestAttemptError: class extends Error {
    constructor(public readonly code: string) {
      super(code)
    }
  },
  startAbTestAttempt: mocks.start,
  saveAbTestAttemptAnswer: mocks.save,
  completeAbTestAttempt: mocks.complete,
}))

vi.mock('@/products/ab-system/telegram/handler.ts', () => ({
  persistCanonicalCompletedAbTestProgress: vi.fn(),
}))

vi.mock('@/core/orchestrator/testOrchestrator.ts', () => ({
  testOrchestrator: {
    onTestCompleted: vi.fn(),
  },
}))

vi.mock('@/modules/auth/server-user.ts', () => ({
  getServerUser: vi.fn(),
}))

import router from '@/modules/ab-test/routes'
import { AbTestAttemptError } from '@/modules/ab-test/attempts.service'

const routes = [
  ['post', '/attempts'],
  ['get', '/attempts'],
  ['get', '/attempts/active'],
  ['get', '/attempts/:id'],
  ['put', '/attempts/:id/answer'],
  ['post', '/attempts/:id/complete'],
] as const

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  }
}

async function call(
  method: string,
  path: string,
  request: Record<string, unknown> = {},
) {
  const layer = (router as any).stack.find(
    (item: any) =>
      item.route?.path === path &&
      item.route.methods[method],
  )

  expect(layer).toBeDefined()

  const res = response()
  const next = vi.fn()

  await layer.route.stack.at(-1).handle({
    user: { id: 'owner' },
    params: { id: 'attempt-1' },
    query: {},
    body: {},
    ...request,
  }, res, next)

  return { res, next }
}

describe('Authorized retest API', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it.each(routes)(
    'rejects unauthenticated %s %s',
    async (method, path) => {
      const { res } = await call(method, path, {
        user: undefined,
      })

      expect(res.status).toHaveBeenCalledWith(401)

      for (const mock of Object.values(mocks)) {
        expect(mock).not.toHaveBeenCalled()
      }
    },
  )

  it('starts only for the authenticated owner', async () => {
    mocks.start.mockResolvedValue({ id: 'attempt-1' })

    await call('post', '/attempts', {
      body: { userId: 'other' },
    })

    expect(mocks.start).toHaveBeenCalledWith('owner')
  })

  it('scopes active drafts to the owner', async () => {
    mocks.findFirst.mockResolvedValue(null)

    const { res } = await call(
      'get', '/attempts/active',
    )

    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: { userId: 'owner', status: 'DRAFT' },
    })

    expect(res.json).toHaveBeenCalledWith({
      attempt: null,
    })
  })

  it('does not expose another owner attempt', async () => {
    mocks.findFirst.mockResolvedValue(null)

    const { res } = await call(
      'get', '/attempts/:id',
    )

    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: { id: 'attempt-1', userId: 'owner' },
    })

    expect(res.status).toHaveBeenCalledWith(404)
  })

  it('returns only owner completed history with pagination', async () => {
    mocks.findMany.mockResolvedValue(
      Array.from({ length: 21 }, (_, i) => ({
        id: `attempt-${i}`,
      })),
    )

    const { res } = await call('get', '/attempts', {
      query: { page: '2', userId: 'other' },
    })

    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'owner',
          status: 'COMPLETED',
        },
        skip: 20,
        take: 21,
      }),
    )

    const result = res.json.mock.calls[0][0]

    expect(result.attempts).toHaveLength(20)
    expect(result.hasMore).toBe(true)
    expect(result.page).toBe(2)
  })

  it.each(['0', '-1', '1.5', 'invalid'])(
    'rejects invalid page %s',
    async page => {
      const { res } = await call(
        'get', '/attempts', {
          query: { page },
        },
      )

      expect(res.status).toHaveBeenCalledWith(400)
      expect(mocks.findMany).not.toHaveBeenCalled()
    },
  )

  it.each([-1, 1.5, '2', null])(
    'rejects invalid answer revision %s',
    async revision => {
      const { res } = await call(
        'put', '/attempts/:id/answer', {
          body: {
            revision,
            questionId: 'q1',
            answerId: 'state',
          },
        },
      )

      expect(res.status).toHaveBeenCalledWith(400)
      expect(mocks.save).not.toHaveBeenCalled()
    },
  )

  it('rejects invalid completion revision', async () => {
    const { res } = await call(
      'post', '/attempts/:id/complete', {
        body: { revision: -1 },
      },
    )

    expect(res.status).toHaveBeenCalledWith(400)
    expect(mocks.complete).not.toHaveBeenCalled()
  })

  it('saves answers only for the authenticated owner', async () => {
    mocks.save.mockResolvedValue({ revision: 3 })

    await call('put', '/attempts/:id/answer', {
      body: {
        userId: 'other',
        revision: 2,
        questionId: 'q1',
        answerId: 'state',
      },
    })

    expect(mocks.save).toHaveBeenCalledWith({
      userId: 'owner',
      attemptId: 'attempt-1',
      revision: 2,
      questionId: 'q1',
      answerId: 'state',
    })
  })

  it('returns HTTP 409 for stale autosave', async () => {
    mocks.save.mockRejectedValue(
      new AbTestAttemptError('REVISION_CONFLICT'),
    )

    const { res } = await call(
      'put', '/attempts/:id/answer', {
        body: {
          revision: 2,
          questionId: 'q1',
          answerId: 'state',
        },
      },
    )

    expect(res.status).toHaveBeenCalledWith(409)
    expect(res.json).toHaveBeenCalledWith({
      error: 'REVISION_CONFLICT',
    })
  })

  it('completes only for the authenticated owner', async () => {
    mocks.complete.mockResolvedValue({
      status: 'COMPLETED',
    })

    await call('post', '/attempts/:id/complete', {
      body: { revision: 8, userId: 'other' },
    })

    expect(mocks.complete).toHaveBeenCalledWith({
      userId: 'owner',
      attemptId: 'attempt-1',
      revision: 8,
    })
  })

  it('returns HTTP 404 for foreign completion', async () => {
    mocks.complete.mockRejectedValue(
      new AbTestAttemptError('NOT_FOUND'),
    )

    const { res } = await call(
      'post', '/attempts/:id/complete', {
        body: { revision: 8 },
      },
    )

    expect(res.status).toHaveBeenCalledWith(404)
  })
})
