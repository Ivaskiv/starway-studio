import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { FEEDBACK_COPY } from '../content/feedback.content'
import AppFeedbackModal from './AppFeedbackModal'

/** Small badge in the top-right corner of the Profile tab. A sibling of the tab button, never nested in it. */
export default function FeedbackNavBadge({ screen }: { screen: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={FEEDBACK_COPY.launcher}
        title={FEEDBACK_COPY.launcher}
        className="absolute right-[9%] top-0 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-[rgba(255,255,255,0.35)] bg-[rgb(var(--accent-soft-rgb))] shadow-[0_6px_14px_rgba(var(--accent-rgb),0.45)]"
      >
        <MessageSquare className="h-3.5 w-3.5 text-white" aria-hidden="true" />
      </button>
      <AppFeedbackModal isOpen={open} onClose={() => setOpen(false)} screen={screen} />
    </>
  )
}
