import { prisma } from '../../db/client.js'

export const GUIDE_STATES = ['OFFERED', 'OPEN', 'DISMISSED', 'DONE'] as const
export type GuideState = (typeof GUIDE_STATES)[number]

export const GUIDE_MAX_STEP = 50

const EXCURSION_PATTERN = /^[a-z0-9_-]{1,40}$/

export interface GuideProgressInput {
  excursion: string
  state: GuideState
  step: number
}

export interface GuideProgressView {
  excursion: string
  state: GuideState
  step: number
  closedAt: string | null
}

const isGuideState = (value: unknown): value is GuideState =>
  typeof value === 'string' && (GUIDE_STATES as readonly string[]).includes(value)

export function isGuideExcursion(value: unknown): value is string {
  return typeof value === 'string' && EXCURSION_PATTERN.test(value)
}

export function parseGuideProgressInput(excursion: unknown, body: unknown): GuideProgressInput | null {
  if (!isGuideExcursion(excursion)) return null
  if (!body || typeof body !== 'object') return null
  const raw = body as Record<string, unknown>
  if (!isGuideState(raw.state)) return null
  const step = raw.step === undefined ? 0 : raw.step
  if (typeof step !== 'number' || !Number.isInteger(step) || step < 0 || step > GUIDE_MAX_STEP) return null
  return { excursion, state: raw.state, step }
}

/** DONE is final: a repeated or late request never reopens a finished excursion. */
export function resolveGuideState(current: GuideState | null, requested: GuideState): GuideState {
  return current === 'DONE' ? 'DONE' : requested
}

const isClosedState = (state: GuideState): boolean => state === 'DISMISSED' || state === 'DONE'

export async function listGuideProgress(userId: string): Promise<GuideProgressView[]> {
  const rows = await prisma.guideProgress.findMany({
    where: { userId },
    orderBy: { updatedAt: 'asc' },
    select: { excursion: true, state: true, step: true, closedAt: true },
  })
  return rows.map((row) => ({
    excursion: row.excursion,
    state: row.state,
    step: row.step,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
  }))
}

/** Idempotent: the same request repeated gives the same row; unique (userId, excursion) keeps one row per excursion. */
export async function saveGuideProgress(userId: string, input: GuideProgressInput): Promise<GuideProgressView> {
  const where = { userId_excursion: { userId, excursion: input.excursion } }
  const existing = await prisma.guideProgress.findUnique({ where, select: { state: true, step: true } })
  const state = resolveGuideState(existing?.state ?? null, input.state)
  const step = state === 'DONE' && existing?.state === 'DONE' ? existing.step : input.step
  const closedAt = isClosedState(state) ? new Date() : null
  const row = await prisma.guideProgress.upsert({
    where,
    create: { userId, excursion: input.excursion, state, step, closedAt },
    update: { state, step, closedAt },
    select: { excursion: true, state: true, step: true, closedAt: true },
  })
  return {
    excursion: row.excursion,
    state: row.state,
    step: row.step,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
  }
}
