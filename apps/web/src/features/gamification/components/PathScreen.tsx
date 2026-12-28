import { Flame, HelpCircle, Star } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useGetPathQuery } from '../services/gamification.api'
import { PATH_HISTORY_LABELS, PATH_HOW_ROWS, PATH_TEXT, type PathPopupId } from '../content/pathContent'
import type { PathView } from '../types'
import PathAwardModal from './PathAwardModal'
import PathPopup from './PathPopup'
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

const WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const weekdayOf = (day: string): string => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]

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
const TILE =
  'rounded-[20px] border border-[rgba(255,255,255,0.11)] bg-[linear-gradient(145deg,rgba(255,255,255,0.075),rgba(255,255,255,0.015))] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_10px_28px_rgba(0,0,0,0.28)]'
const BAR =
  'h-1.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[rgba(255,255,255,0.08)] [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-[linear-gradient(90deg,rgb(var(--accent-soft-rgb)),var(--semantic-success))] [&::-moz-progress-bar]:bg-[rgb(var(--accent-soft-rgb))]'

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

  const span = path.next ? path.next.startsAt - path.level.startsAt : 0
  const done = path.points - path.level.startsAt

  return (
    <div className="space-y-3 px-4 pt-5 pb-6">
      <header className="px-1 pb-1">
        <p className="text-[11px] uppercase tracking-[0.22em] text-[var(--text-muted)]">{PATH_TEXT.screenTitle}</p>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{PATH_TEXT.subtitle}</p>
      </header>

      <div className="grid grid-cols-2 gap-2.5">
        <section className={TILE}>
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              <Star className="h-4 w-4 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
              {PATH_TEXT.levelLabel}
            </p>
            <HelpButton label="Що таке рівень" onClick={() => setPopup('level')} />
          </div>
          <p className="mt-2 text-xl font-semibold text-[var(--text-primary)]">{path.level.title}</p>
        </section>
        <section className={TILE}>
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              <Flame className="h-4 w-4 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
              {PATH_TEXT.rhythmLabel}
            </p>
            <HelpButton label="Що таке ритм" onClick={() => setPopup('rhythm')} />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">{path.rhythm.current} дн.</p>
        </section>
      </div>

      <section className={TILE}>
        {path.next ? <progress className={BAR} value={done} max={Math.max(1, span)} /> : null}
        <p className="mt-2.5 text-sm text-[var(--text-primary)]">
          {path.next ? PATH_TEXT.leftToNext(path.next.pointsLeft, path.next.title) : PATH_TEXT.lastLevel}
        </p>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          {path.next ? `${PATH_TEXT.approxDays(path.next.approxFullDays).replace(/\.$/, '')} · ` : ''}
          {path.points} {PATH_TEXT.pointsUnit}
        </p>
        <ol className="mt-3.5 flex items-center justify-between">
          {path.rhythm.week.map(item => (
            <li key={item.day} className="flex flex-col items-center gap-1">
              <span
                className={`h-6 w-6 rounded-full border-[1.5px] ${
                  item.active ? 'border-[var(--semantic-success)]' : 'border-[var(--border)]'
                }`}
                aria-label={item.active ? 'День у ритмі' : 'День без сесії'}
              />
              <span className="text-[10px] text-[var(--text-muted)]">{weekdayOf(item.day)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-[var(--text-muted)]">
          {path.rhythm.current > 0 ? PATH_TEXT.rhythmRecord(path.rhythm.record) : PATH_TEXT.rhythmEmpty}
        </p>
      </section>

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
