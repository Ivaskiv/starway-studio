import crypto from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockResolveLinkedUserIdFromContext = vi.fn()
const mockGetUserAccessState = vi.fn()
const mockSetChatMenuButton = vi.fn()
const mockSetMyCommands = vi.fn()
const mockPlanMessage = vi.fn()
const mockResolveTelegramProductSummary = vi.fn()
const mockUserUpdateMany = vi.fn()
const mockUserFindUnique = vi.fn()

vi.mock('@/products/absystem/config/content.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/products/absystem/config/content.js')>()
  return {
    ...actual,
    absystemContent: {
      ...actual.absystemContent,
      START_FLOWS: {},
    },
  }
})

vi.mock('@/products/stankey/config/stankey.content.js', () => ({
  stankeyContent: {
    telegram: {
      product: {
        continueFromCurrentLesson: vi.fn(() => []),
      },
    },
  },
}))

vi.mock('@/content/telegram.product-context.js', () => ({
  getTelegramProductContext: vi.fn(() => ({ cta: {} })),
}))

vi.mock('../../../../../src/core/continuity/behavioralContinuity.ts', () => ({
  resolveBehavioralContinuity: vi.fn(),
}))

vi.mock('../../../../../src/core/decision/decision.resolver.ts', () => ({
  resolveDecision: vi.fn(),
}))

vi.mock('../../../../../src/core/flow-builder/flowBuilder.ts', () => ({
  buildAbsystemStartFlow: vi.fn(),
}))

vi.mock('../../../../../src/core/memory/relationshipMemory.ts', () => ({
  resolveRelationshipMemory: vi.fn(),
}))

vi.mock('../../../../../src/core/state-machine/conversationPresentation.ts', () => ({
  buildRelationshipContinuityLead: vi.fn(() => []),
  resolveConversationProfile: vi.fn(() => 'focus'),
}))

vi.mock('../../../../../src/core/transport/telegramTransport.ts', () => ({
  deliverTelegramFlow: vi.fn(),
}))

vi.mock('../../../../../src/db/client.ts', () => ({
  prisma: {
    user: {
      updateMany: (...args: unknown[]) => mockUserUpdateMany(...args),
      findUnique: (...args: unknown[]) => mockUserFindUnique(...args),
    },
    runtimeOutbox: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}))

vi.mock('../../../../../src/lib/telegram.ts', () => ({
  bot: {
    telegram: {
      setChatMenuButton: (...args: unknown[]) => mockSetChatMenuButton(...args),
      setMyCommands: (...args: unknown[]) => mockSetMyCommands(...args),
    },
  },
}))

vi.mock('../../../../../src/modules/zoom/urls.js', () => ({
  buildZoomCalendarUrl: vi.fn(() => 'https://miniapp.example/miniapp/zoom-calendar'),
}))

vi.mock('../../../../../src/modules/events/service.ts', () => ({
  trackEvent: vi.fn(),
}))

vi.mock('../../../../../src/modules/subscriptions/payments/focus-access.ts', () => ({
  getUserAccessState: (...args: unknown[]) => mockGetUserAccessState(...args),
}))

vi.mock('../../../../../src/modules/telegram-mentor/core/state.service.ts', () => ({
  isExplicitWaitlistUser: vi.fn(() => false),
  resolveLinkedUserIdFromContext: (...args: unknown[]) =>
    mockResolveLinkedUserIdFromContext(...args),
  resolveUserState: vi.fn(),
}))

vi.mock('../../../../../src/modules/telegram-mentor/flows/onboarding.flow.ts', () => ({
  sendWaitlist: vi.fn(),
}))

vi.mock('../../../../../src/modules/telegram-mentor/keyboards.ts', () => ({
  getTelegramAppUrl: vi.fn(() => 'https://example.com/miniapp'),
  openAppKeyboard: vi.fn(() => ({
    reply_markup: {
      inline_keyboard: [[{ text: 'Starway', web_app: { url: 'https://example.com/miniapp?startapp=ai' } }]],
    },
  })),
  withDevTestPaymentButton: vi.fn((buttons) => buttons),
}))

vi.mock('../../../../../src/modules/telegram-mentor/renderers/decisionTelegram.ts', () => ({
  renderTelegramDecision: vi.fn(),
}))

vi.mock('../../../../../src/modules/telegram-mentor/services/product/room.ts', () => ({
  resolveTelegramAccessOrchestration: vi.fn(),
  resolveTelegramRoomLaunch: vi.fn(),
}))

vi.mock('../../../../../src/modules/telegram-mentor/services/product/summary.ts', () => ({
  resolveTelegramProductSummary: (...args: unknown[]) => mockResolveTelegramProductSummary(...args),
}))

vi.mock('@/products/focus/payments/inviteLink.js', () => ({
  getOrCreateFocusInviteLink: vi.fn(),
}))

vi.mock('../../../../../src/modules/telegram-mentor/conversation/delivery/planDelivery.ts', () => ({
  planMessage: (...args: unknown[]) => mockPlanMessage(...args),
}))

vi.mock('../../../../../src/modules/telegram-mentor/handlers/start.shared.ts', () => ({
  resolveReferralButton: vi.fn(() => null),
}))

vi.mock('../../../../../src/modules/telegram-mentor/handlers/start.recovery.ts', () => ({
  resolveStartScenario: vi.fn(),
}))

import {
  getAccessAwareAppReplyMarkupForContext,
  sendStateMenu,
  syncAccessAwareChatEntryPoints,
} from '../../../../../src/modules/telegram-mentor/handlers/start.menu.ts'

describe('getAccessAwareAppReplyMarkupForContext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockResolveLinkedUserIdFromContext.mockResolvedValue('user-1')
    mockSetChatMenuButton.mockResolvedValue(undefined)
    mockSetMyCommands.mockResolvedValue(undefined)
  })

  it('does not expose platform entry when canonical access is NO_ACCESS', async () => {
    mockGetUserAccessState.mockResolvedValue({
      state: 'NO_ACCESS',
      isActive: false,
      hasFocus: false,
      expiresAt: null,
    })

    const result = await getAccessAwareAppReplyMarkupForContext({} as never)

    expect(result).toBeUndefined()
    expect(mockGetUserAccessState).toHaveBeenCalledWith('user-1')
  })

  it('exposes platform entry when canonical access is active', async () => {
    mockGetUserAccessState.mockResolvedValue({
      state: 'FREE_WEEK1',
      isActive: true,
      hasFocus: false,
      expiresAt: new Date('2026-08-19T00:00:00Z'),
    })

    const result = await getAccessAwareAppReplyMarkupForContext({} as never)

    expect(result).toEqual({
      inline_keyboard: [[{ text: 'Starway', web_app: { url: 'https://example.com/miniapp?startapp=ai' } }]],
    })
  })
})

describe('syncAccessAwareChatEntryPoints', () => {
  it('does not override the bot-level Zoom Calendar menu for any USER state', async () => {
    await syncAccessAwareChatEntryPoints('12345', 'user-requested')
    await syncAccessAwareChatEntryPoints('12345', 'user-paid')

    expect(mockSetChatMenuButton).not.toHaveBeenCalled()
    expect(mockSetMyCommands).toHaveBeenCalledTimes(2)
  })
})

describe('sendStateMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPlanMessage.mockResolvedValue({ message_id: 1 })
    mockResolveTelegramProductSummary.mockResolvedValue({ products: [] })
    mockUserUpdateMany.mockResolvedValue({ count: 1 })
    mockUserFindUnique.mockResolvedValue({
      telegramStartNavigationChatId: null,
      telegramStartNavigationMessageId: null,
      telegramStartNavigationRevision: null,
    })
  })

  it('keeps the lifecycle primary action first and distinguishes entitled product actions without dropping either', async () => {
    mockResolveTelegramProductSummary.mockResolvedValue({ products: [
      { key: 'STANKEY', state: 'active', buttons: [[{ text: '▶️ ПРОДОВЖИТИ', callback_data: 'stankey:continue' }]] },
      { key: 'ABsystem', state: 'active', buttons: [[{ text: '▶️ ПРОДОВЖИТИ', callback_data: 'absystem:continue' }]] },
    ] })
    await sendStateMenu({} as never, 'user-1', {
      text: 'Твій результат.', lifecycleState: 'TEST_DONE',
      replyMarkup: { inline_keyboard: [[{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }]] },
    })
    const buttons = mockPlanMessage.mock.calls[0][4].inline_keyboard.flat()
    expect(buttons.map((button: { callback_data: string }) => button.callback_data)).toEqual([
      'ab_test:show_result', 'stankey:continue', 'absystem:continue',
    ])
    expect(new Set(buttons.map((button: { text: string }) => button.text)).size).toBe(3)
  })

  it('keeps the primary action and a consistent order of available navigation', async () => {
    mockResolveTelegramProductSummary.mockResolvedValue({ products: [] })
    await sendStateMenu({} as never, 'user-1', {
      text: 'Твій простір.', lifecycleState: 'FOCUS_PAID', replyMarkup: { inline_keyboard: [
        [{ text: 'КАЛЕНДАР', callback_data: 'focus:next_zoom' }],
        [{ text: 'ПРО ПРОГРАМУ', callback_data: 'show_inside_STATE' }],
        [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
        [{ text: 'МІЙ ШЛЯХ', web_app: { url: 'https://example.com/miniapp/profile?panel=journey' } }],
      ] },
    })
    expect(mockPlanMessage.mock.calls[0][4].inline_keyboard.flat().map((button: { text: string }) => button.text)).toEqual([
      'КАЛЕНДАР', 'МІЙ ШЛЯХ', 'МІЙ РЕЗУЛЬТАТ', 'ПРО ПРОГРАМУ',
    ])
  })

  it.each(['NEW_USER', 'TEST_NOT_STARTED', 'TEST_IN_PROGRESS', 'TEST_DONE', 'OFFER_SHOWN', 'FOCUS_PAID', 'ZOOM_MEMBER', 'POST_ZOOM_1', 'UPSELL', 'EXPIRED'])(
    'sends one normalized payload for lifecycle %s', async (lifecycleState) => {
      mockResolveTelegramProductSummary.mockResolvedValue({ products: [] })
      await sendStateMenu({} as never, 'user-1', {
        text: '<b>STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР</b>', lifecycleState,
        replyMarkup: { inline_keyboard: [[{ text: '📅 Відкрити Zoom', callback_data: 'calendar' }]] },
      })
      expect(mockPlanMessage).toHaveBeenCalledTimes(1)
      expect(mockPlanMessage.mock.calls[0][4]).toEqual({ inline_keyboard: [[{ text: 'ВІДКРИТИ ЗУМ', callback_data: 'calendar' }]] })
    },
  )

  it('is the read-only navigation presenter for /start lifecycle content', async () => {
    const replyMarkup = {
      inline_keyboard: [[{ text: 'ПРОДОВЖИТИ ТЕСТ', callback_data: 'ab_test:resume' }]],
    }

    await sendStateMenu({} as never, 'user-1', {
      text: 'Ти вже почала тест.',
      replyMarkup,
      parseMode: 'HTML',
    })

    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockPlanMessage).toHaveBeenCalledWith(
      expect.anything(),
      'ctx.reply',
      'start_home_screen',
      'Ти вже почала тест.',
      replyMarkup,
      'HTML',
    )
    expect(mockGetUserAccessState).not.toHaveBeenCalled()
  })

  function navigationContext(editMessageReplyMarkup = vi.fn()) {
    return {
      chat: { id: 73 },
      from: { id: 73 },
      telegram: { editMessageReplyMarkup },
    } as never
  }

  function newUserPresentation(text = 'Почнімо тест.') {
    return {
      text,
      lifecycleState: 'NEW_USER',
      replyMarkup: {
        inline_keyboard: [[{ text: 'ПОЧАТИ ТЕСТ', callback_data: 'ab_test:start' }]],
      },
    } as const
  }

  it('persists the first USER navigation message identity without changing business state', async () => {
    mockPlanMessage.mockResolvedValue({ message_id: 801 })

    await sendStateMenu(navigationContext(), 'user-1', newUserPresentation())

    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockGetUserAccessState).not.toHaveBeenCalled()
    expect(mockUserUpdateMany).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: expect.objectContaining({ id: 'user-1' }),
      data: expect.objectContaining({
        telegramStartNavigationLeaseId: expect.any(String),
        telegramStartNavigationLeaseUntil: expect.any(Date),
      }),
    }))
    expect(mockUserUpdateMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
      data: expect.objectContaining({
        telegramStartNavigationChatId: '73',
        telegramStartNavigationMessageId: 801,
        telegramStartNavigationRevision: expect.any(String),
        telegramStartNavigationLeaseId: null,
      }),
    }))
  })

  it('replaces persisted navigation at the current chat position and deactivates its previous keyboard', async () => {
    const editMessageReplyMarkup = vi.fn().mockResolvedValue(true)
    mockPlanMessage.mockResolvedValue({ message_id: 802 })
    mockUserFindUnique.mockResolvedValue({
      telegramStartNavigationChatId: '73',
      telegramStartNavigationMessageId: 801,
      telegramStartNavigationRevision: 'old-revision',
    })

    await sendStateMenu(
      navigationContext(editMessageReplyMarkup),
      'user-1',
      newUserPresentation('Продовжимо тест.'),
    )

    expect(editMessageReplyMarkup).toHaveBeenCalledWith(
      '73',
      801,
      undefined,
      { inline_keyboard: [] },
    )
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockUserUpdateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        telegramStartNavigationMessageId: 802,
        telegramStartNavigationRevision: expect.any(String),
      }),
    }))
  })

  it('sends a current navigation even when the tracked presentation revision is unchanged', async () => {
    const editMessageReplyMarkup = vi.fn().mockResolvedValue(true)
    mockPlanMessage.mockResolvedValue({ message_id: 802 })
    const presentation = newUserPresentation()
    const revision = crypto
      .createHash('sha256')
      .update(JSON.stringify({
        text: presentation.text,
        replyMarkup: presentation.replyMarkup,
      }))
      .digest('hex')
    mockUserFindUnique.mockResolvedValue({
      telegramStartNavigationChatId: '73',
      telegramStartNavigationMessageId: 801,
      telegramStartNavigationRevision: revision,
    })

    await sendStateMenu(navigationContext(editMessageReplyMarkup), 'user-1', presentation)

    expect(editMessageReplyMarkup).toHaveBeenCalledWith('73', 801, undefined, { inline_keyboard: [] })
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockUserUpdateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ telegramStartNavigationMessageId: 802 }),
    }))
  })

  it('sends one replacement and atomically replaces the identity when the tracked message cannot be edited', async () => {
    const editMessageReplyMarkup = vi.fn().mockRejectedValue(new Error("Bad Request: message can't be edited"))
    mockPlanMessage.mockResolvedValue({ message_id: 802 })
    mockUserFindUnique.mockResolvedValue({
      telegramStartNavigationChatId: '73',
      telegramStartNavigationMessageId: 801,
      telegramStartNavigationRevision: 'old-revision',
    })

    await sendStateMenu(navigationContext(editMessageReplyMarkup), 'user-1', newUserPresentation())

    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockUserUpdateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        telegramStartNavigationMessageId: 802,
        telegramStartNavigationLeaseId: null,
      }),
    }))
  })

  it('does not report synchronization success when Telegram edit fails unexpectedly', async () => {
    const editMessageReplyMarkup = vi.fn().mockRejectedValue(new Error('Telegram unavailable'))
    mockUserFindUnique.mockResolvedValue({
      telegramStartNavigationChatId: '73',
      telegramStartNavigationMessageId: 801,
      telegramStartNavigationRevision: 'old-revision',
    })

    await expect(sendStateMenu(navigationContext(editMessageReplyMarkup), 'user-1', newUserPresentation()))
      .rejects.toThrow('Telegram unavailable')

    expect(mockPlanMessage).not.toHaveBeenCalled()
    expect(mockUserUpdateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: {
        telegramStartNavigationLeaseId: null,
        telegramStartNavigationLeaseUntil: null,
      },
    }))
  })

  it('does not send a competing navigation while another /start owns the durable lease', async () => {
    mockUserUpdateMany.mockResolvedValueOnce({ count: 0 })

    await sendStateMenu(navigationContext(), 'user-1', newUserPresentation())

    expect(mockPlanMessage).not.toHaveBeenCalled()
    expect(mockUserFindUnique).not.toHaveBeenCalled()
  })

  it('uses only entitled product actions, one per row, for an active product', async () => {
    mockResolveTelegramProductSummary.mockResolvedValue({
      products: [{
        key: 'ABsystem',
        state: 'active',
        buttons: [[
          { text: 'ВІДКРИТИ ABSystem', web_app: { url: 'https://example.com/absystem' } },
          { text: 'МОЯ СТАТИСТИКА', web_app: { url: 'https://example.com/progress' } },
        ]],
      }],
    })

    await sendStateMenu({} as never, 'user-1', {
      text: 'Твій простір.',
      lifecycleState: 'TEST_DONE',
      replyMarkup: {
        inline_keyboard: [[
          { text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' },
          { text: 'ФОКУС', callback_data: 'open_focus_payment' },
        ]],
      },
    })

    expect(mockPlanMessage).toHaveBeenCalledWith(
      expect.anything(),
      'ctx.reply',
      'start_home_screen',
      'Твій простір.',
      {
        inline_keyboard: [
          [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
          [{ text: 'ФОКУС', callback_data: 'open_focus_payment' }],
          [{ text: 'ВІДКРИТИ ABSYSTEM', web_app: { url: 'https://example.com/absystem' } }],
          [{ text: 'МОЯ СТАТИСТИКА', web_app: { url: 'https://example.com/progress' } }],
        ],
      },
      undefined,
    )
  })

  it('keeps the completed-test no-Focus actions in their canonical vertical order', async () => {
    await sendStateMenu({} as never, 'user-1', {
      text: 'Твій результат тесту збережено.',
      lifecycleState: 'TEST_DONE',
      replyMarkup: {
        inline_keyboard: [
          [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
          [
            { text: 'ОБРАТИ ФОРМАТ У ФОКУСІ', callback_data: 'open_focus_payment' },
            { text: 'ПРО ПРОГРАМУ', callback_data: 'show_inside_STATE' },
          ],
          [{ text: 'ПРОБНИЙ ZOOM — 1 ГРН', callback_data: 'trial_zoom' }],
        ],
      },
    })

    expect(mockPlanMessage.mock.calls[0][4]).toEqual({
      inline_keyboard: [
        [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
        [{ text: 'ОБРАТИ ФОРМАТ У ФОКУСІ', callback_data: 'open_focus_payment' }],
        [{ text: 'ПРО ПРОГРАМУ', callback_data: 'show_inside_STATE' }],
        [{ text: 'ПРОБНИЙ ЗУМ — 1 ГРН', callback_data: 'trial_zoom' }],
      ],
    })
  })

  it('keeps the lifecycle menu unchanged for an incomplete test', async () => {
    await sendStateMenu({} as never, 'user-1', {
      text: 'Ти вже почала тест.',
      lifecycleState: 'TEST_IN_PROGRESS',
      replyMarkup: {
        inline_keyboard: [[
          { text: 'ПРОДОВЖИТИ ТЕСТ', callback_data: 'ab_test:resume' },
          { text: 'ПОЧАТИ ЗАНОВО', callback_data: 'ab_test:restart' },
        ]],
      },
    })

    expect(mockResolveTelegramProductSummary).not.toHaveBeenCalled()
    expect(mockPlanMessage).toHaveBeenCalledWith(
      expect.anything(),
      'ctx.reply',
      'start_home_screen',
      'Ти вже почала тест.',
      {
        inline_keyboard: [
          [{ text: 'ПРОДОВЖИТИ ТЕСТ', callback_data: 'ab_test:resume' }],
          [{ text: 'ПОЧАТИ ЗАНОВО', callback_data: 'ab_test:restart' }],
        ],
      },
      undefined,
    )
  })

  it.each(['NEW_USER', 'EXPIRED'])('does not resolve product access for %s', async (lifecycleState) => {
    await sendStateMenu({} as never, 'user-1', {
      text: 'Базова дія.',
      lifecycleState,
      replyMarkup: {
        inline_keyboard: [[{ text: 'ПОЧАТИ ТЕСТ', callback_data: 'ab_test:start' }]],
      },
    })

    expect(mockResolveTelegramProductSummary).not.toHaveBeenCalled()
    expect(mockPlanMessage).toHaveBeenCalledWith(
      expect.anything(),
      'ctx.reply',
      'start_home_screen',
      'Базова дія.',
      { inline_keyboard: [[{ text: 'ПОЧАТИ ТЕСТ', callback_data: 'ab_test:start' }]] },
      undefined,
    )
  })

  it('does not treat onboarding-started rooms as entitlement and keeps one unique label per action', async () => {
    const room = (key: string, url: string) => ({
      key,
      state: 'onboarding-started',
      buttons: [[
        { text: '▶️ ПРОДОВЖИТИ', web_app: { url } },
        { text: '📈 Мій прогрес', web_app: { url: 'https://example.com/progress' } },
      ]],
    })
    mockResolveTelegramProductSummary.mockResolvedValue({
      products: [
        room('STANKEY', 'https://example.com/library'),
        room('ABsystem', 'https://example.com/dashboard'),
        room('FOCUS', 'https://example.com/focus'),
      ],
    })

    await sendStateMenu({} as never, 'user-1', {
      text: 'Твій результат тесту збережено.',
      lifecycleState: 'TEST_DONE',
      replyMarkup: {
        inline_keyboard: [
          [{ text: 'МІЙ ШЛЯХ', callback_data: 'return_main_menu' }],
          [{ text: 'ОБРАТИ ФОРМАТ У ФОКУСІ', callback_data: 'open_focus_payment' }],
          [{ text: 'ПРО ПРОГРАМУ', callback_data: 'show_inside_DECISION' }],
        ],
      },
    })

    const rows = mockPlanMessage.mock.calls[0][4].inline_keyboard as Array<Array<{ text: string }>>
    const labels = rows.flat().map((button) => button.text)
    expect(labels).toEqual(['МІЙ ШЛЯХ', 'ОБРАТИ ФОРМАТ У ФОКУСІ', 'ПРО ПРОГРАМУ'])
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('does not create a mini-course action when the entitled product has no published action', async () => {
    mockResolveTelegramProductSummary.mockResolvedValue({
      products: [{ key: 'STANKEY', state: 'active', buttons: [] }],
    })

    await sendStateMenu({} as never, 'user-1', {
      text: 'Твій результат.',
      lifecycleState: 'TEST_DONE',
      replyMarkup: {
        inline_keyboard: [[
          { text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' },
          { text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' },
        ]],
      },
    })

    const markup = mockPlanMessage.mock.calls[0][4]
    expect(markup.inline_keyboard).toEqual([
      [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
    ])
  })

  it('shows the existing published mini-course action in its own row without an emoji label', async () => {
    mockResolveTelegramProductSummary.mockResolvedValue({
      products: [{
        key: 'STANKEY',
        state: 'active',
        buttons: [[{ text: '▶️ Продовжити практику', web_app: { url: 'https://example.com/library' } }]],
      }],
    })

    await sendStateMenu({} as never, 'user-1', {
      text: 'Твій простір.',
      lifecycleState: 'TEST_DONE',
      replyMarkup: {
        inline_keyboard: [[{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }]],
      },
    })

    const markup = mockPlanMessage.mock.calls[0][4]
    expect(markup.inline_keyboard).toEqual([
      [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
      [{ text: 'ПРОДОВЖИТИ ПРАКТИКУ', web_app: { url: 'https://example.com/library' } }],
    ])
  })

  it('removes Focus checkout from an entitled Focus menu without changing its existing actions', async () => {
    mockResolveTelegramProductSummary.mockResolvedValue({
      products: [{
        key: 'FOCUS',
        state: 'active',
        buttons: [[{ text: 'ВІДКРИТИ FOCUS', callback_data: 'open_focus_portal' }]],
      }],
    })

    await sendStateMenu({} as never, 'user-1', {
      text: 'Фокус активний.',
      lifecycleState: 'FOCUS_PAID',
      replyMarkup: {
        inline_keyboard: [
          [{ text: 'ФОКУС', callback_data: 'open_focus_payment' }],
          [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
        ],
      },
    })

    const markup = mockPlanMessage.mock.calls[0][4]
    expect(markup.inline_keyboard).toEqual([
      [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
      [{ text: 'ВІДКРИТИ ФОКУС', callback_data: 'open_focus_portal' }],
    ])
    expect(JSON.stringify(markup)).not.toContain('open_focus_payment')
  })
})
