import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockFindUniqueOrThrow = vi.fn()
const mockUserUpdate = vi.fn()
const mockFocusSubscription = vi.fn()
const mockFocusPayment = vi.fn()
const mockFocusCheckout = vi.fn()
const mockZoomSessionAttendeeFindUnique = vi.fn()
const mockGetUserAccessState = vi.fn()
const mockHasActiveFocusSubscription = vi.fn()
const mockGetUpcomingZoom = vi.fn()
const mockGetUpcomingZoomBookingView = vi.fn()
const mockGetOrCreateFocusInviteLink = vi.fn()
const mockLoadAbTestProgress = vi.fn()
const mockPlanMessage = vi.fn()
const mockSendStateMenu = vi.fn()
const mockRenderCurrentView = vi.fn()
const mockSendResultSnapshot = vi.fn()

vi.mock('../../../../../src/db/client.js', () => ({
  prisma: {
    user: {
      findUniqueOrThrow: (...args: unknown[]) => mockFindUniqueOrThrow(...args),
      update: (...args: unknown[]) => mockUserUpdate(...args),
    },
    productSubscription: { findFirst: (...args: unknown[]) => mockFocusSubscription(...args) },
    paymentLog: { findFirst: (...args: unknown[]) => mockFocusPayment(...args) },
    checkoutSession: { findFirst: (...args: unknown[]) => mockFocusCheckout(...args) },
    zoomSessionAttendee: {
      findUnique: (...args: unknown[]) => mockZoomSessionAttendeeFindUnique(...args),
      count: vi.fn().mockResolvedValue(0),
    },
  },
}))

const mockResolveLinkedUserId = vi.fn()
const mockGetStartPayload = vi.fn()
const mockParseFirstTouchPayload = vi.fn()
const mockSyncAccessAwareChatEntryPoints = vi.fn()

vi.mock('../../../../../src/modules/telegram-mentor/handlers/start.shared.js', () => ({
  getStartPayload: (...args: unknown[]) => mockGetStartPayload(...args),
  parseFirstTouchPayload: (...args: unknown[]) => mockParseFirstTouchPayload(...args),
  resolveLinkedUserIdFromContext: (...args: unknown[]) => mockResolveLinkedUserId(...args),
  syncAccessAwareChatEntryPoints: (...args: unknown[]) => mockSyncAccessAwareChatEntryPoints(...args),
}))

vi.mock('../../../../../src/modules/telegram-mentor/services/product/summary.js', () => ({
  resolveTelegramProductSummary: vi.fn().mockResolvedValue(null),
}))

const mockSetPendingName = vi.fn()
vi.mock('../../../../../src/modules/telegram-mentor/services/identity/pending.js', () => ({
  clearPendingTelegramIdentity: vi.fn(),
  getPendingTelegramIdentity: vi.fn(),
  isValidEmail: vi.fn(),
  setPendingTelegramIdentity: vi.fn(),
  setPendingName: (...args: unknown[]) => mockSetPendingName(...args),
  hasPendingName: vi.fn().mockResolvedValue(false),
  clearPendingName: vi.fn(),
}))

vi.mock('../../../../../src/modules/deeplinks/service.js', () => ({
  generateMagicLink: vi.fn().mockResolvedValue('https://example.com/magic'),
}))

vi.mock('../../../../../src/modules/telegram-mentor/conversation/delivery/planDelivery.js', () => ({
  planMessage: (...args: unknown[]) => mockPlanMessage(...args),
}))

vi.mock('../../../../../src/modules/telegram-mentor/handlers/start.menu.js', () => ({
  sendStateMenu: (...args: unknown[]) => mockSendStateMenu(...args),
}))

vi.mock('../../../../../src/modules/user/resolveOrCreateUser.js', () => ({
  resolveOrCreateUser: vi.fn(),
}))

vi.mock('../../../../../src/modules/telegram-mentor/services/identity/linking.js', () => ({
  upsertTelegramBinding: vi.fn(),
}))

vi.mock('@/products/ab-system/telegram/service.js', () => ({
  handleAbTestEmailCaptureText: vi.fn(),
}))

vi.mock('../../../../../src/modules/subscriptions/payments/focus-access.js', () => ({
  getUserAccessState: (...args: unknown[]) => mockGetUserAccessState(...args),
  hasActiveFocusSubscription: (...args: unknown[]) => mockHasActiveFocusSubscription(...args),
}))

vi.mock('../../../../../src/modules/zoom/service.js', () => ({
  getUpcomingZoom: (...args: unknown[]) => mockGetUpcomingZoom(...args),
  getUpcomingZoomBookingView: (...args: unknown[]) => mockGetUpcomingZoomBookingView(...args),
}))

vi.mock('@/products/focus/payments/inviteLink.js', () => ({
  getOrCreateFocusInviteLink: (...args: unknown[]) => mockGetOrCreateFocusInviteLink(...args),
}))

vi.mock('@/products/ab-system/telegram/progress.js', () => ({
  loadAbTestProgress: (...args: unknown[]) => mockLoadAbTestProgress(...args),
}))

vi.mock('@/products/ab-system/telegram/views.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/products/ab-system/telegram/views.js')>()
  return {
    ...actual,
    renderCurrentView: (...args: unknown[]) => mockRenderCurrentView(...args),
    sendResultSnapshot: async (...args: Parameters<typeof actual.sendResultSnapshot>) => {
      mockSendResultSnapshot(...args)
      return actual.sendResultSnapshot(...args)
    },
  }
})

import { BOT_FALLBACK } from '@/products/absystem/config/botFallbacks.js'
import { handleStart } from '../../../../../src/modules/telegram-mentor/handlers/start.ts'
import { resolveOrCreateUser } from '../../../../../src/modules/user/resolveOrCreateUser.ts'
import { generateMagicLink } from '../../../../../src/modules/deeplinks/service.ts'

function makeFakeCtx(overrides: Partial<{
  chatId: number
  fromId: number
  firstName: string | undefined
  updateId: number
}> = {}) {
  const reply = vi.fn().mockResolvedValue({ message_id: 1 })
  const sendMessage = vi.fn().mockResolvedValue({ message_id: 2 })
  const sendPhoto = vi.fn().mockResolvedValue({ message_id: 3 })

  const ctx = {
    chat: { id: overrides.chatId ?? 111 },
    from: {
      id: overrides.fromId ?? 111,
      username: 'test_user',
      first_name: overrides.firstName ?? 'Тестова',
    },
    update: { update_id: overrides.updateId ?? 1000 },
    state: {},
    reply,
    telegram: { sendMessage, sendPhoto },
  }

  return { ctx: ctx as any, reply, sendMessage, sendPhoto }
}

function expectLegacyReplyKeyboardRemoved(reply: ReturnType<typeof vi.fn>) {
  expect(reply).toHaveBeenCalledWith(
    '\u2060',
    expect.objectContaining({
      parse_mode: 'HTML',
      reply_markup: { remove_keyboard: true },
    }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockFocusSubscription.mockResolvedValue(null)
  mockFocusPayment.mockResolvedValue(null)
  mockFocusCheckout.mockResolvedValue(null)
  mockPlanMessage.mockResolvedValue({ message_id: 1 })
  mockSendStateMenu.mockImplementation(async (_ctx, _userId, presentation) =>
    mockPlanMessage(
      _ctx,
      'ctx.reply',
      'start_home_screen',
      presentation.text,
      presentation.replyMarkup,
      presentation.parseMode,
    ),
  )
  mockRenderCurrentView.mockResolvedValue(undefined)
  mockSendResultSnapshot.mockResolvedValue(undefined)
  mockUserUpdate.mockResolvedValue(undefined)
  mockGetStartPayload.mockReturnValue('')
  mockParseFirstTouchPayload.mockReturnValue({ product: null, source: null, campaign: null })
  mockSyncAccessAwareChatEntryPoints.mockResolvedValue(undefined)
  mockGetUserAccessState.mockResolvedValue({
    state: 'NO_ACCESS',
    isActive: false,
    hasFocus: false,
    expiresAt: null,
  })
  mockHasActiveFocusSubscription.mockResolvedValue(false)
  mockGetUpcomingZoom.mockResolvedValue(null)
  mockGetUpcomingZoomBookingView.mockResolvedValue(null)
  mockGetOrCreateFocusInviteLink.mockResolvedValue('https://t.me/focus-channel')
  mockZoomSessionAttendeeFindUnique.mockResolvedValue(null)
  mockLoadAbTestProgress.mockResolvedValue({
    status: 'idle',
    result_key: null,
  })
})

describe('handleStart — targeted home screen routing', () => {
  it('composes the actual final menu payload for a completed no-access user', async () => {
    const actualMenu = await vi.importActual<typeof import('../../../../../src/modules/telegram-mentor/handlers/start.menu.js')>('../../../../../src/modules/telegram-mentor/handlers/start.menu.js')
    mockSendStateMenu.mockImplementation(async (ctx, userId, presentation) => actualMenu.sendStateMenu({ ...ctx, chat: undefined, from: undefined } as never, userId, presentation))
    mockResolveLinkedUserId.mockResolvedValue('user-final-payload')
    mockLoadAbTestProgress.mockResolvedValue({ status: 'completed', result_key: 'state' })
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-final-payload', role: 'USER', activeRole: 'USER', lifecycleState: 'TEST_DONE',
      testStartedAt: null, testCompletedAt: new Date(), offerShownAt: null, testResultType: 'state',
      updatedAt: new Date(), firstName: 'Надія',
    })
    const { ctx, sendPhoto } = makeFakeCtx({ chatId: 9911, fromId: 9911, updateId: 9911 })
    await handleStart(ctx)
    expect(sendPhoto).not.toHaveBeenCalled()
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    const [, , kind, text, markup] = mockPlanMessage.mock.calls[0]
    expect(kind).toBe('start_home_screen')
    expect(text.startsWith('<b>STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР</b>')).toBe(true)
    expect((text.match(/Надія/g) ?? []).length).toBe(1)
    const buttons = markup.inline_keyboard.flat()
    expect(buttons[0]).toMatchObject({ callback_data: 'open_focus_payment' })
    expect(new Set(buttons.map((button: { text: string }) => button.text)).size).toBe(buttons.length)
    for (const button of buttons) {
      expect(button.text).toBe(button.text.toLocaleUpperCase('uk-UA'))
      expect(button.text).not.toMatch(/\p{Extended_Pictographic}/u)
    }
  })
  it('TEST_DONE state renders the canonical no-access calendar home', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-state')
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'state',
      email_stage: 'captured',
    })
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-state',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'TEST_DONE',
      testStartedAt: null,
      testCompletedAt: new Date('2026-08-13T10:00:00Z'),
      offerShownAt: null,
      testResultType: 'state',
      updatedAt: new Date('2026-08-13T10:00:00Z'),
      firstName: 'Тестова',
    })

    const { ctx, reply, sendMessage } = makeFakeCtx({ chatId: 113, fromId: 113, updateId: 1013 })
    await handleStart(ctx)

    expectLegacyReplyKeyboardRemoved(reply)
    expect(sendMessage).not.toHaveBeenCalled()
    expect(mockSendResultSnapshot).not.toHaveBeenCalled()
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    const [, , transition, text, replyMarkup] = mockPlanMessage.mock.calls[0]
    expect(transition).toBe('start_home_screen')
    expect(text).toContain('<b>STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР</b>\n\nТестова')
    expect(text).not.toContain('\n\n\n')
    expect(mockPlanMessage.mock.calls[0][5]).toBe('HTML')
    expect(text).toContain('Минулого разу твій тест показав <b>СТАН</b>:')
    expect(text).toContain('Твій результат тесту збережено. Щоб розпочати програму «ФОКУС», обери формат участі.')
    expect(text).not.toContain('Найближча групова Zoom-практика')
    expect(JSON.stringify(replyMarkup)).not.toMatch(/ZOOM КАЛЕНДАР/)
    expect(JSON.stringify(replyMarkup)).toMatch(/ОБРАТИ ФОРМАТ У ФОКУСІ/)
    expect(JSON.stringify(replyMarkup)).toMatch(/show_inside_STATE/)
    expect(JSON.stringify(replyMarkup)).not.toContain('ЗАГЛЯНУТИ')
    expect(JSON.stringify(replyMarkup)).not.toContain('ЗАПИСАТИСЯ НА ZOOM')
    expect(JSON.stringify(replyMarkup)).not.toContain('zoom-calendar?zoomRole=user')
    expect(mockSendStateMenu).toHaveBeenCalledTimes(1)
    expect(mockSendStateMenu).toHaveBeenCalledWith(
      ctx,
      'user-state',
      expect.objectContaining({ replyMarkup }),
    )
    expect(mockSyncAccessAwareChatEntryPoints).toHaveBeenCalledWith('113', 'user-state')
  })

  it('TEST_DONE + NO_ACCESS uses calendar home instead of result replay', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-1')
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'action',
      email_stage: 'captured',
    })
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-1',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'TEST_DONE',
      testStartedAt: null,
      testCompletedAt: new Date('2026-07-20T10:00:00Z'),
      offerShownAt: null,
      testResultType: 'action',
      updatedAt: new Date('2026-07-20T10:00:00Z'),
      firstName: 'Тестова',
    })

    const { ctx, reply } = makeFakeCtx()
    await handleStart(ctx)

    expectLegacyReplyKeyboardRemoved(reply)
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockRenderCurrentView).not.toHaveBeenCalled()
    expect(mockSendResultSnapshot).not.toHaveBeenCalled()
    const [, , transition, text, replyMarkup] = mockPlanMessage.mock.calls[0]
    expect(transition).toBe('start_home_screen')
    expect(text).toContain('<b>STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР</b>')
    expect(text).toContain('Минулого разу твій тест показав <b>ДІЯ</b>:')
    expect(text).toContain('Твій результат тесту збережено. Щоб розпочати програму «ФОКУС», обери формат участі.')
    expect(text).not.toContain('Найближча групова Zoom-практика')
    expect(JSON.stringify(replyMarkup)).toMatch(/ОБРАТИ ФОРМАТ У ФОКУСІ/)
  })

  it('active Focus and completed 8Q deliver one canonical navigation card', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-focus-1')
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'decision',
      email_stage: 'captured',
    })
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-focus-1',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'FOCUS_PAID',
      testStartedAt: null,
      testCompletedAt: new Date('2026-07-20T10:00:00Z'),
      offerShownAt: null,
      testResultType: 'decision',
      updatedAt: new Date('2026-07-20T10:00:00Z'),
      firstName: 'Фокус',
    })
    mockGetUserAccessState.mockResolvedValue({
      state: 'FOCUS_ACTIVE',
      isActive: true,
      hasFocus: true,
      expiresAt: new Date('2026-11-15T00:00:00Z'),
    })
    mockGetUpcomingZoomBookingView.mockResolvedValue({
      id: 'zoom-focus-1',
      scheduledAt: new Date('2026-08-03T16:00:00Z'),
      requests: { zoomLink: 'https://zoom.example/focus-1' },
      isMyBooking: false,
      myQuestion: null,
      attendeesCount: 0,
    })

    const { ctx, reply, sendPhoto } = makeFakeCtx({ chatId: 120, fromId: 120, updateId: 1007 })
    await handleStart(ctx)

    expectLegacyReplyKeyboardRemoved(reply)
    expect(mockRenderCurrentView).not.toHaveBeenCalled()
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockSendStateMenu).toHaveBeenCalledTimes(1)
    const presentation = mockSendStateMenu.mock.calls[0][2]
    expect(presentation.text).toContain('Минулого разу твій тест показав <b>РІШЕННЯ</b>')
    expect(JSON.stringify(presentation.replyMarkup)).toContain('miniapp/profile?panel=journey')
    expect(JSON.stringify(presentation.replyMarkup)).toContain('ab_test:show_result')
    expect(JSON.stringify(presentation.replyMarkup)).not.toContain('open_focus_payment')
    expect(mockSendResultSnapshot).not.toHaveBeenCalled()
    expect(sendPhoto).not.toHaveBeenCalled()
    expect(mockSyncAccessAwareChatEntryPoints).toHaveBeenCalledWith('120', 'user-focus-1')
    const repeated = makeFakeCtx({ chatId: 120, fromId: 120, updateId: 1107 })
    await handleStart(repeated.ctx)
    expect(mockSendStateMenu).toHaveBeenCalledTimes(2)
    expect(mockSendStateMenu.mock.calls[1][1]).toBe('user-focus-1')
  })

  it('does not request card assets or send duplicate fallback messages', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-card-fallback')
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-card-fallback',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'FOCUS_PAID',
      testStartedAt: null,
      testCompletedAt: new Date('2026-07-20T10:00:00Z'),
      offerShownAt: null,
      testResultType: 'decision',
      updatedAt: new Date('2026-07-20T10:00:00Z'),
      firstName: 'Фокус',
    })
    mockGetUserAccessState.mockResolvedValue({
      state: 'FOCUS_ACTIVE',
      isActive: true,
      hasFocus: true,
      expiresAt: new Date('2026-11-15T00:00:00Z'),
    })
    mockGetUpcomingZoomBookingView.mockResolvedValue(null)

    const fetchMock = vi.fn().mockResolvedValue(new Response('', {
      status: 404,
      statusText: 'Not Found',
    }))
    vi.stubGlobal('fetch', fetchMock)
    const { ctx, sendPhoto } = makeFakeCtx({ chatId: 129, fromId: 129, updateId: 1019 })
    sendPhoto.mockRejectedValue(new Error('failed to get HTTP URL content'))

    try {
      await handleStart(ctx)
    } finally {
      vi.unstubAllGlobals()
    }

    expect(fetchMock).not.toHaveBeenCalled()
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockPlanMessage.mock.calls[0][2]).toBe('start_home_screen')
  })

  it('completed returning USER with current NO_ACCESS renders expired state and no booking CTA', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-return-no-access')
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'action',
      email_stage: 'captured',
    })
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-return-no-access',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'FOCUS_PAID',
      testStartedAt: null,
      testCompletedAt: new Date('2026-07-20T10:00:00Z'),
      offerShownAt: null,
      testResultType: 'action',
      updatedAt: new Date('2026-07-20T10:00:00Z'),
      firstName: 'Тестова',
    })
    mockGetUserAccessState.mockResolvedValue({
      state: 'NO_ACCESS',
      isActive: false,
      hasFocus: false,
      expiresAt: new Date('2026-07-01T00:00:00Z'),
    })
    mockGetUpcomingZoomBookingView.mockResolvedValue(null)
    mockFocusSubscription.mockResolvedValue({ status: 'expired', paidAt: new Date('2026-06-01T00:00:00Z'), expiresAt: new Date('2026-07-01T00:00:00Z'), amount: 490 })

    const { ctx, reply } = makeFakeCtx({ chatId: 121, fromId: 121, updateId: 1011 })
    await handleStart(ctx)

    expectLegacyReplyKeyboardRemoved(reply)
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    const [, , transition, text, options] = mockPlanMessage.mock.calls[0]
    expect(transition).toBe('start_home_screen')
    expect(text).toContain('<b>STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР</b>')
    expect(text).toContain('Твій доступ до ФОКУС завершився')
    expect(text).not.toContain('Після активації ФОКУСУ')
    expect(JSON.stringify(options)).toContain('ПРОДОВЖИТИ ПІДПИСКУ')
    expect(JSON.stringify(options)).toContain('miniapp/profile?panel=journey')
    expect(JSON.stringify(options)).not.toMatch(/ОБРАТИ ZOOM-ПРАКТИКУ/)
  })

  it.each([
    ['confirmed payment awaiting activation', { status: 'SUCCESS', processedAt: new Date('2026-07-03T00:00:00Z'), createdAt: new Date('2026-07-03T00:00:00Z') }, null, 'Оплату підтверджено. Доступ ще активується.'],
    ['unresolved payment', { status: 'PENDING', processedAt: null, createdAt: new Date('2026-07-03T00:00:00Z') }, null, 'Статус оплати уточнюється.'],
    ['open checkout', null, { status: 'OPENED', createdAt: new Date('2026-07-03T00:00:00Z') }, 'Статус оплати уточнюється.'],
  ])('does not offer another payment for %s', async (_name, payment, checkout, expectedText) => {
    mockResolveLinkedUserId.mockResolvedValue('user-payment-status')
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-payment-status', role: 'USER', activeRole: 'USER', lifecycleState: 'FOCUS_PAID',
      testStartedAt: null, testCompletedAt: new Date('2026-06-01T00:00:00Z'), offerShownAt: null,
      testResultType: 'state', updatedAt: new Date('2026-06-01T00:00:00Z'), firstName: 'Тестова',
    })
    mockLoadAbTestProgress.mockResolvedValue({ status: 'completed', result_key: 'state' })
    mockGetUserAccessState.mockResolvedValue({ state: 'NO_ACCESS', isActive: false, hasFocus: false, expiresAt: new Date('2026-07-01T00:00:00Z') })
    mockFocusSubscription.mockResolvedValue({ status: 'expired', paidAt: new Date('2026-06-01T00:00:00Z'), expiresAt: new Date('2026-07-01T00:00:00Z'), amount: 490 })
    mockFocusPayment.mockResolvedValue(payment)
    mockFocusCheckout.mockResolvedValue(checkout)

    const updateId = _name === 'confirmed payment awaiting activation' ? 8808 : _name === 'unresolved payment' ? 8810 : 8811
    const { ctx } = makeFakeCtx({ chatId: updateId, fromId: updateId, updateId })
    await handleStart(ctx)
    const [, , , text, markup] = mockPlanMessage.mock.calls[0]
    expect(text).toContain(expectedText)
    expect(JSON.stringify(markup)).not.toContain('open_focus_payment')
    expect(JSON.stringify(markup)).toContain('miniapp/profile?panel=journey')
  })

  it('does not make an offer when entitlement lookup is unavailable', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-unknown-access')
    mockFindUniqueOrThrow.mockResolvedValue({ id: 'user-unknown-access', role: 'USER', activeRole: 'USER', lifecycleState: 'FOCUS_PAID', testStartedAt: null, testCompletedAt: new Date('2026-06-01T00:00:00Z'), offerShownAt: null, testResultType: 'state', updatedAt: new Date('2026-06-01T00:00:00Z'), firstName: 'Тестова' })
    mockLoadAbTestProgress.mockResolvedValue({ status: 'completed', result_key: 'state' })
    mockGetUserAccessState.mockRejectedValue(new Error('unavailable'))
    const { ctx } = makeFakeCtx({ chatId: 809, fromId: 809, updateId: 8809 })
    await handleStart(ctx)
    const [, , , text, markup] = mockPlanMessage.mock.calls[0]
    expect(text).toContain(BOT_FALLBACK.accessCheck)
    expect(JSON.stringify(markup)).not.toContain('open_focus_payment')
  })

  it('completed returning USER reflects the fresh canonical access state after payment activation', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-return-flip')
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'decision',
      email_stage: 'captured',
    })
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-return-flip',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'TEST_DONE',
      testStartedAt: null,
      testCompletedAt: new Date('2026-07-20T10:00:00Z'),
      offerShownAt: null,
      testResultType: 'decision',
      updatedAt: new Date('2026-07-20T10:00:00Z'),
      firstName: 'Фокус',
    })
    mockGetUpcomingZoomBookingView.mockResolvedValue({
      id: 'zoom-flip',
      scheduledAt: new Date('2026-08-03T16:00:00Z'),
      requests: { zoomLink: 'https://zoom.example/flip' },
      isMyBooking: false,
      myQuestion: null,
      attendeesCount: 0,
    })

    mockGetUserAccessState
      .mockResolvedValueOnce({
        state: 'NO_ACCESS',
        isActive: false,
        hasFocus: false,
        expiresAt: new Date('2026-07-01T00:00:00Z'),
      })

      .mockResolvedValueOnce({
        state: 'FOCUS_ACTIVE',
        isActive: true,
        hasFocus: true,
        expiresAt: new Date('2026-11-15T00:00:00Z'),
      })
      .mockResolvedValueOnce({
        state: 'FOCUS_ACTIVE',
        isActive: true,
        hasFocus: true,
        expiresAt: new Date('2026-11-15T00:00:00Z'),
      })

    const firstCtx = makeFakeCtx({ chatId: 122, fromId: 122, updateId: 4012 })
    await handleStart(firstCtx.ctx)

    const secondCtx = makeFakeCtx({ chatId: 122, fromId: 122, updateId: 4013 })
    await handleStart(secondCtx.ctx)

    expect(mockPlanMessage).toHaveBeenCalledTimes(2)

    const firstCall = mockPlanMessage.mock.calls[0]
    expect(firstCall[3]).toContain('Твій результат тесту збережено. Щоб розпочати програму «ФОКУС», обери формат участі.')

    expect(secondCtx.sendPhoto).not.toHaveBeenCalled()
  })

  it('completed test without access does not fall back to intro', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-1b')
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-1b',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'TEST_NOT_STARTED',
      testStartedAt: new Date('2026-07-20T10:00:00Z'),
      testCompletedAt: new Date('2026-07-20T10:00:00Z'),
      offerShownAt: null,
      testResultType: 'action',
      updatedAt: new Date('2026-07-20T10:00:00Z'),
      firstName: 'Тестова',
    })
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'action',
    })

    const { ctx, reply } = makeFakeCtx({ chatId: 101, fromId: 101, updateId: 1001 })
    await handleStart(ctx)

    expectLegacyReplyKeyboardRemoved(reply)
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockRenderCurrentView).not.toHaveBeenCalled()
    expect(mockSendResultSnapshot).not.toHaveBeenCalled()
    const [, , transition, text] = mockPlanMessage.mock.calls[0]
    expect(transition).toBe('start_home_screen')
    expect(text).toContain('<b>STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР</b>')
  })

  it('completed test with magic-link payload keeps payload route priority', async () => {
    mockGetStartPayload.mockReturnValue('ml_request-123')
    mockResolveLinkedUserId.mockResolvedValue('user-ml')
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-ml',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'TEST_DONE',
      testStartedAt: null,
      testCompletedAt: new Date('2026-07-20T10:00:00Z'),
      offerShownAt: null,
      testResultType: 'action',
      updatedAt: new Date('2026-07-20T10:00:00Z'),
      firstName: 'Тестова',
    })
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'action',
      email_stage: 'captured',
    })

    const { ctx, reply } = makeFakeCtx({ chatId: 112, fromId: 112, updateId: 1006 })
    await handleStart(ctx)

    expectLegacyReplyKeyboardRemoved(reply)
    expect(mockRenderCurrentView).not.toHaveBeenCalled()
    expect(generateMagicLink).toHaveBeenCalledWith('user-ml')
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    const [, , transition, text] = mockPlanMessage.mock.calls[0]
    expect(transition).toBe('start_home_screen')
    expect(text).toContain('магічне посилання')
  })

  it('FOCUS_ACTIVE with stale intro lifecycle also resolves to conversational returning home', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-2b')
    mockLoadAbTestProgress.mockResolvedValue({
      status: 'completed',
      result_key: 'decision',
      email_stage: 'captured',
    })
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-2b',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'TEST_NOT_STARTED',
      testStartedAt: null,
      testCompletedAt: new Date('2026-07-20T10:00:00Z'),
      offerShownAt: null,
      testResultType: 'action',
      updatedAt: new Date('2026-07-20T10:00:00Z'),
      firstName: 'Фокус',
    })
    mockGetUserAccessState.mockResolvedValue({
      state: 'FOCUS_ACTIVE',
      isActive: true,
      hasFocus: true,
      expiresAt: new Date('2026-11-15T00:00:00Z'),
    })
    mockGetUpcomingZoomBookingView.mockResolvedValue({
      id: 'zoom-2',
      scheduledAt: new Date('2026-08-03T16:00:00Z'),
      requests: { zoomLink: 'https://zoom.example/2' },
      isMyBooking: false,
      myQuestion: null,
      attendeesCount: 0,
    })

    const { ctx, reply, sendPhoto } = makeFakeCtx({ chatId: 202, fromId: 202, updateId: 1002 })
    await handleStart(ctx)

    expectLegacyReplyKeyboardRemoved(reply)
    expect(mockRenderCurrentView).not.toHaveBeenCalled()
    expect(mockSendResultSnapshot).not.toHaveBeenCalled()
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockSendStateMenu).toHaveBeenCalledTimes(1)
    expect(sendPhoto).not.toHaveBeenCalled()
  })

  it('new user without first_name asks for name first', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-3')
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-3',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'NEW_USER',
      testStartedAt: null,
      testCompletedAt: null,
      offerShownAt: null,
      testResultType: null,
      updatedAt: new Date('2026-07-28T10:00:00Z'),
      firstName: null,
    })

    const { ctx, reply, sendMessage } = makeFakeCtx({ firstName: undefined, updateId: 1003 })
    ctx.from.first_name = undefined as never

    await handleStart(ctx)

    expect(sendMessage).not.toHaveBeenCalled()
    expectLegacyReplyKeyboardRemoved(reply)
    expect(mockSendStateMenu).toHaveBeenCalledTimes(1)
    expect(mockSendStateMenu).toHaveBeenCalledWith(ctx, 'user-3', expect.objectContaining({
      text: expect.stringContaining('Як тебе звати?'),
      replyMarkup: { inline_keyboard: [] },
    }))
    expect(mockSendStateMenu.mock.calls[0][2].text).toContain('STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР')
    expect(mockSetPendingName).toHaveBeenCalledWith(String(ctx.chat.id))
  })

  it('NEW_USER transitions lifecycleState to TEST_NOT_STARTED after welcome', async () => {
    mockResolveLinkedUserId.mockResolvedValue('user-5')
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-5',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'NEW_USER',
      testStartedAt: null,
      testCompletedAt: null,
      offerShownAt: null,
      testResultType: null,
      updatedAt: new Date('2026-07-28T10:00:00Z'),
      firstName: 'Тестова',
    })

    const { ctx } = makeFakeCtx({ chatId: 555, fromId: 555, updateId: 1005 })
    await handleStart(ctx)

    expect(mockUserUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-5' },
        data: expect.objectContaining({ lifecycleState: 'TEST_NOT_STARTED' }),
      }),
    )
  })

  it('creates a new Telegram user only once and ignores the duplicate /start delivery for the same update', async () => {
    mockResolveLinkedUserId.mockResolvedValue(null)
    vi.mocked(resolveOrCreateUser).mockResolvedValue({
      created: true,
      user: { id: 'user-new-1' },
    } as never)
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'user-new-1',
      role: 'USER',
      activeRole: 'USER',
      lifecycleState: 'NEW_USER',
      testStartedAt: null,
      testCompletedAt: null,
      offerShownAt: null,
      testResultType: null,
      updatedAt: new Date('2026-07-31T10:00:00Z'),
      firstName: 'Нова',
    })

    const { ctx } = makeFakeCtx({ chatId: 777, fromId: 777, updateId: 1777 })

    await handleStart(ctx)
    await handleStart(ctx)

    expect(resolveOrCreateUser).toHaveBeenCalledTimes(1)
    expect(mockFindUniqueOrThrow).toHaveBeenCalledTimes(1)
    expect(mockPlanMessage).toHaveBeenCalledTimes(1)
    expect(mockSendStateMenu).toHaveBeenCalledTimes(1)
  })
})
