const STAFF_ROLES = ['EXPERT', 'ADMIN', 'SUPERADMIN'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]

const asStaff = (role: unknown) => STAFF_ROLES.find((item) => item === role) ?? null

/**
 * Coach rights come from the assigned role. `activeRole` is only the view picked in the app and is
 * USER by default in the database, so on its own it must never lock a coach out of the coach calendar.
 */
export function resolveStaffRole(user: { role?: unknown; activeRole?: unknown } | null | undefined): StaffRole | null {
  return asStaff(user?.role) ?? asStaff(user?.activeRole)
}
