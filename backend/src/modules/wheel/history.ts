import type { Prisma } from '@starway/db/prisma-client'
import { prisma } from '../../db/client.js'
import { WHEEL_SPHERES } from './types.js'
import type { WheelScore } from './types.js'

/**
 * Completed wheels live only in UserBalanceEntry: one row is one finished pass. Drafts stay on the
 * person's device and never reach this table. All reports and comparisons read completed wheels here.
 */
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

export type CompletedWheel = { id: string; createdAt: Date; scores: WheelScore[] }
type WheelRow = { id: string; createdAt: Date; scores: unknown }
type Db = Pick<Prisma.TransactionClient, 'userBalanceEntry'>

/** Only the spheres the record really has: a missing one is unknown, not zero. */
export function readSavedScores(value: unknown): WheelScore[] {
  if (!value || typeof value !== 'object') return []
  return WHEEL_SPHERES.flatMap((categoryId) => {
    const score: unknown = Reflect.get(value, categoryId)
    return typeof score === 'number' && Number.isFinite(score) ? [{ categoryId, score }] : []
  })
}

export function isSamePass(
  first: { createdAt: Date; scores: WheelScore[] },
  second: { createdAt: Date; scores: WheelScore[] },
): boolean {
  if (Math.abs(first.createdAt.getTime() - second.createdAt.getTime()) > DUPLICATE_WINDOW_MS) return false
  const key = (scores: WheelScore[]) => scores.map(({ categoryId, score }) => `${categoryId}:${score}`).sort().join('|')
  return key(first.scores) === key(second.scores)
}

/** Repeated requests could leave twin rows before saving became idempotent; the earliest one is the pass. */
export function toCompletedWheels(rows: WheelRow[]): CompletedWheel[] {
  const oldestFirst = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  return oldestFirst.reduce<CompletedWheel[]>((wheels, row) => {
    const wheel = { id: row.id, createdAt: row.createdAt, scores: readSavedScores(row.scores) }
    const last = wheels.at(-1)
    if (wheel.scores.length && !(last && isSamePass(last, wheel))) wheels.push(wheel)
    return wheels
  }, [])
}

const select = { id: true, createdAt: true, scores: true } as const

/** Newest first. */
export async function listCompletedWheels(userId: string, limit = 24, db: Db = prisma): Promise<CompletedWheel[]> {
  const rows = await db.userBalanceEntry.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit, select })
  return toCompletedWheels(rows).reverse()
}

export async function getWheelBefore(userId: string, wheel: CompletedWheel, db: Db = prisma): Promise<CompletedWheel | null> {
  const rows = await db.userBalanceEntry.findMany({
    where: { userId, id: { not: wheel.id }, createdAt: { lt: wheel.createdAt } },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select,
  })
  return toCompletedWheels(rows).reverse().find(item => !isSamePass(item, wheel)) ?? null
}

export async function findCompletedWheels(userId: string, from: Date, to: Date, db: Db = prisma): Promise<CompletedWheel[]> {
  // Look slightly back, so a twin of a pass finished just before the period is not counted inside it.
  const rows = await db.userBalanceEntry.findMany({
    where: { userId, createdAt: { gte: new Date(from.getTime() - DUPLICATE_WINDOW_MS), lte: to } },
    orderBy: { createdAt: 'desc' },
    select,
  })
  return toCompletedWheels(rows).filter(({ createdAt }) => createdAt >= from).reverse()
}

function safeTimeZone(timeZone: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: timeZone || 'Europe/Kyiv' }).resolvedOptions().timeZone
  } catch {
    return 'Europe/Kyiv'
  }
}

function wallClock(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(item => item.type === type)?.value)
  return { year: part('year'), month: part('month'), day: part('day'), asUtc: Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second')) }
}

/**
 * The week a report covers: the report day and six days before it, whole days in the person's zone.
 * The regular report goes out on Sunday, so that is exactly Monday to Sunday.
 */
export function resolveReportWeek(end: Date, timeZone?: string | null): { from: Date; to: Date } {
  const zone = safeTimeZone(timeZone)
  const today = wallClock(end, zone)
  const midnight = Date.UTC(today.year, today.month - 1, today.day) - 6 * DAY_MS
  // The zone's offset is taken at the midnight itself, so clock changes inside the week do not shift it.
  const offsetAt = (moment: number) => wallClock(new Date(moment), zone).asUtc - moment
  const guess = midnight - offsetAt(midnight)
  return { from: new Date(midnight - offsetAt(guess)), to: end }
}
