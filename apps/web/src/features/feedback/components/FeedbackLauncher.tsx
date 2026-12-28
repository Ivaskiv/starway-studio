import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { FEEDBACK_COPY } from '../content/feedback.content'
import AppFeedbackModal from './AppFeedbackModal'

/** Icon-only floating rail on the right edge, shared by the Mini App and the website. Opens the feedback modal. */
export default function FeedbackLauncher({ screen }: { screen: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <div className="pointer-events-none fixed right-2 top-1/2 z-[60] -translate-y-1/2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-label={FEEDBACK_COPY.launcher}
          title={FEEDBACK_COPY.launcher}
          className="pointer-events-auto flex h-[48px] w-[48px] items-center justify-center rounded-[18px] border border-[rgba(96,165,250,0.6)] bg-[rgba(30,58,110,0.92)] text-[rgb(96,165,250)] shadow-[0_16px_34px_rgba(15,34,70,0.28)] transition-colors hover:bg-[rgba(59,130,246,0.2)]"
        >
          <MessageSquare className="h-5 w-5 text-[rgb(96,165,250)]" aria-hidden="true" />
        </button>
      </div>
      <AppFeedbackModal isOpen={open} onClose={() => setOpen(false)} screen={screen} />
    </>
  )
}
