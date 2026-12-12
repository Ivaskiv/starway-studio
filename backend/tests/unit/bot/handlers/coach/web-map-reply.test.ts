import { beforeEach, describe, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ access: vi.fn(), coach: vi.fn(), user: vi.fn(), send: vi.fn(), reply: vi.fn(), completion: vi.fn(), log: vi.fn(), events: new Map<string, any>() }))
vi.mock('../../../../../src/lib/openai.js', () => ({ openai: { chat: { completions: { create: m.completion } } } }))
vi.mock('../../../../../src/db/client.js', () => ({ prisma: { user: { findUnique: m.user }, event: { create: async ({ data }: any) => { const event = { ...data, createdAt: new Date() }; m.events.set(data.id, event); return event }, findUnique: async ({ where }: any) => m.events.get(where.id) ?? null, update: async ({ where, data }: any) => { const event = { ...m.events.get(where.id), ...data }; m.events.set(where.id, event); return event } } } }))
vi.mock('../../../../../src/lib/telegram.js', () => ({ sendUserTelegramMessage: m.send }))
vi.mock('../../../../../src/lib/telegram/messageFormatter.js', () => ({ replyWithTelegramMessage: m.reply }))
vi.mock('../../../../../src/bot/handlers/coach/access.js', () => ({ checkCoachAccess: m.access, resolveLinkedCoachUserByTelegramId: m.coach }))
import { createWebMapReplyRequest, registerWebMapReplyHandlers, setWebMapQuestionMessage } from '../../../../../src/bot/handlers/coach/web-map-reply.js'

let chatSequence = 40
describe('coach WEB map ForceReply', () => {
  let action: any, aiAction: any, draftAction: any, middleware: any, ctx: any, token: string
  beforeEach(async () => {
    vi.resetAllMocks()
    m.events.clear()
    vi.spyOn(console, 'info').mockImplementation(m.log)
    m.access.mockResolvedValue(true)
    m.coach.mockResolvedValue({ id: 'coach', role: 'EXPERT', expertId: 'expert' })
    m.user.mockImplementation(async ({ where }: any) => where.id === 'coach'
      ? { expertId: 'expert', role: 'EXPERT', deletedAt: null, telegramEnabled: true }
      : { expertId: 'expert', deletedAt: null, telegramEnabled: true, telegramLinks: [{ chatId: '1234' }] })
    m.send.mockResolvedValue(true)
    m.reply.mockResolvedValue({ message_id: 50 })
    m.completion.mockResolvedValue({ model: 'gpt-4.1-mini', usage: { total_tokens: 42 }, choices: [{ message: { content: 'Draft' } }] })
    registerWebMapReplyHandlers({ action: (pattern: RegExp, handler: unknown) => { if (pattern.source.startsWith('^wmr')) action = handler; else if (pattern.source.startsWith('^wma')) aiAction = handler; else draftAction = handler }, use: (handler: unknown) => { middleware = handler } } as any)
    const chatId = ++chatSequence
    token = await createWebMapReplyRequest({ userId: 'original-user', expertId: 'expert', coachId: 'coach', chatId: String(chatId), question: 'Question', aiConsent: false })
    await setWebMapQuestionMessage(token, 10)
    ctx = { match: [null, token], from: { id: chatId }, chat: { id: chatId, type: 'private' }, callbackQuery: { message: { message_id: 10 } }, answerCbQuery: vi.fn().mockResolvedValue(undefined) }
  })
  async function answer(text = 'Human answer', replyId = 50) {
    const next = vi.fn()
    await middleware({ ...ctx, message: { message_id: 60, text, reply_to_message: { message_id: replyId } } }, next)
    return next
  }
  it('binds the callback and sends a reply to the original user only once', async () => {
    await action(ctx)
    expect(m.reply).toHaveBeenCalledWith(ctx, expect.any(String), expect.objectContaining({ reply_markup: expect.objectContaining({ force_reply: true }) }))
    await answer()
    await action(ctx)
    await answer()
    expect(m.user).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'original-user' } }))
    expect(m.send).toHaveBeenCalledTimes(1)
    expect(m.send).toHaveBeenCalledWith('1234', 'Human answer', { entities: [] })
    expect(m.reply).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('НАДІСЛАНО'))
  })
  it('resolves an existing question callback after the handler process restarts', async () => {
    vi.resetModules()
    const restarted = await import('../../../../../src/bot/handlers/coach/web-map-reply.js')
    let restartedAction: any
    restarted.registerWebMapReplyHandlers({
      action: (pattern: RegExp, handler: unknown) => {
        if (pattern.source.startsWith('^wmr')) restartedAction = handler
      },
      use: () => undefined,
    } as any)
    await restartedAction(ctx)
    expect(m.reply).toHaveBeenCalledWith(ctx, expect.any(String), expect.objectContaining({ reply_markup: expect.objectContaining({ force_reply: true }) }))
  })
  it('rejects a callback when its persisted question is missing', async () => {
    m.events.clear()
    await action(ctx)
    expect(m.reply).not.toHaveBeenCalled()
    expect(ctx.answerCbQuery).toHaveBeenCalledWith('Запит недоступний')
  })
  it('rejects wrong coach and a substituted source message', async () => {
    m.coach.mockResolvedValueOnce({ id: 'other', role: 'EXPERT', expertId: 'expert' })
    await action(ctx)
    expect(m.reply).not.toHaveBeenCalled()
    ctx.callbackQuery.message.message_id = 11
    await action(ctx)
    expect(m.reply).not.toHaveBeenCalled()
  })
  it('ignores unrelated text and rejects reassigned users or invalid links', async () => {
    await action(ctx)
    expect(await answer('unrelated', 51)).toHaveBeenCalled()
    m.user.mockImplementation(async ({ where }: any) => where.id === 'coach' ? { expertId: 'expert', role: 'EXPERT', telegramEnabled: true } : { expertId: 'other', telegramEnabled: true, telegramLinks: [{ chatId: '9876' }] })
    await answer()
    m.user.mockImplementation(async ({ where }: any) => where.id === 'coach' ? { expertId: 'expert', role: 'EXPERT', telegramEnabled: true } : { expertId: 'expert', telegramEnabled: true, telegramLinks: [{ chatId: '-10022' }] })
    await answer()
    expect(m.send).not.toHaveBeenCalled()
  })
  it('does not acknowledge a failed transport and permits retry', async () => {
    await action(ctx)
    m.send.mockRejectedValueOnce(new Error('private error'))
    await answer()
    expect(m.reply).toHaveBeenLastCalledWith(expect.anything(), expect.stringContaining('НЕ ВДАЛОСЯ'))
    await answer()
    expect(m.send).toHaveBeenCalledTimes(2)
    expect(m.reply).toHaveBeenLastCalledWith(expect.anything(), expect.stringContaining('НАДІСЛАНО'))
  })
  async function consentRequest() {
    token = await createWebMapReplyRequest({ userId: 'original-user', expertId: 'expert', coachId: 'coach', chatId: String(ctx.chat.id), question: 'Private question', aiConsent: true })
    await setWebMapQuestionMessage(token, 10)
    ctx.match = [null, token]
  }
  it('requires question consent and authorized coach in the same expert scope', async () => {
    await aiAction(ctx)
    expect(m.completion).not.toHaveBeenCalled()
    await consentRequest()
    m.coach.mockResolvedValueOnce({ id: 'other', role: 'EXPERT', expertId: 'expert' })
    await aiAction(ctx)
    m.coach.mockResolvedValueOnce({ id: 'coach', role: 'EXPERT', expertId: 'other' })
    await aiAction(ctx)
    m.user.mockImplementationOnce(async () => ({ role: 'EXPERT', expertId: 'expert', telegramEnabled: true })).mockResolvedValueOnce({ expertId: 'other' })
    await aiAction(ctx)
    expect(m.completion).not.toHaveBeenCalled()
  })
  it('keeps AI consent bound to each question', async () => {
    const withoutConsent = token
    await consentRequest()
    const withConsent = token
    expect(withConsent).not.toBe(withoutConsent)
    ctx.match = [null, withoutConsent]
    await aiAction(ctx)
    expect(m.completion).not.toHaveBeenCalled()
    ctx.match = [null, withConsent]
    await aiAction(ctx)
    expect(m.completion).toHaveBeenCalledTimes(1)
    expect(m.completion.mock.calls[0][0].messages[1].content).toContain('Private question')
  })
  it('deduplicates concurrent generation, shows the draft only to coach, and delivers coach text', async () => {
    await consentRequest()
    let finish!: (value: unknown) => void
    m.completion.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const first = aiAction(ctx)
    while (!finish) await Promise.resolve()
    await aiAction(ctx)
    expect(m.completion).toHaveBeenCalledTimes(1)
    finish({ model: 'gpt-4.1-mini', usage: { total_tokens: 42 }, choices: [{ message: { content: 'Draft' } }] })
    await first
    expect(m.send).not.toHaveBeenCalled()
    expect(m.reply).toHaveBeenCalledWith(ctx, expect.stringContaining('Draft'), expect.anything())
    expect(JSON.stringify(m.log.mock.calls)).not.toContain('Private question')
    expect(m.log).toHaveBeenCalledWith('WEB_MAP_COACH_AI_USAGE', expect.objectContaining({ model: 'gpt-4.1-mini', total_tokens: 42 }))
    expect(m.completion.mock.calls[0][1]).toEqual({ maxRetries: 0 })
    ctx.match = [null, 'e', token]
    ctx.callbackQuery.message.message_id = 50
    m.reply.mockResolvedValueOnce({ message_id: 51 })
    await draftAction(ctx)
    await answer('Edited by coach', 51)
    expect(m.send).toHaveBeenCalledWith('1234', 'Edited by coach', { entities: [] })
  })
  it('resolves a draft callback after module reload', async () => {
    await consentRequest()
    await aiAction(ctx)
    vi.resetModules()
    const restarted = await import('../../../../../src/bot/handlers/coach/web-map-reply.js')
    let restartedDraft: any
    restarted.registerWebMapReplyHandlers({ action: (pattern: RegExp, handler: unknown) => { if (pattern.source.startsWith('^wm([ec])')) restartedDraft = handler }, use: () => undefined } as any)
    ctx.match = [null, 'e', token]
    ctx.callbackQuery.message.message_id = 50
    m.reply.mockClear()
    await restartedDraft(ctx)
    expect(m.reply).toHaveBeenCalledWith(ctx, expect.any(String), expect.objectContaining({ reply_markup: expect.objectContaining({ force_reply: true }) }))
  })
  it('cancels the draft without sending it and leaves manual reply available', async () => {
    await consentRequest()
    await aiAction(ctx)
    ctx.match = [null, 'c', token]
    ctx.callbackQuery.message.message_id = 50
    ctx.editMessageReplyMarkup = vi.fn().mockResolvedValue(undefined)
    await draftAction(ctx)
    expect(m.send).not.toHaveBeenCalled()
    ctx.match = [null, token]
    ctx.callbackQuery.message.message_id = 10
    await action(ctx)
    await answer('Manual after cancel')
    expect(m.send).toHaveBeenCalledWith('1234', 'Manual after cancel', { entities: [] })
  })
  it('preserves manual replies and allows another attempt after a provider error', async () => {
    await consentRequest()
    m.completion.mockRejectedValueOnce({ status: 429, message: 'Private question' })
    await aiAction(ctx)
    expect(m.reply).toHaveBeenCalledWith(ctx, expect.stringContaining('перевантажений'))
    expect(JSON.stringify(m.log.mock.calls)).not.toContain('Private question')
    await aiAction(ctx)
    expect(m.completion).toHaveBeenCalledTimes(2)
    ctx.match = [null, token]
    await action(ctx)
    await answer()
    expect(m.send).toHaveBeenCalledWith('1234', 'Human answer', { entities: [] })
  })

})
