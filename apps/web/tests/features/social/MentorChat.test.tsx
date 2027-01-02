// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ sent: [] as unknown[], answer: async (): Promise<unknown> => ({}) }))
vi.mock('@/features/assistant/services/assistant.api', () => ({
  useSendAssistantMessageMutation: () => [(body: unknown) => ({ unwrap: async () => { api.sent.push(body); return api.answer() } })],
}))
import MiniAppMentorSection from '@/features/social/components/MiniAppMentorSection'
import { useMiniAppMentorChat } from '@/features/social/hooks/useMiniAppMentorChat'

function Chat() {
  const chat = useMiniAppMentorChat({ userId: 'u' })
  return <MiniAppMentorSection chatInput={chat.chatInput} chatMessages={chat.chatMessages} isSending={chat.isSending} onChatInputChange={chat.setChatInput} onSendMessage={chat.sendMessage} />
}

async function send(text: string) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => root.render(<Chat />))
  const field = container.querySelector('textarea')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Надіслати повідомлення"]')!.click())
  const result = { text: container.textContent ?? '', field: field.value }
  await act(async () => root.unmount())
  return result
}

describe('coach chat', () => {
  beforeEach(() => { api.sent = [] })

  it('sends a multi-line message and shows the answer', async () => {
    api.answer = async () => ({ reply: 'Що втомлює найбільше?', meta: { unavailableCode: null } })
    const result = await send('Перший рядок\nДругий рядок')
    expect(api.sent).toEqual([{ message: 'Перший рядок\nДругий рядок' }])
    expect(result.text).toContain('Що втомлює найбільше?')
    expect(result.field).toBe('')
  })

  it.each([
    ['the model is unavailable', async () => ({ reply: 'Зараз відповідь не склалася.', meta: { unavailableCode: 'K2' } }), '(K2)'],
    ['the server fails', async () => { throw { status: 503 } }, '(503)'],
    ['access is closed', async () => { throw { status: 403, data: { message: 'Потрібно відновити доступ' } } }, 'Потрібно відновити доступ'],
  ])('keeps the text in the field when %s', async (_name, reply, shown) => {
    api.answer = reply
    const result = await send('Моя думка')
    expect(result.field).toBe('Моя думка')
    expect(result.text).toContain(shown)
  })
})
