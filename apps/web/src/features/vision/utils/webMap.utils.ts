import type { MonthPlan, WebMap } from "@/features/web-map/services/web-map.api"
import { isWheelSphereId, WHEEL_CATEGORY_MAP } from '@/features/wheel/types/wheel.types'

// Only translate exact legacy fallback templates; never rewrite user-authored text.
export function displayWebMapText(text: string, sphere: string): string {
  if (!isWheelSphereId(sphere)) return text
  const label = WHEEL_CATEGORY_MAP.get(sphere)?.nameUk
  if (!label) return text
  if (text === `Стабілізувати сферу ${sphere}`) return `Стабілізувати сферу «${label}»`
  if (text === `Перехід від поточного стану до нової норми через короткий системний цикл у сфері "${sphere}".`) return `Перехід від поточного стану до нової норми через короткий системний цикл у сфері «${label}».`
  const generated = [
    `Фокус на сфері "${sphere}"`,
    `Поступово підсилити сферу "${sphere}" через прості регулярні дії.`,
    `Описати бажаний результат у сфері "${sphere}"`,
    `План розвитку для сфери "${sphere}".`,
  ]
  return generated.includes(text) ? text.replace(`"${sphere}"`, `«${label}»`) : text
}

function compareMonthPlans(left: MonthPlan, right: MonthPlan) {
  if (left.year !== right.year) {
    return left.year - right.year
  }

  return left.month - right.month
}

export function getCurrentMonth(map: WebMap | null) {
  if (!map || map.months.length === 0) return null

  const now = new Date()
  const currentMonth = now.getMonth() + 1
  const currentYear = now.getFullYear()

  const exactMatch =
    map.months.find(month => month.month === currentMonth && month.year === currentYear) ?? null

  if (exactMatch) return exactMatch

  const sameYearMonths = map.months
    .filter(month => month.year === currentYear)
    .sort(compareMonthPlans)

  const latestPastMonth =
    [...sameYearMonths].reverse().find(month => month.month < currentMonth) ?? null

  if (latestPastMonth) return latestPastMonth

  const earliestFutureMonth = sameYearMonths.find(month => month.month > currentMonth) ?? null

  if (earliestFutureMonth) return earliestFutureMonth

  const sortedMonths = [...map.months].sort(compareMonthPlans)
  return sortedMonths[sortedMonths.length - 1] ?? null
}
