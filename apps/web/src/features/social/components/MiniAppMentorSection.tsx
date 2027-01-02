import { useLayoutEffect, useRef } from 'react'
import { ArrowRight, MessageCircle } from 'lucide-react'

import { GUIDE_NAME, TOUR_TEXT } from '@/features/guide/content/tourContent'
import VegaMark from '@/features/guide/VegaMark'
import { requestGuideTour } from '@/features/guide/guideTourState'
import type { MiniAppChatMessage } from '@/features/social/types/miniapp'

interface MiniAppMentorSectionProps {
  context?: string | null
  chatInput: string
  chatMessages: MiniAppChatMessage[]
  isSending: boolean
  isSyncing?: boolean
  onChatInputChange: (value: string) => void
  onSendMessage: () => void | Promise<void>
  onOpenTelegram?: () => void | Promise<void>
}

export default function MiniAppMentorSection({
  context,
  chatInput,
  chatMessages,
  isSending,
  isSyncing = false,
  onChatInputChange,
  onSendMessage,
  onOpenTelegram,
}: MiniAppMentorSectionProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // The field grows with the text and scrolls inside once it reaches its limit.
  useLayoutEffect(() => {
    const field = inputRef.current
    if (!field) return
    field.style.height = 'auto'
    field.style.height = `${field.scrollHeight}px`
  }, [chatInput])
  const isSessionContext = context === 'morning' || context === 'evening'

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-[var(--border)] px-4 pt-4 pb-2">
        <div className="flex items-center gap-3">
          <VegaMark size={40} className="flex-none" />
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">{GUIDE_NAME}</p>
            <p className="flex items-center gap-1 text-xs text-[var(--color-success)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-success)]" />
              Готовий до діалогу
            </p>
          </div>
        </div>
        {isSessionContext && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (isSyncing) return
                void onOpenTelegram?.()
              }}
              aria-busy={isSyncing}
              className="inline-flex items-center justify-center rounded-xl border border-[rgba(var(--accent-soft-rgb),0.34)] bg-[rgba(var(--accent-rgb),0.08)] px-3 py-2 text-xs font-semibold tracking-[0.04em] text-[rgb(var(--accent-soft-rgb))] transition-all hover:border-[rgba(var(--accent-soft-rgb),0.46)] hover:bg-[rgba(var(--accent-rgb),0.14)] disabled:opacity-70"
            >
              <MessageCircle className="mr-1.5 h-3.5 w-3.5" />
              Telegram
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {chatMessages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={message.role === 'user' ? 'flex justify-end' : 'flex items-end justify-start gap-2'}
          >
            {message.role === 'ai' && <VegaMark size={32} className="flex-none" />}
            <div
              className={[
                'max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed',
                message.role === 'user'
                  ? 'rounded-br-sm bg-[var(--accent)] text-white'
                  : 'rounded-bl-sm border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)]',
              ].join(' ')}
            >
              {message.text}
            </div>
          </div>
        ))}
        {chatMessages.length === 1 && !isSessionContext && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={requestGuideTour}
              className="min-h-11 rounded-xl border border-[rgba(var(--accent-soft-rgb),0.34)] bg-[rgba(var(--accent-rgb),0.08)] px-3 py-2 text-xs font-semibold text-[rgb(var(--accent-soft-rgb))]"
            >
              {TOUR_TEXT.assistantChip}
            </button>
          </div>
        )}
        {isSending && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-2.5 text-sm text-[var(--text-muted)]">
              ···
            </div>
          </div>
        )}
      </div>

      <div data-guide="coach-input" className="border-t border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={2}
            value={chatInput}
            onChange={(event) => onChatInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void onSendMessage()
              }
            }}
            aria-label="Повідомлення"
            placeholder="Напиши думку або питання…"
            className="max-h-40 min-w-0 flex-1 resize-none overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] px-4 py-2.5 text-base leading-relaxed text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
          />
          <button
            type="button"
            onClick={() => void onSendMessage()}
            disabled={!chatInput.trim() || isSending}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white disabled:opacity-50"
            aria-label="Надіслати повідомлення"
            title="Надіслати повідомлення"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
