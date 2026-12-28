import { HelpCircle } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useGetPathQuery } from '../services/gamification.api'
import { PATH_HISTORY_LABELS, PATH_HOW_ROWS, PATH_TEXT, type PathPopupId } from '../content/pathContent'
import type { PathView } from '../types'
import PathPopup from './PathPopup'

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
const BAR =
  'h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[rgba(255,255,255,0.08)] [&::-webkit-progress-value]:bg-[rgb(var(--accent-soft-rgb))] [&::-moz-progress-bar]:bg-[rgb(var(--accent-soft-rgb))]'

export default function PathScreen() {
  const { data: path } = useGetPathQuery()
  const [popup, setPopup] = useState<PathPopupId | null>(null)
  const [seenKey, setSeenKey] = useState<string | null>(null)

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

  if (!path) return <div className="px-4 pt-5 text-sm text-[var(--text-muted)]">{PATH_TEXT.screenTitle}</div>

  const span = path.next ? path.next.startsAt - path.level.startsAt : 0
  const done = path.points - path.level.startsAt

  return (
    <div className="space-y-3 px-4 pt-5 pb-6">
      <section className={CARD}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--text-muted)]">{PATH_TEXT.levelLabel}</p>
            <h2 className="mt-1 text-2xl font-medium text-[var(--text-primary)]">{path.level.title}</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{path.level.meaning}</p>
          </div>
          <HelpButton label="Що таке рівень" onClick={() => setPopup('level')} />
        </div>
        <div className="mt-4 space-y-2">
          {path.next ? <progress className={BAR} value={done} max={Math.max(1, span)} /> : null}
          <p className="text-sm text-[var(--text-primary)]">
            {path.next ? PATH_TEXT.leftToNext(path.next.pointsLeft, path.next.title) : PATH_TEXT.lastLevel}
          </p>
          {path.next ? <p className="text-xs text-[var(--text-muted)]">{PATH_TEXT.approxDays(path.next.approxFullDays)}</p> : null}
          <p className="text-xs text-[var(--text-muted)]">{path.points} {PATH_TEXT.pointsUnit}</p>
        </div>
        <ol className="mt-4 flex items-center justify-between gap-1" aria-label={PATH_TEXT.stagesTitle}>
          {path.stages.map(stage => (
            <li
              key={stage.stage}
              className={`rounded-full border px-2 py-1 text-[10px] uppercase tracking-wide ${
                stage.current
                  ? 'border-[rgb(var(--accent-soft-rgb))] text-[var(--text-primary)]'
                  : stage.reached
                    ? 'border-[var(--border)] text-[var(--text-secondary)]'
                    : 'border-[var(--border)] text-[var(--text-muted)]'
              }`}
            >
              {stage.stage}
            </li>
          ))}
        </ol>
      </section>

      <section className={CARD}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">{PATH_TEXT.rhythmTitle}</h3>
          <HelpButton label="Що таке ритм" onClick={() => setPopup('rhythm')} />
        </div>
        <ol className="mt-3 flex items-center justify-between">
          {path.rhythm.week.map(item => (
            <li key={item.day} className="flex flex-col items-center gap-1.5">
              <span
                className={`h-7 w-7 rounded-full border ${
                  item.active ? 'border-[rgb(var(--accent-soft-rgb))] bg-[rgb(var(--accent-soft-rgb))]' : 'border-[var(--border)]'
                }`}
                aria-label={item.active ? 'День у ритмі' : 'День без сесії'}
              />
              <span className="text-[10px] text-[var(--text-muted)]">{weekdayOf(item.day)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-[var(--text-secondary)]">
          {path.rhythm.current > 0
            ? `${PATH_TEXT.rhythmCurrent(path.rhythm.current)} · ${PATH_TEXT.rhythmRecord(path.rhythm.record)}`
            : PATH_TEXT.rhythmEmpty}
        </p>
        <ul className="mt-3 space-y-1.5">
          {path.milestones.map(item => (
            <li key={item.days} className={`text-xs ${item.reached ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>
              {item.days} дн. · +{item.points} {PATH_TEXT.pointsUnit}
            </li>
          ))}
        </ul>
      </section>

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
                  {formatDate(item.at)}, {(PATH_HISTORY_LABELS[item.kind] ?? PATH_HISTORY_LABELS.other).toLowerCase()}
                  {item.days ? ` ${item.days} дн.` : ''}
                </span>
                <span className="text-[var(--text-primary)]">+{item.points}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <PathPopup popup={popup} onClose={closePopup} levelTitle={path.level.title} />
    </div>
  )
}
