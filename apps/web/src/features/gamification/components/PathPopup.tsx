import { BaseModal } from '@/features/modals/BaseModal'
import { PATH_THEME } from './pathTheme'
import { PATH_POPUPS, type PathPopupId } from '../content/pathContent'

interface PathPopupProps {
  popup: PathPopupId | null
  onClose: () => void
  /** Level title for the «new level» popup. */
  levelTitle?: string
}

/** Always centered both ways, one action, no animation. */
export default function PathPopup({ popup, onClose, levelTitle }: PathPopupProps) {
  const content = popup ? PATH_POPUPS[popup] : null
  return (
    <BaseModal
      isOpen={Boolean(content)}
      onClose={onClose}
      fitVisualViewport
      containerClassName="z-[1000] items-center justify-center p-4"
      panelClassName={`max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)] ${PATH_THEME}`}
    >
      {content ? (
        <div className="space-y-3" role="dialog" aria-label={content.title}>
          <h3 className="text-lg font-medium text-[var(--text-primary)]">
            {popup === 'newLevel' && levelTitle ? `Новий рівень: ${levelTitle}` : content.title}
          </h3>
          {content.paragraphs.map(text => (
            <p key={text} className="text-sm leading-relaxed text-[var(--text-secondary)]">{text}</p>
          ))}
          <button type="button" onClick={onClose} className="hero-cta-primary mt-2 w-full rounded-2xl py-3 text-sm font-semibold">
            {content.action}
          </button>
        </div>
      ) : null}
    </BaseModal>
  )
}
