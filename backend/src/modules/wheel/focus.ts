import { prisma } from '../../db/client.js'
import { isWheelSphereId } from './types.js'
import type { WheelSphereId } from './types.js'

// The choice belongs to one completed wheel, so the scores themselves stay untouched.
const EVENT_TYPE = 'WHEEL_FOCUS_SELECTED'
const eventId = (wheelId: string) => `wheel-focus:${wheelId}`

export async function getWheelFocus(wheelId: string): Promise<WheelSphereId | null> {
  const event = await prisma.event.findUnique({ where: { id: eventId(wheelId) }, select: { type: true, payload: true } })
  if (event?.type !== EVENT_TYPE || !event.payload || typeof event.payload !== 'object' || Array.isArray(event.payload)) return null
  return isWheelSphereId(event.payload.sphere) ? event.payload.sphere : null
}

/** Returns false when the wheel is not the person's own. */
export async function saveWheelFocus(userId: string, wheelId: string, sphere: WheelSphereId): Promise<boolean> {
  const wheel = await prisma.userBalanceEntry.findFirst({ where: { id: wheelId, userId }, select: { id: true } })
  if (!wheel) return false
  await prisma.event.upsert({
    where: { id: eventId(wheelId) },
    create: { id: eventId(wheelId), userId, type: EVENT_TYPE, source: 'wheel', payload: { wheelId, sphere } },
    update: { payload: { wheelId, sphere } },
  })
  return true
}
