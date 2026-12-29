import {
  ArrowDown, ArrowUp, CalendarCheck, Compass, Crown, Eye, Flag, Flame, MapPin, Map as MapIcon, MessageSquare, Moon,
  Scale, Star, Sun, Target, TrendingUp, Zap, type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'

import {
  RHYTHM_TITLES, ROAD_BADGES, ROAD_TARGETS, ROAD_ORDER, ROAD_TEXT, type RoadIconId,
} from '../content/pathContent'
import type { PathView } from '../types'
import { layoutRoad, ROAD_WIDTH, wrapLabel } from './pathLayout'

const ICONS: Record<RoadIconId, LucideIcon> = {
  eye: Eye, sun: Sun, moon: Moon, steps: TrendingUp, calendar: CalendarCheck, flame: Flame, target: Target,
  wheel: Compass, map: MapIcon, scale: Scale, chat: MessageSquare, pin: MapPin, flag: Flag, bolt: Zap, star: Star, crown: Crown,
}

export interface RoadEntryView {
  id: string
  title: string
  sub: string
  text: string
  reached: boolean
  big: boolean
  gold: boolean
  icon: RoadIconId
  stage?: string
  now: boolean
  /** Where the item can be completed right away; absent once received. */
  href?: string
}

export function buildRoadEntries(path: PathView): RoadEntryView[] {
  const firstOpen = path.levels.find(level => !level.reached)?.level ?? null
  return ROAD_ORDER.map((entry): RoadEntryView => {
    if (entry.kind === 'level') {
      const level = path.levels[entry.level - 1]
      const previous = path.levels[entry.level - 2]
      const tail = level.reached ? ROAD_TEXT.levelDone : `${ROAD_TEXT.levelOpen(level.startsAt)} ${ROAD_TEXT.pointsLeft(Math.max(0, level.startsAt - path.points))}`
      return {
        id: `level-${level.level}`, title: level.title, sub: level.meaning, text: `${level.meaning}. ${tail}`,
        reached: level.reached, big: true, gold: false, icon: entry.icon,
        stage: previous && previous.stage === level.stage ? undefined : level.stage,
        now: firstOpen === level.level,
        href: level.reached ? undefined : ROAD_TARGETS.levelByStage[level.stage],
      }
    }
    if (entry.kind === 'badge') {
      const badge = ROAD_BADGES[entry.key]
      return { id: `badge-${entry.key}`, title: badge.title, sub: badge.sub, text: badge.text, reached: path.badges[entry.key], big: false, gold: false, icon: entry.icon, now: false, href: path.badges[entry.key] ? undefined : ROAD_TARGETS[entry.key] }
    }
    const milestone = path.milestones.find(item => item.days === entry.days)
    return {
      id: `rhythm-${entry.days}`, title: RHYTHM_TITLES[entry.days] ?? `${entry.days} дн.`, sub: ROAD_TEXT.rhythmSub(milestone?.points ?? 0),
      text: `${milestone?.text ?? ''} Нагорода: ${milestone?.points ?? 0} балів.`, reached: milestone?.reached ?? false, big: false, gold: true, icon: entry.icon, now: false,
      href: milestone?.reached ? undefined : ROAD_TARGETS.rhythm,
    }
  })
}

interface PathRoadProps {
  path: PathView
  onOpen: (entry: RoadEntryView) => void
}

const FAB_STEP = 56
const FAB_SHIFT = ['translate-x-0', '-translate-x-14', '-translate-x-28', '-translate-x-[168px]', '-translate-x-[224px]'] as const

export default function PathRoad({ path, onOpen }: PathRoadProps) {
  const gradientId = useId()
  const nowRef = useRef<SVGGElement | null>(null)
  const fabRef = useRef<HTMLButtonElement | null>(null)
  const fabShiftRef = useRef(0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [fab, setFab] = useState<{ shift: number; direction: 'up' | 'down' | 'none' }>({ shift: 0, direction: 'none' })
  const [hovered, setHovered] = useState<string | null>(null)
  useEffect(() => {
    const update = () => {
      const button = fabRef.current
      const now = nowRef.current
      if (!button) return
      const viewport = window.innerHeight
      const nav = document.querySelector('.miniapp-bottomnav')?.getBoundingClientRect().top ?? viewport
      let direction: 'up' | 'down' | 'none' = 'none'
      if (now) {
        const rect = now.getBoundingClientRect()
        if (rect.top > nav - 8) direction = 'down'
        else if (rect.bottom < 8) direction = 'up'
      }
      // Slide left in 56px steps until the button no longer covers a node or a label.
      const box = button.getBoundingClientRect()
      const baseLeft = box.left + fabShiftRef.current * FAB_STEP
      const items = Array.from(rootRef.current?.querySelectorAll('[role="listitem"]') ?? []).map(item => item.getBoundingClientRect())
      let shift = 0
      for (; shift < FAB_SHIFT.length - 1; shift += 1) {
        const left = baseLeft - shift * FAB_STEP
        const right = left + box.width
        const hit = items.some(item => item.right > left - 6 && item.left < right + 6 && item.bottom > box.top - 6 && item.top < box.bottom + 6)
        if (!hit) break
      }
      fabShiftRef.current = shift
      setFab(prev => (prev.shift === shift && prev.direction === direction ? prev : { shift, direction }))
    }
    let frame = 0
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    schedule()
    window.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
    }
  }, [path])

  const entries = useMemo(() => buildRoadEntries(path), [path])
  const layout = useMemo(() => layoutRoad(entries.map(entry => ({ id: entry.id, big: entry.big, stage: entry.stage, now: entry.now }))), [entries])
  const byId = new Map(entries.map(entry => [entry.id, entry]))

  const lastReachedY = Math.max(0, ...layout.nodes.filter(node => byId.get(node.id)?.reached).map(node => node.y))
  const currentY = layout.nodes.find(node => node.now)?.y ?? lastReachedY
  const offset = (value: number) => Math.max(0, Math.min(1, value / layout.height))

  const stageProgress = new Map<string, { done: number; total: number }>()
  let stageName = ''
  for (const entry of entries) {
    if (entry.stage) stageName = entry.stage
    if (!entry.id.startsWith('level-')) continue
    const current = stageProgress.get(stageName) ?? { done: 0, total: 0 }
    stageProgress.set(stageName, { done: current.done + (entry.reached ? 1 : 0), total: current.total + 1 })
  }

  const segments = layout.nodes.slice(1).map((node, index) => {
    const from = layout.nodes[index]
    const mid = (from.y + node.y) / 2
    return `M${from.x} ${from.y} C${from.x} ${mid},${node.x} ${mid},${node.x} ${node.y}`
  })

  const hoveredNode = hovered ? layout.nodes.find(node => node.id === hovered) : undefined
  const hoveredEntry = hovered ? byId.get(hovered) : undefined
  const tipLines = hoveredEntry ? wrapLabel(hoveredEntry.text, 30) : []
  const tipHeight = 24 + tipLines.length * 14
  const tipX = hoveredNode ? Math.max(4, Math.min(ROAD_WIDTH - 204, hoveredNode.x - 100)) : 0
  const tipY = hoveredNode ? Math.max(4, hoveredNode.y - hoveredNode.radius - 10 - tipHeight) : 0

  return (
    <div ref={rootRef} className="relative">
      <svg viewBox={`0 0 ${ROAD_WIDTH} ${layout.height}`} className="block h-auto w-full overflow-visible" role="list" aria-label="Дорога шляху">
        <defs>
          <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={layout.height}>
            <stop offset="0" className="[stop-color:var(--semantic-success)]" />
            <stop offset={offset(currentY - 120)} className="[stop-color:var(--semantic-success)]" />
            <stop offset={offset(currentY)} className="[stop-color:rgb(var(--accent-soft-rgb))]" />
            <stop offset={offset(currentY + 160)} className="[stop-color:var(--text-muted)]" />
            <stop offset="1" className="[stop-color:var(--text-muted)]" />
          </linearGradient>
          <linearGradient id={`${gradientId}-glass`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.075" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.015" />
          </linearGradient>
          <linearGradient id={`${gradientId}-current`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="[stop-color:rgb(var(--accent-soft-rgb))]" stopOpacity="0.22" />
            <stop offset="1" className="[stop-color:rgb(var(--accent-soft-rgb))]" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {segments.map(d => (
          <path key={d} d={d} fill="none" stroke={`url(#${gradientId})`} strokeWidth="3.2" strokeDasharray="1 9" strokeLinecap="round" opacity="0.85" />
        ))}

        {layout.headers.map(header => {
          const progress = stageProgress.get(header.stage)
          const isCurrent = stageOfNow(entries) === header.stage
          return (
            <g key={header.stage}>
              <rect x="16" y={header.y} width="358" height="40" rx="16" fill={`url(#${gradientId}-${isCurrent ? 'current' : 'glass'})`} className={isCurrent ? 'stroke-[rgb(var(--accent-soft-rgb))]' : 'stroke-white/10'} strokeOpacity={isCurrent ? 0.55 : 1} strokeWidth="1" />
              <text x="32" y={header.y + 24} className={`text-[11px] font-semibold tracking-[0.24em] ${isCurrent ? 'fill-[rgb(var(--accent-soft-rgb))]' : 'fill-[var(--text-secondary)]'}`}>{header.stage}</text>
              <text x="358" y={header.y + 24} textAnchor="end" className="fill-[var(--text-muted)] text-[11px]">{progress ? `${progress.done} з ${progress.total}` : ''}</text>
            </g>
          )
        })}

        {layout.nodes.map(node => {
          const entry = byId.get(node.id)
          if (!entry) return null
          const Icon = ICONS[entry.icon]
          const tone = entry.reached ? (entry.gold ? 'warning' : 'success') : entry.now ? 'accent' : 'muted'
          const strokeClass = { warning: 'stroke-[var(--semantic-warning)]', success: 'stroke-[var(--semantic-success)]', accent: 'stroke-[rgb(var(--accent-soft-rgb))]', muted: 'stroke-[var(--border)]' }[tone]
          const textClass = { warning: 'text-[var(--semantic-warning)]', success: 'text-[var(--semantic-success)]', accent: 'text-[var(--text-primary)]', muted: 'text-[var(--text-muted)]' }[tone]
          const subLines = wrapLabel(entry.sub, 19)
          const total = 1 + subLines.length
          const top = node.y - ((total - 1) * 13) / 2
          const size = node.radius * 0.9
          return (
            <g
              key={node.id}
              ref={entry.now ? nowRef : undefined}
              role="listitem"
              tabIndex={0}
              aria-label={`${entry.title}: ${entry.reached ? ROAD_TEXT.received : ROAD_TEXT.notReceived}`}
              className={`cursor-pointer outline-none ${entry.reached ? (entry.gold ? '[filter:drop-shadow(0_6px_10px_rgba(233,196,106,0.2))]' : '[filter:drop-shadow(0_6px_10px_rgba(61,220,151,0.2))]') : entry.now ? '[filter:drop-shadow(0_6px_12px_rgba(79,140,255,0.45))]' : ''}`}
              onClick={() => onOpen(entry)}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(entry) } }}
              onMouseEnter={() => setHovered(node.id)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(node.id)}
              onBlur={() => setHovered(null)}
            >
              {entry.now ? <circle cx={node.x} cy={node.y} r={node.radius + 6} className="fill-none stroke-[rgb(var(--accent-soft-rgb))]" strokeOpacity="0.25" strokeWidth="5" /> : null}
              <circle cx={node.x} cy={node.y} r={node.radius} className={`fill-[var(--surface)] ${strokeClass}`} strokeWidth="1.6" />
              <g className={textClass}>
                <Icon x={node.x - size / 2} y={node.y - size / 2} width={size} height={size} strokeWidth={1.8} />
              </g>
              {entry.reached ? (
                <g transform={`translate(${node.x + node.radius * 0.72} ${node.y - node.radius * 0.72})`}>
                  <circle r="8.5" className="fill-[var(--surface)] stroke-[var(--semantic-success)]" strokeWidth="1.6" />
                  <path d="M-3.6 0.4 L-1.2 2.8 L4.2 -3.2" fill="none" className="stroke-[var(--semantic-success)]" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                </g>
              ) : null}
              {entry.now ? (
                <g>
                  <rect x={node.x - 28} y={node.y - node.radius - 28} width="56" height="19" rx="9" className="fill-[var(--text-primary)]" />
                  <text x={node.x} y={node.y - node.radius - 15} textAnchor="middle" className="fill-[var(--bg)] text-[10px] font-bold tracking-[0.1em]">{ROAD_TEXT.here}</text>
                </g>
              ) : null}
              <text x={node.labelX} y={top} textAnchor={node.labelAnchor} className={`text-[11.5px] font-semibold ${entry.reached || entry.now ? 'fill-[var(--text-primary)]' : 'fill-[var(--text-muted)]'}`} dominantBaseline="middle">
                {entry.title}
                {subLines.map(line => (
                  <tspan key={line} x={node.labelX} dy="13" className="fill-[var(--text-muted)] text-[10.5px] font-normal">{line}</tspan>
                ))}
              </text>
            </g>
          )
        })}

        {hoveredNode && hoveredEntry ? (
          <g className="pointer-events-none">
            <rect x={tipX} y={tipY} width="200" height={tipHeight} rx="12" className="fill-[var(--surface)] stroke-[var(--border)]" />
            <text x={tipX + 10} y={tipY + 16} className={`text-[11.5px] font-semibold ${hoveredEntry.reached ? 'fill-[var(--semantic-success)]' : 'fill-[var(--text-primary)]'}`}>
              {hoveredEntry.reached ? ROAD_TEXT.received : ROAD_TEXT.notReceived}
            </text>
            {tipLines.map((line, index) => (
              <text key={line} x={tipX + 10} y={tipY + 31 + index * 14} className="fill-[var(--text-secondary)] text-[11px]">{line}</text>
            ))}
          </g>
        ) : null}
      </svg>

      <div className="pointer-events-none sticky bottom-[calc(env(safe-area-inset-bottom)+124px)] z-10 flex h-0 justify-end">
        <button
          ref={fabRef}
          type="button"
          aria-label={ROAD_TEXT.toCurrent}
          onClick={() => nowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          className={`pointer-events-auto flex h-11 w-11 -translate-y-full items-center justify-center rounded-full border border-[rgb(var(--accent-soft-rgb))] bg-[var(--surface)] text-[rgb(var(--accent-soft-rgb))] shadow-[0_8px_22px_rgba(79,140,255,0.28)] transition-transform ${FAB_SHIFT[fab.shift]} ${fab.direction === 'none' ? 'invisible' : ''}`}
        >
          {fab.direction === 'up' ? <ArrowUp className="h-5 w-5" /> : <ArrowDown className="h-5 w-5" />}
        </button>
      </div>
    </div>
  )
}

function stageOfNow(entries: RoadEntryView[]): string {
  let stage = ''
  for (const entry of entries) {
    if (entry.stage) stage = entry.stage
    if (entry.now) return stage
  }
  return ''
}
