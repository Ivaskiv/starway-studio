import { HelpCircle } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useGetPathQuery } from '../services/gamification.api'
import { PATH_HISTORY_LABELS, PATH_HOW_ROWS, PATH_TEXT, type PathPopupId } from '../content/pathContent'
import type { PathView } from '../types'
import PathAwardModal from './PathAwardModal'
import PathPopup from './PathPopup'
import PathSummary from './PathSummary'
import { PATH_GLOW, PATH_THEME } from './pathTheme'
import PathRoad, { type RoadEntryView } from './PathRoad'

const SEEN_PREFIX = 'starway:path-popup:'

function readSeen(key: string): boolean {
  try {
    return window.localStorage.getItem(SEEN_PREFIX + key) === '1'
  } catch {
    return false
  }
}

function markSeen(key: string): void {
  try {
    window.localStorage.setItem(SEEN_PREFIX + key, '1')
  } catch {
    /* storage is optional */
  }
}

const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' }).format(new Date(iso))

/** Which popup opens by itself: only «introduction» and «new level», each once, and only on this screen. */
export function resolveAutoPopup(path: PathView): { id: PathPopupId; seenKey: string } | null {
  const hasMorning = path.history.some(item => item.kind === 'morning')
  if (hasMorning && !readSeen('intro')) return { id: 'intro', seenKey: 'intro' }
  if (path.level.level > 1 && !readSeen(`level:${path.level.level}`)) return { id: 'newLevel', seenKey: `level:${path.level.level}` }
  return null
}

function HelpButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)]">
      <HelpCircle className="h-4 w-4" />
    </button>
  )
}

const CARD = 'rounded-[20px] border border-[var(--border)] bg-[var(--bg-secondary)] p-4'

export default function PathScreen() {
  const { data: path } = useGetPathQuery()
  const [popup, setPopup] = useState<PathPopupId | null>(null)
  const [seenKey, setSeenKey] = useState<string | null>(null)
  const [award, setAward] = useState<RoadEntryView | null>(null)

  useEffect(() => {
    if (!path) return
    const auto = resolveAutoPopup(path)
    if (auto) {
      setPopup(auto.id)
      setSeenKey(auto.seenKey)
    }
  }, [path])

  const closePopup = () => {
    if (seenKey) markSeen(seenKey)
    setSeenKey(null)
    setPopup(null)
  }

  if (!path) {
    return (
      <div className="px-4 pt-5">
        <p className="text-[11px] uppercase tracking-[0.22em] text-[var(--text-muted)]">{PATH_TEXT.screenTitle}</p>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{PATH_TEXT.subtitle}</p>
      </div>
    )
  }

  return (
    <div className={`space-y-3 px-4 pt-5 pb-6 ${PATH_THEME} ${PATH_GLOW}`}>
      <PathSummary path={path} renderHelp={(id, label) => <HelpButton label={label} onClick={() => setPopup(id)} />} />

      <PathRoad path={path} onOpen={setAward} />

      <section className={CARD}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">{PATH_TEXT.howTitle}</h3>
          <HelpButton label="За що нараховуються бали" onClick={() => setPopup('points')} />
        </div>
        <ul className="mt-3 space-y-2 text-sm">
          {PATH_HOW_ROWS.map(([label, value]) => (
            <li key={label} className="flex items-center justify-between gap-3">
              <span className="text-[var(--text-secondary)]">{label}</span>
              <span className="text-right text-[var(--text-primary)]">{value}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={CARD}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">{PATH_TEXT.historyTitle}</h3>
          <HelpButton label="Чому бали не зараховано" onClick={() => setPopup('notCredited')} />
        </div>
        {path.history.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">{PATH_TEXT.historyEmpty}</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {path.history.map(item => (
              <li key={`${item.kind}-${item.at}`} className="flex items-center justify-between gap-3">
                <span className="text-[var(--text-secondary)]">
                  {formatDate(item.at)}, {(PATH_HISTORY_LABELS[item.kind] ?? PATH_HISTORY_LABELS.other)}
                  {item.days ? ` ${item.days} дн.` : ''}
                </span>
                <span className="text-[var(--text-primary)]">{item.points > 0 ? `+${item.points}` : item.points < 0 ? item.points : 'відзнака'}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <PathAwardModal entry={award} onClose={() => setAward(null)} />
      <PathPopup popup={popup} onClose={closePopup} levelTitle={path.level.title} />
    </div>
  )
}
