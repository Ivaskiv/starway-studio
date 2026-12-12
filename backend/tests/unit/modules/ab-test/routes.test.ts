import { beforeEach, describe, expect, it, vi } from 'vitest'

const onTestCompletedMock = vi.fn()
const userUpdateMock = vi.fn()
const userFindUniqueMock = vi.fn()
const loadAbTestProgressMock = vi.fn()
const saveAbTestProgressMock = vi.fn()
const persistCanonicalCompletedAbTestProgressMock = vi.fn()
const getServerUserMock = vi.fn()
const loadUserUiSettingsMock = vi.fn()
const getProgressFromSettingsMock = vi.fn()

vi.mock('@/db/client.ts', () => ({
  prisma: {
    user: {
      update: userUpdateMock,
      findUnique: userFindUniqueMock,
    },
  },
}))

vi.mock('@/core/orchestrator/testOrchestrator.ts', () => ({
  testOrchestrator: {
    onTestCompleted: onTestCompletedMock,
  },
}))

vi.mock('@/products/ab-system/content/abTest.questions.ts', () => ({
  AB_TEST_QUESTION_ORDER: ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8'],
  getAbTestQuestion: vi.fn((questionId: string) => ({
    question_id: questionId,
    prompt: `Prompt ${questionId}`,
    behavioral_type: 'ACTION',
    next_question_id: null,
    answers: [
      {
        id: 'action',
        text: 'Action',
      },
    ],
  })),
  getAbTestAnswer: vi.fn((questionId: string, answerId: string) => ({
    id: answerId,
    text: `Answer ${questionId}`,
    score: 5,
    category: 'action',
  })),
}))

vi.mock('@/products/ab-system/telegram/progress.ts', () => ({
  getAbTestProgressFromUiSettings: (...args: unknown[]) => getProgressFromSettingsMock(...args),
  loadAbTestProgress: (...args: unknown[]) => loadAbTestProgressMock(...args),
  loadUserUiSettings: (...args: unknown[]) => loadUserUiSettingsMock(...args),
  saveAbTestProgress: (...args: unknown[]) => saveAbTestProgressMock(...args),
}))

vi.mock('@/products/ab-system/telegram/handler.ts', () => ({
  persistCanonicalCompletedAbTestProgress: (...args: unknown[]) =>
    persistCanonicalCompletedAbTestProgressMock(...args),
}))

vi.mock('@/core/state-machine/testFoundation.ts', () => ({
  resolveCanonicalTestResult: vi.fn(() => ({
    type: 'ACTION',
    dominantScore: 12,
    categoryBreakdown: {
      state: 1,
      goal: 2,
      choice: 2,
      decision: 3,
      action: 4,
    },
  })),
}))

vi.mock('@/core/behavioral/buildBehavioralNarrative.ts', () => ({
  buildBehavioralNarrative: vi.fn(() => 'narrative'),
}))

vi.mock('@/core/behavioral/behavioralSnapshot.ts', () => ({
  buildBehavioralSnapshot: vi.fn(() => ({ snapshot: true })),
}))

vi.mock('@/modules/users/runtime/resolveUserLifecycle.ts', () => ({
  resolveUserLifecycle: vi.fn(() => ({ value: 'TEST_DONE' })),
}))

vi.mock('@/modules/auth/server-user.ts', () => ({
  getServerUser: (...args: unknown[]) => getServerUserMock(...args),
}))

describe('persistTestOutcome', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.JWT_ACCESS_SECRET = 'test-access-secret'
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret'
    onTestCompletedMock.mockResolvedValue(undefined)
    userUpdateMock.mockResolvedValue({})
    userFindUniqueMock.mockResolvedValue(null)
    loadAbTestProgressMock.mockResolvedValue({
      status: 'active',
      stage: 'S2_TEST_QUESTIONS',
      revision: 4,
      questions_shown: ['q1'],
      answers: [],
      result_key: null,
      current_question_id: 'q2',
      flow_state: 'QUESTIONS',
      last_callback_key: null,
      last_message_key: null,
      last_event_at: null,
    })
    saveAbTestProgressMock.mockResolvedValue(undefined)
    persistCanonicalCompletedAbTestProgressMock.mockResolvedValue({
      progress: {
        status: 'completed',
        stage: 'S3_TEST_RESULT',
        result_key: 'action',
      },
      resultKey: 'action',
    })
    getServerUserMock.mockResolvedValue(null)
  })

  it('persists canonical test completion before resetting the onboarding step', async () => {
    const { persistTestOutcome } = await import('@/modules/ab-test/routes.ts')

    await persistTestOutcome('user-1', {
      type: 'DECISION',
      dominantScore: 12,
      categoryBreakdown: {
        state: 1,
        goal: 2,
        choice: 3,
        decision: 4,
        action: 2,
      },
    })

    expect(onTestCompletedMock).toHaveBeenCalledWith('user-1', 'DECISION')
    expect(userUpdateMock).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        currentStep: 'START_FLOW',
      },
    })
  })

  it('delegates completed submit persistence to the canonical AB owner', async () => {
    const { default: router } = await import('@/modules/ab-test/routes.ts')
    const submitLayer = (router as any).stack.find(
      (layer: any) => layer.route?.path === '/submit'
    )
    const submitHandler = submitLayer.route.stack.at(-1).handle
    const req = {
      body: {
        answers: [
          { questionId: 'q1', answerId: 'action' },
          { questionId: 'q2', answerId: 'action' },
          { questionId: 'q3', answerId: 'action' },
          { questionId: 'q4', answerId: 'action' },
          { questionId: 'q5', answerId: 'action' },
          { questionId: 'q6', answerId: 'action' },
          { questionId: 'q7', answerId: 'action' },
          { questionId: 'q8', answerId: 'action' },
        ],
      },
      user: { id: 'user-1' },
    } as any
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as any

    await submitHandler(req, res)

    expect(persistCanonicalCompletedAbTestProgressMock).toHaveBeenCalledTimes(1)
    expect(persistCanonicalCompletedAbTestProgressMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        progress: expect.objectContaining({
          status: 'active',
          stage: 'S2_TEST_QUESTIONS',
        }),
        answers: expect.arrayContaining([
          expect.objectContaining({ question_id: 'q1', answer_id: 'action' }),
          expect.objectContaining({ question_id: 'q8', answer_id: 'action' }),
        ]),
        questionsShown: ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8'],
        lastCallbackKey: 'web:ab_test_submit',
      }),
    )
    expect(saveAbTestProgressMock).not.toHaveBeenCalled()
  })

  it('returns only the authenticated owner’s persisted entry history without writes or entitlement checks', async () => {
    const { default: router } = await import('@/modules/ab-test/routes.ts')
    const handler = (router as any).stack.find((layer: any) => layer.route?.path === '/result').route.stack.at(-1).handle
    userFindUniqueMock.mockResolvedValue({ testResultType: 'ACTION' })
    loadUserUiSettingsMock.mockResolvedValue({})
    getProgressFromSettingsMock.mockReturnValue({
      answers: [{ question_id: 'q1', answer_id: 'action', answered_at: '2026-01-02T00:00:00.000Z' }],
      focus_opened_at: '2026-01-03T00:00:00.000Z', payment_success_at: null,
    })
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await handler({ user: { id: 'owner' }, query: { includeHistory: '1', userId: 'other' } }, res)
    expect(userFindUniqueMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'owner' } }))
    expect(loadUserUiSettingsMock).toHaveBeenCalledWith('owner')
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ type: 'ACTION', history: expect.objectContaining({
      answers: [expect.objectContaining({ questionId: 'q1', answerId: 'action', question: 'Prompt q1', answer: 'Answer q1' })],
      report: null, narrative: null, focusOpenedAt: '2026-01-03T00:00:00.000Z',
    }) }))
    expect(userUpdateMock).not.toHaveBeenCalled()
    expect(saveAbTestProgressMock).not.toHaveBeenCalled()
  })

  it('rejects unauthenticated history requests without looking up user data', async () => {
    const { default: router } = await import('@/modules/ab-test/routes.ts')
    const handler = (router as any).stack.find((layer: any) => layer.route?.path === '/result').route.stack.at(-1).handle
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await handler({ query: { includeHistory: '1' } }, res)
    expect(res.status).toHaveBeenCalledWith(401)
    expect(userFindUniqueMock).not.toHaveBeenCalled()
  })

  it('keeps the existing result response unchanged when history is not requested', async () => {
    const { default: router } = await import('@/modules/ab-test/routes.ts')
    const handler = (router as any).stack.find((layer: any) => layer.route?.path === '/result').route.stack.at(-1).handle
    userFindUniqueMock.mockResolvedValue({ testResultType: 'ACTION' })
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await handler({ user: { id: 'owner' }, query: {} }, res)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ type: 'ACTION', nextAction: expect.any(String) }))
    expect(res.json.mock.calls[0][0]).not.toHaveProperty('history')
    expect(loadUserUiSettingsMock).not.toHaveBeenCalled()
  })

  it.each(['state', 'goal', 'choice', 'decision', 'action'] as const)('returns current catalog introduction for %s without writes', async (key) => {
    const { getAbTestResultDefinition, interpolateFirstName } = await import('@/products/ab-system/content/abTest.results.ts')
    const { default: router } = await import('@/modules/ab-test/routes.ts')
    const handler = (router as any).stack.find((layer: any) => layer.route?.path === '/result').route.stack.at(-1).handle
    const definition = getAbTestResultDefinition(key)
    userFindUniqueMock.mockResolvedValue({ testResultType: key })
    loadUserUiSettingsMock.mockResolvedValue({})
    getProgressFromSettingsMock.mockReturnValue({ status: 'active', answers: [] })
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await handler({ user: { id: 'owner' }, query: { includeHistory: '1', userId: 'other' } }, res)
    expect(res.json.mock.calls[0][0].currentResultDescription).toBe(interpolateFirstName(definition.msg1).replace(/\*\*/g, ''))
    expect(res.json.mock.calls[0][0].currentResultDescription).not.toContain(definition.msg1_audio)
    expect(userFindUniqueMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'owner' } }))
    expect(userUpdateMock).not.toHaveBeenCalled()
    expect(saveAbTestProgressMock).not.toHaveBeenCalled()
  })

  it('returns saved incomplete answers even when the result type is not yet available', async () => {
    const { default: router } = await import('@/modules/ab-test/routes.ts')
    const handler = (router as any).stack.find((layer: any) => layer.route?.path === '/result').route.stack.at(-1).handle
    userFindUniqueMock.mockResolvedValue({ testResultType: null })
    loadUserUiSettingsMock.mockResolvedValue({})
    getProgressFromSettingsMock.mockReturnValue({ status: 'active', answers: [{ question_id: 'q1', answer_id: 'action', answered_at: '2026-01-02' }] })
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await handler({ user: { id: 'owner' }, query: { includeHistory: '1' } }, res)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ history: expect.objectContaining({ status: 'active', answers: [expect.objectContaining({ questionId: 'q1' })] }) }))
  })

  it.each([
    [null, false, false],
    ['legacy-unknown', true, false],
    ['action', true, true],
    ['ACTION', true, true],
  ])('reports result presence and validity without writes', async (value, present, valid) => {
    const { default: router } = await import('@/modules/ab-test/routes.ts')
    const handler = (router as any).stack.find((layer: any) => layer.route?.path === '/result').route.stack.at(-1).handle
    userFindUniqueMock.mockResolvedValue({ testResultType: value, testCompletedAt: new Date('2026-01-01') })
    loadUserUiSettingsMock.mockResolvedValue({})
    getProgressFromSettingsMock.mockReturnValue({ status: 'active', answers: [] })
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await handler({ user: { id: 'owner' }, query: { includeHistory: '1', userId: 'other' } }, res)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ diagnostics: { resultTypePresent: present, resultTypeValid: valid, testCompletedAtPresent: true, savedAnswerCount: 0, completionState: 'active' } }))
    expect(userFindUniqueMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'owner' } }))
    expect(userUpdateMock).not.toHaveBeenCalled()
    expect(saveAbTestProgressMock).not.toHaveBeenCalled()
  })

  it.each(['state', 'goal', 'choice', 'decision', 'action', 'STATE', 'GOAL', 'CHOICE', 'DECISION', 'ACTION'])('reads stored result %s as its canonical type without modifying it', async (value) => {
    const { default: router } = await import('@/modules/ab-test/routes.ts')
    const handler = (router as any).stack.find((layer: any) => layer.route?.path === '/result').route.stack.at(-1).handle
    userFindUniqueMock.mockResolvedValue({ testResultType: value })
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await handler({ user: { id: 'owner' }, query: {} }, res)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ type: value.toUpperCase(), dominantBlock: value.toLowerCase() }))
    expect(userUpdateMock).not.toHaveBeenCalled()
  })

  it('rejects unknown stored result values', async () => {
    const { default: router } = await import('@/modules/ab-test/routes.ts')
    const handler = (router as any).stack.find((layer: any) => layer.route?.path === '/result').route.stack.at(-1).handle
    userFindUniqueMock.mockResolvedValue({ testResultType: 'not-a-result' })
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await handler({ user: { id: 'owner' }, query: {} }, res)
    expect(res.status).toHaveBeenCalledWith(404)
    expect(userUpdateMock).not.toHaveBeenCalled()
  })
})
