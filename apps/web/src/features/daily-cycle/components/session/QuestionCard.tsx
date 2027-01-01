import type { ReactNode } from 'react'
import { useEffect, useLayoutEffect, useRef } from 'react'

interface SessionQuestion {
  id: string
  label: string
  hint?: string
  placeholder?: string
  metaLabel?: string
  type: 'text' | 'textarea'
}

interface QuestionCardProps {
  question: SessionQuestion
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  onSubmit?: () => void
  /** Put the cursor into the answer field as soon as the question appears. */
  focusAnswer?: boolean
  children?: ReactNode
}

export function QuestionCard({ question, value, onChange, onBlur, focusAnswer = false, children }: QuestionCardProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${input.scrollHeight}px`
  }, [value, question.id])
  useEffect(() => {
    if (focusAnswer) inputRef.current?.focus({ preventScroll: true })
  }, [focusAnswer, question.id])
  return (
    <div className="glass-card min-w-0 break-words p-4">
      {question.metaLabel ? (
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[rgb(var(--accent-soft-rgb))]">
          {question.metaLabel}
        </p>
      ) : null}
      <p className="text-base font-semibold text-[var(--text-primary)]">{question.label}</p>
      {question.hint ? (
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{question.hint}</p>
      ) : null}

      <div className="mt-3">
        <textarea
          ref={inputRef}
          rows={3}
          value={value}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          onKeyDown={e => e.stopPropagation()}
          placeholder={question.placeholder}
          className="min-h-[84px] max-h-60 w-full resize-none overflow-y-auto break-words rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-white/35 focus:border-white/20 focus:outline-none"
        />
      </div>

      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  )
}

export type { SessionQuestion }

export default QuestionCard
