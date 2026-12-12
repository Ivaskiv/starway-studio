import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  map: vi.fn(),
  previousReview: vi.fn(),
  openAiCreate: vi.fn(),
  monthPlanUpsert: vi.fn(),
  gate: vi.fn(),
  user: vi.fn(),
}))

vi.mock('@/core/governance/featureFlags.js', () => ({ resolveFeatureGate: state.gate }))

vi.mock('@starway/db', () => ({
  prisma: {
    user: { findUnique: state.user },
    visionStatement: { findFirst: vi.fn() },
    annualStrategyMap: { findUnique: state.map },
    strategyGoal: { updateMany: vi.fn(), findFirst: vi.fn() },
    monthlyStrategyReview: { findUnique: state.previousReview, upsert: state.monthPlanUpsert },
  },
}))

vi.mock('@/lib/openai.js', () => ({
  openai: { chat: { completions: { create: state.openAiCreate } } },
}))

vi.mock('@/modules/web-map/notifications/telegram.js', () => ({ sendTelegramNotification: vi.fn() }))

const input = { year: 2026, month: 2, goalId: 'goal-owner' }

describe('prepareMonthPlanAiDraftRequest', () => {
  afterEach(() => vi.unstubAllEnvs())
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('NODE_ENV', 'development')
    state.user.mockResolvedValue({ role: 'SUPERADMIN' })
    state.gate.mockReturnValue({ enabled: false })
    state.map.mockResolvedValue({
      id: 'map-owner',
      status: 'active',
      userId: 'user-private-id',
      telegramId: 'telegram-private-id',
      email: 'private@example.test',
      payment: 'payment-private',
      visionAnswers: 'vision-private',
      goals: [{
        id: 'goal-owner',
        title: 'Збільшити стабільний дохід',
        monthlyActions: ['Провести 10 розмов', 'Щотижня вимірювати дохід'],
        progress: 25,
      }],
      monthlyReviews: [],
    })
    state.previousReview.mockResolvedValue({
      focus: 'Перевірити канал продажу',
      actions: ['Провести 5 розмов'],
      goalIds: ['goal-owner'],
      completedActions: ['Визначити аудиторію'],
      doneActions: [],
      skippedActions: [],
      missedActions: ['Підготувати пропозицію'],
    })
  })


  it('allows a development SUPERADMIN with consent and an owned goal', async () => {
    const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
    state.gate.mockReturnValue({ enabled: false })
    state.openAiCreate.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ focus: 'Focus', actions: ['First action', 'Second action'] }) } }] })
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).resolves.toMatchObject({ focus: 'Focus' })
    expect(state.user).toHaveBeenCalledWith({ where: { id: 'owner' }, select: { role: true } })
    expect(state.openAiCreate).toHaveBeenCalledOnce()
  })

  it('records only provider model and usage once without changing the draft', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {})
    try {
      const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
      state.openAiCreate.mockResolvedValueOnce({
        model: 'gpt-4.1-mini-2025-04-14',
        usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150, prompt_tokens_details: { cached_tokens: 20 }, extra: 'provider-private' },
        choices: [{ message: { content: JSON.stringify({ focus: 'Private focus', actions: ['Private action one', 'Private action two'] }) } }],
      })
      await expect(generateMonthPlanAiDraft('user-private-id', { ...input, consent: true })).resolves.toEqual({
        goalId: 'goal-owner', focus: 'Private focus', actions: ['Private action one', 'Private action two'],
      })
      expect(log).toHaveBeenCalledOnce()
      expect(log).toHaveBeenCalledWith('MONTH_PLAN_AI_USAGE', {
        model: 'gpt-4.1-mini-2025-04-14', prompt_tokens: 120, completion_tokens: 30, total_tokens: 150, cached_tokens: 20,
      })
      const logged = JSON.stringify(log.mock.calls)
      for (const privateValue of ['user-private-id', 'goal-owner', 'telegram-private-id', 'Збільшити стабільний дохід', 'Private focus', 'Private action', 'provider-private']) {
        expect(logged).not.toContain(privateValue)
      }
    } finally { log.mockRestore() }
  })

  it('records no invented counts when usage is absent', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {})
    try {
      const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
      state.openAiCreate.mockResolvedValueOnce({ model: 'gpt-4.1-mini', choices: [{ message: { content: '{"focus":"Focus","actions":["One","Two"]}' } }] })
      await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).resolves.toMatchObject({ focus: 'Focus' })
      expect(log).toHaveBeenCalledExactlyOnceWith('MONTH_PLAN_AI_USAGE', { model: 'gpt-4.1-mini' })
    } finally { log.mockRestore() }
  })

  it('records billable usage before rejecting invalid JSON or draft content', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {})
    try {
      const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
      const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
      state.openAiCreate.mockResolvedValueOnce({ model: 'gpt-4.1-mini', usage, choices: [{ message: { content: '{' } }] })
        .mockResolvedValueOnce({ model: 'gpt-4.1-mini', usage, choices: [{ message: { content: '{"focus":"Focus","actions":["One"]}' } }] })
      await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('INVALID_MONTH_PLAN_DRAFT_OUTPUT')
      await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('INVALID_MONTH_PLAN_DRAFT_OUTPUT')
      expect(log).toHaveBeenCalledTimes(2)
      expect(log).toHaveBeenNthCalledWith(1, 'MONTH_PLAN_AI_USAGE', { model: 'gpt-4.1-mini', ...usage })
      expect(log).toHaveBeenNthCalledWith(2, 'MONTH_PLAN_AI_USAGE', { model: 'gpt-4.1-mini', ...usage })
    } finally { log.mockRestore() }
  })

  it('does not record usage for consent or authorization denial', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {})
    try {
      const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
      await expect(generateMonthPlanAiDraft('owner', { ...input, consent: false })).rejects.toThrow('MONTH_PLAN_AI_CONSENT_REQUIRED')
      state.user.mockResolvedValueOnce({ role: 'USER' })
      await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('MONTH_PLAN_AI_AUTHORIZATION_PENDING')
      expect(state.openAiCreate).not.toHaveBeenCalled()
      expect(log).not.toHaveBeenCalled()
    } finally { log.mockRestore() }
  })

  it('denies ordinary users and production or hosted developers while approval is pending', async () => {
    const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
    state.user.mockResolvedValueOnce({ role: 'USER' })
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('MONTH_PLAN_AI_AUTHORIZATION_PENDING')
    vi.stubEnv('NODE_ENV', 'production')
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('MONTH_PLAN_AI_AUTHORIZATION_PENDING')
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('RENDER', 'true')
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('MONTH_PLAN_AI_AUTHORIZATION_PENDING')
    expect(state.openAiCreate).not.toHaveBeenCalled()
  })

  it('allows the existing release-approved gate independently of the developer exception', async () => {
    const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
    vi.stubEnv('NODE_ENV', 'production')
    state.gate.mockReturnValue({ enabled: true })
    state.openAiCreate.mockResolvedValue({ choices: [{ message: { content: '{"focus":"Focus","actions":["One","Two"]}' } }] })
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).resolves.toMatchObject({ focus: 'Focus' })
    expect(state.gate).toHaveBeenCalledWith({ flagName: 'month_plan_ai_external_processing', userId: 'owner' })
  })

  it('builds an owner-scoped minimal context without external AI or persistence', async () => {
    const { prepareMonthPlanAiDraftRequest } = await import('@/modules/web-map/web-map.service.js')

    const request = await prepareMonthPlanAiDraftRequest('user-private-id', input)

    expect(state.map).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'user-private-id' } }))
    expect(state.previousReview).toHaveBeenCalledWith(expect.objectContaining({
      where: { mapId_month_year: { mapId: 'map-owner', month: 1, year: 2026 } },
    }))
    expect(request).toEqual(expect.objectContaining({
      year: 2026,
      month: 2,
      goal: {
        id: 'goal-owner',
        title: 'Збільшити стабільний дохід',
        strategicActions: ['Провести 10 розмов', 'Щотижня вимірювати дохід'],
        progress: 25,
      },
    }))
    expect(request).not.toHaveProperty('userId')
    expect(JSON.stringify(request)).not.toContain('user-private-id')
    expect(state.openAiCreate).not.toHaveBeenCalled()
    expect(state.monthPlanUpsert).not.toHaveBeenCalled()
  })

  it('rejects invalid periods before querying and foreign or missing goals after owner lookup', async () => {
    const { prepareMonthPlanAiDraftRequest } = await import('@/modules/web-map/web-map.service.js')

    await expect(prepareMonthPlanAiDraftRequest('owner', { ...input, month: 13 })).rejects.toThrow('INVALID_MONTH_PLAN_DRAFT_REQUEST')
    expect(state.map).not.toHaveBeenCalled()

    state.map.mockResolvedValueOnce({ id: 'map-owner', status: 'active', goals: [], monthlyReviews: [] })
    await expect(prepareMonthPlanAiDraftRequest('owner', input)).rejects.toThrow('MONTH_PLAN_GOAL_NOT_FOUND')
    expect(state.previousReview).not.toHaveBeenCalled()
  })

  it('does not prepare a draft from a Web-Map that is not editable', async () => {
    const { prepareMonthPlanAiDraftRequest } = await import('@/modules/web-map/web-map.service.js')
    state.map.mockResolvedValueOnce({
      id: 'map-owner',
      status: 'draft',
      goals: [{
        id: 'goal-owner',
        title: 'Збільшити стабільний дохід',
        monthlyActions: ['Провести 10 розмов'],
        progress: 25,
      }],
    })

    await expect(prepareMonthPlanAiDraftRequest('owner', input)).rejects.toThrow('MAP_NOT_EDITABLE')
    expect(state.previousReview).not.toHaveBeenCalled()
    expect(state.openAiCreate).not.toHaveBeenCalled()
    expect(state.monthPlanUpsert).not.toHaveBeenCalled()
  })

  it('does not prepare a draft for a selected month that is already done', async () => {
    const { prepareMonthPlanAiDraftRequest } = await import('@/modules/web-map/web-map.service.js')
    state.map.mockResolvedValueOnce({
      id: 'map-owner',
      status: 'active',
      goals: [{
        id: 'goal-owner',
        title: 'Збільшити стабільний дохід',
        monthlyActions: ['Провести 10 розмов'],
        progress: 25,
      }],
      monthlyReviews: [{ status: 'done' }],
    })

    await expect(prepareMonthPlanAiDraftRequest('owner', input)).rejects.toThrow('MONTH_PLAN_NOT_EDITABLE')
    expect(state.previousReview).not.toHaveBeenCalled()
    expect(state.openAiCreate).not.toHaveBeenCalled()
    expect(state.monthPlanUpsert).not.toHaveBeenCalled()
  })

  it('omits a previous-month review that is not linked to the selected goal', async () => {
    const { prepareMonthPlanAiDraftRequest } = await import('@/modules/web-map/web-map.service.js')
    state.previousReview.mockResolvedValueOnce({
      focus: 'Інша ціль', actions: ['Інша дія'], goalIds: ['goal-other'],
      completedActions: [], doneActions: [], skippedActions: [], missedActions: [],
    })

    await expect(prepareMonthPlanAiDraftRequest('owner', input)).resolves.toEqual(expect.objectContaining({ previousMonth: null }))
  })

  it('attaches the owner-selected goal after validating exactly two or three unique actions', async () => {
    const { prepareMonthPlanAiDraftRequest, validateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
    const request = await prepareMonthPlanAiDraftRequest('owner', input)

    expect(validateMonthPlanAiDraft(request, {
      focus: 'Побудувати стабільний тижневий ритм продажів',
      actions: ['Провести 10 розмов із потенційними клієнтами', 'Щоп’ятниці зафіксувати кількість розмов'],
    })).toEqual({
      goalId: 'goal-owner',
      focus: 'Побудувати стабільний тижневий ритм продажів',
      actions: ['Провести 10 розмов із потенційними клієнтами', 'Щоп’ятниці зафіксувати кількість розмов'],
    })

    expect(validateMonthPlanAiDraft(request, { goalId: 'goal-other', focus: 'Фокус', actions: ['Одна дія', 'Друга дія'] }).goalId).toBe('goal-owner')
    expect(() => validateMonthPlanAiDraft(request, { focus: 'Фокус', actions: ['Лише одна'] })).toThrow('INVALID_MONTH_PLAN_DRAFT_OUTPUT')
    expect(() => validateMonthPlanAiDraft(request, { focus: 'Фокус', actions: ['Одна', 'Одна'] })).toThrow('INVALID_MONTH_PLAN_DRAFT_OUTPUT')
    expect(() => validateMonthPlanAiDraft(request, { focus: 'Фокус', actions: ['Одна', 'Друга', 3] })).toThrow('INVALID_MONTH_PLAN_DRAFT_OUTPUT')
    expect(validateMonthPlanAiDraft(request, { focus: 'Фокус', actions: ['Одна', 'Друга', 'Третя'] }).actions).toHaveLength(3)
  })

  it('blocks the authenticated owner before OpenAI or persistence while privacy authorization is pending', async () => {
    const { generateMonthPlanAiDraft, MONTH_PLAN_AI_AUTHORIZATION_PENDING } = await import('@/modules/web-map/web-map.service.js')

    state.user.mockResolvedValueOnce({ role: 'USER' })
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow(MONTH_PLAN_AI_AUTHORIZATION_PENDING)

    expect(state.openAiCreate).not.toHaveBeenCalled()
    expect(state.monthPlanUpsert).not.toHaveBeenCalled()
  })

  it('requires literal consent before querying, checking the release gate or calling the provider', async () => {
    const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: false })).rejects.toThrow('MONTH_PLAN_AI_CONSENT_REQUIRED')
    expect(state.gate).not.toHaveBeenCalled()
    expect(state.map).not.toHaveBeenCalled()
    expect(state.openAiCreate).not.toHaveBeenCalled()
  })

  it('sends only the prepared owner context and returns a validated draft without saving', async () => {
    const { generateMonthPlanAiDraft, prepareMonthPlanAiDraftRequest } = await import('@/modules/web-map/web-map.service.js')
    state.gate.mockReturnValue({ enabled: true })
    const draft = { goalId: 'goal-owner', focus: 'Розвинути продажі', actions: ['Провести 10 розмов', 'Виміряти результат щоп’ятниці'] }
    state.openAiCreate.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ focus: draft.focus, actions: draft.actions }) } }] })
    const expected = await prepareMonthPlanAiDraftRequest('user-private-id', input)
    await expect(generateMonthPlanAiDraft('user-private-id', { ...input, consent: true })).resolves.toEqual(draft)
    const call = state.openAiCreate.mock.calls[0][0]
    const { id: _goalId, ...goal } = expected.goal
    expect(JSON.parse(call.messages[1].content)).toEqual({ ...expected, goal })
    expect(JSON.stringify(call)).not.toContain('user-private-id')
    for (const secret of ['telegram-private-id', 'private@example.test', 'payment-private', 'vision-private', 'map-owner', 'goal-owner']) {
      expect(JSON.stringify(call)).not.toContain(secret)
    }
    expect(call.response_format).toEqual({ type: 'json_object' })
    expect(state.map).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'user-private-id' } }))
    expect(state.monthPlanUpsert).not.toHaveBeenCalled()
  })

  it('rejects a goal outside the owner map before calling the provider even with consent and release enabled', async () => {
    const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
    state.gate.mockReturnValue({ enabled: true })
    state.map.mockResolvedValueOnce({ id: 'map-owner', status: 'active', goals: [], monthlyReviews: [] })
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('MONTH_PLAN_GOAL_NOT_FOUND')
    expect(state.openAiCreate).not.toHaveBeenCalled()
  })

  it('rejects malformed JSON and invalid structured content', async () => {
    const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
    state.gate.mockReturnValue({ enabled: true })
    state.openAiCreate.mockResolvedValueOnce({ choices: [{ message: { content: '{' } }] })
      .mockResolvedValueOnce({ choices: [{ message: { content: JSON.stringify({ focus: 'Фокус', actions: ['Одна дія'] }) } }] })
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('INVALID_MONTH_PLAN_DRAFT_OUTPUT')
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('INVALID_MONTH_PLAN_DRAFT_OUTPUT')
    expect(state.monthPlanUpsert).not.toHaveBeenCalled()
  })

  it('uses the registered release flag that the real governance gate denies while approval is pending', async () => {
    const { resolveFeatureGate } = await vi.importActual<typeof import('@/core/governance/featureFlags.js')>('@/core/governance/featureFlags.js')
    expect(resolveFeatureGate({ flagName: 'month_plan_ai_external_processing' })).toEqual(expect.objectContaining({ enabled: false, reason: 'release_approval_pending' }))
    state.gate.mockImplementation(resolveFeatureGate)
    const { generateMonthPlanAiDraft } = await import('@/modules/web-map/web-map.service.js')
    vi.stubEnv('NODE_ENV', 'production')
    await expect(generateMonthPlanAiDraft('owner', { ...input, consent: true })).rejects.toThrow('MONTH_PLAN_AI_AUTHORIZATION_PENDING')
    expect(state.openAiCreate).not.toHaveBeenCalled()
    expect(state.map).not.toHaveBeenCalled()
  })
})
