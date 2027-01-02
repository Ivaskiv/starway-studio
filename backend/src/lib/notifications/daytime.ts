const KYIV = 'Europe/Kyiv'
const DAY_MINUTES = 24 * 60
const OPENS_AT = 10 * 60
const CLOSES_AT = 21 * 60

function kyivMinutes(date: Date): number {
  const [hours, minutes] = date
    .toLocaleTimeString('en-GB', { timeZone: KYIV, hour: '2-digit', minute: '2-digit', hour12: false })
    .split(':')
    .map(Number)
  return (hours % 24) * 60 + minutes
}

/** An invitation due at night waits for 10:00 in Kyiv. */
export function moveToDaytime(date: Date): Date {
  const minutes = kyivMinutes(date)
  if (minutes >= OPENS_AT && minutes < CLOSES_AT) return date
  const wait = (OPENS_AT - minutes + DAY_MINUTES) % DAY_MINUTES
  return new Date(date.getTime() + wait * 60_000)
}
