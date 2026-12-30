/**
 * Single source of status colours in the calendar and daily sessions.
 * waiting for the user = yellow, done = green, still ahead = blue, missed = grey, cancelled/rejected = red.
 */
export type StatusKind = 'awaiting' | 'done' | 'upcoming' | 'missed' | 'failed'

export interface StatusTone {
  /** Icon colour. */
  icon: string
  /** Day indicator dot. */
  dot: string
  /** Row surface: border, background and text. */
  surface: string
}

export const STATUS_TONES: Record<StatusKind, StatusTone> = {
  awaiting: { icon: 'text-amber-300', dot: 'bg-amber-300', surface: 'border-amber-300/40 bg-amber-400/10 text-white hover:brightness-110' },
  done: { icon: 'text-emerald-300', dot: 'bg-emerald-400', surface: 'border-emerald-300/30 bg-emerald-500/10 text-white hover:brightness-110' },
  upcoming: { icon: 'text-sky-300', dot: 'bg-sky-400', surface: 'border-sky-400/30 bg-sky-500/10 text-white hover:brightness-110' },
  missed: { icon: 'text-slate-400', dot: 'bg-slate-400/70', surface: 'border-white/10 bg-white/[0.04] text-white/70 hover:brightness-110' },
  failed: { icon: 'text-rose-300', dot: 'bg-rose-400', surface: 'border-rose-300/30 bg-rose-500/10 text-white hover:brightness-110' },
}
