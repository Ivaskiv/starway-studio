import { beforeEach, describe, expect, it, vi } from 'vitest'

const gateway = vi.hoisted(() => ({ execute: vi.fn(), create: vi.fn() }))

vi.mock('@/db/client.js', () => ({ prisma: {} }))
vi.mock('@/modules/ai/gateway/index.js', () => ({ getTelegramAgentGateway: gateway.create }))
vi.mock('@/modules/telegram-mentor/services/context/request.js', () => ({
  getTelegramAiRequestContextForUser: async () => ({ lifecycle: null, subscription: { status: 'active' }, recentConversation: [] }),
}))
vi.mock('@/modules/telegram-mentor/services/context/intelligence.js', async original => ({
  ...(await original<object>()),
  appendTelegramConversationTurn: async () => undefined,
}))

import { assistantChat } from '@/modules/assistant/service.js'
import { coachUnavailableCode } from '@/modules/telegram-mentor/conversation/engine/coachUnavailable.js'

const MESSAGE = 'Мене втомлює та дратує щоранку писати 10 річних цілей'
const answer = { agentId: 'mentor_agent', artifact: { type: 'assistant_response_artifact', payload: { response: 'Що в цьому втомлює найбільше?' } } }

/** The coach chat of the app. If one of these fails, people get no coach at all. */
describe('coach dialogue of the app', () => {
  beforeEach(() => {
    gateway.execute.mockReset().mockResolvedValue(answer)
    gateway.create.mockReset().mockReturnValue({ execute: gateway.execute })
  })

  it.each([MESSAGE, 'Не можу почати', 'Що мені робити далі?', 'Боюсь', '…'])('sends "%s" to the mentor, not to a bot menu phrase', async message => {
    const result = await assistantChat('user', message)
    expect(gateway.execute).toHaveBeenCalledWith(expect.objectContaining({ agentKey: 'mentor', message }))
    expect(result.reply).toBe('Що в цьому втомлює найбільше?')
    expect(result.meta.unavailableCode).toBeNull()
  })

  it('stays calm when the model cannot even be created', async () => {
    gateway.create.mockImplementation(() => { throw new Error("Failed to create provider 'openai'.") })
    const result = await assistantChat('user', MESSAGE)
    expect(result.meta).toMatchObject({ scenario: 'assistant_unavailable', unavailableCode: 'K1' })
    expect(result.reply).not.toMatch(/меню|AI|провайдер|provider/i)
  })

  it('names the reason with a short code', () => {
    expect(coachUnavailableCode(Object.assign(new Error('x'), { cause: Object.assign(new Error('quota'), { status: 429 }) }))).toBe('K2')
    expect(coachUnavailableCode(new Error('assistant answer timeout'))).toBe('K3')
    expect(coachUnavailableCode(null)).toBe('K0')
  })
})
