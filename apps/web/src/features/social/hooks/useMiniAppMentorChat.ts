import { useEffect, useRef, useState } from 'react'

import { useSendAssistantMessageMutation } from '@/features/assistant/services/assistant.api'
import { TOUR_TEXT } from '@/features/guide/content/tourContent'
import type { MiniAppChatMessage } from '@/features/social/types/miniapp'

const INITIAL_MESSAGES: MiniAppChatMessage[] = [
  { role: 'ai', text: TOUR_TEXT.assistantGreeting },
]

interface UseMiniAppMentorChatOptions {
  userId: string
  context?: string | null
}

const UNAVAILABLE_TEXT = 'Зараз відповідь не склалася. Твоє повідомлення лишилося в полі, надішли його ще раз за хвилину.'

const CONTEXT_PROMPTS: Record<string, string> = {
  morning: 'Починаємо ранкову рефлексію. Яка твоя головна ціль на сьогодні?',
  evening: 'Час підбити підсумок дня. Що сьогодні вдалось і що забереш у завтра?',
}

export function useMiniAppMentorChat({ userId, context }: UseMiniAppMentorChatOptions) {
  const [chatMessages, setChatMessages] = useState<MiniAppChatMessage[]>(INITIAL_MESSAGES)
  const [chatInput, setChatInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  // The shared API layer renews an expired session by itself; a raw fetch does not.
  const [requestAnswer] = useSendAssistantMessageMutation()
  const handledContextRef = useRef<string | null>(null)

  /** The person never has to type it again: the text returns to the field. */
  const keepForRetry = (text: string, notice: string, code?: string | number | null) => {
    setChatMessages((messages) => [
      ...messages.filter((message, index) => index !== messages.length - 1 || message.role !== 'user'),
      { role: 'ai', text: code ? `${notice} (${code})` : notice },
    ])
    setChatInput((current) => current || text)
  }

  const sendTextMessage = async (rawText: string) => {
    if (!rawText.trim() || isSending) return
    const text = rawText.trim()

    setChatInput('')
    setChatMessages((messages) => [...messages, { role: 'user', text }])
    setIsSending(true)

    try {
      const data = await requestAnswer({ message: text }).unwrap()
      const reply = data.reply || data.message || data.mentorMessage?.content || ''
      const code = data.meta?.unavailableCode
      if (!reply || code) {
        keepForRetry(text, reply || UNAVAILABLE_TEXT, code)
        return
      }
      setChatMessages((messages) => [...messages, { role: 'ai', text: reply }])
    } catch (error) {
      const { status, data } = (error && typeof error === 'object' ? error : {}) as { status?: number | string; data?: { message?: unknown } | null }
      console.error('[MiniAppMentorChat] assistant unavailable', { userId, context, status })
      const refusal = status === 403 && typeof data?.message === 'string' ? data.message : null
      keepForRetry(text, refusal ?? UNAVAILABLE_TEXT, refusal ? null : status)
    } finally {
      setIsSending(false)
    }
  }

  const sendMessage = async () => {
    await sendTextMessage(chatInput)
  }

  useEffect(() => {
    if (!context || !CONTEXT_PROMPTS[context]) return
    if (handledContextRef.current === context) return
    handledContextRef.current = context
    void sendTextMessage(CONTEXT_PROMPTS[context])
  }, [context])

  return {
    chatInput,
    chatMessages,
    isSending,
    sendMessage,
    setChatInput,
  }
}
