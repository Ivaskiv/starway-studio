import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { FEEDBACK_COPY } from '../content/feedback.content'
import AppFeedbackModal from './AppFeedbackModal'

/** Always-available entry above the Mini App navigation. Opens the shared feedback modal. */
export default function FeedbackLauncher({ screen }: { screen: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="ios-glass-soft fixed bottom-[calc(7.5rem+env(safe-area-inset-bottom))] right-4 z-[60] inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold text-[var(--text-primary)]"
      >
        <MessageSquare className="h-4 w-4 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
        {FEEDBACK_COPY.launcher}
      </button>
      <AppFeedbackModal isOpen={open} onClose={() => setOpen(false)} screen={screen} />
    </>
  )
}
