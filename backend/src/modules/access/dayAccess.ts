import type { AccessControlState } from './types.js'

/**
 * The only rule for "My day": reminders, reading, saving answers and every Mini App screen use it.
 * A client never decides on its own, it reads `dayAccess` from the system state.
 */
export function hasDayAccess(
  accessControl: Pick<AccessControlState, 'hasSubscription'> | null | undefined,
  lifecycleState: string | null | undefined,
): boolean {
  return Boolean(accessControl?.hasSubscription) || lifecycleState === 'trial' || lifecycleState === 'paid'
}
