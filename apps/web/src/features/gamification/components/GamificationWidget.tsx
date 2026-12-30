import { useNavigate } from 'react-router-dom'

import { useGetPathQuery } from '../services/gamification.api'
import { PATH_TEXT } from '../content/pathContent'
import PathSummary from './PathSummary'
import { PATH_THEME } from './pathTheme'

/** «Мій шлях» block for the profile: the same summary as on the path screen; a tap opens the full road. */
export default function GamificationWidget() {
  const navigate = useNavigate()
  const { data: path } = useGetPathQuery()
  const open = () => navigate('/miniapp/profile?panel=path')

  return (
    <div
      role="link"
      aria-label={PATH_TEXT.screenTitle}
      tabIndex={0}
      onClick={open}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') open()
      }}
      className={`block w-full cursor-pointer text-left ${PATH_THEME}`}
    >
      {path ? (
        <PathSummary path={path} />
      ) : (
        <span className="dashboard-liquid-card block p-4">
          <span className="block text-[11px] uppercase tracking-[0.2em] text-[var(--text-muted)]">{PATH_TEXT.screenTitle}</span>
          <span className="mt-1 block text-sm text-[var(--text-secondary)]">{PATH_TEXT.subtitle}</span>
        </span>
      )}
    </div>
  )
}
