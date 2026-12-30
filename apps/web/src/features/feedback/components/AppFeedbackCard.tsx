import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { GlassCard } from '@/ui'
import { FEEDBACK_COPY } from '../content/feedback.content'
import AppFeedbackModal from './AppFeedbackModal'
import ProfileRow from '@/features/social/components/ProfileRow'

/** Entry card for places where feedback is offered inline (profile). Opens the shared modal. */
export default function AppFeedbackCard({ variant = 'card' }: { variant?: 'card' | 'row' }) {
  const [open, setOpen] = useState(false)

  if (variant === 'row') {
    return (
      <>
        <ProfileRow icon={MessageSquare} title={FEEDBACK_COPY.entryButton} sub={FEEDBACK_COPY.entrySub} onClick={() => setOpen(true)} ariaHasPopup="dialog" />
        <AppFeedbackModal isOpen={open} onClose={() => setOpen(false)} screen="profile" />
      </>
    )
  }

  return (
    <>
      <GlassCard className="p-4">
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="flex w-full items-center gap-3 text-left">
          <span className="btn-icon h-10 w-10 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true">
            <MessageSquare className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-[var(--text-primary)]">{FEEDBACK_COPY.entryButton}</span>
            <span className="mt-0.5 block text-xs text-[var(--text-muted)]">{FEEDBACK_COPY.entrySub}</span>
          </span>
        </button>
      </GlassCard>
      <AppFeedbackModal isOpen={open} onClose={() => setOpen(false)} screen="profile" />
    </>
  )
}
