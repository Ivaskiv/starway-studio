/** Pure rules of the guide: what is done, what matters now. Everything comes from data the person already has. */
export interface GuideFacts {
  dayAccess: boolean
  /** Minutes since midnight in Kyiv, the clock of the calendar. */
  nowMinutes: number
  eveningMinutes: number
  /** null: could not be read or is closed for this person, so the guide says nothing about it. */
  hasWheel: boolean | null
  wheelAgeDays: number | null
  morningEver: boolean | null
  eveningEver: boolean | null
  taskEver: boolean | null
  zoomEver: boolean | null
  morningToday: boolean
  eveningToday: boolean
  openTasks: number
  /** Nearest confirmed meeting within a day, as a ready label: «сьогодні о 19:00». */
  nextZoomLabel: string | null
}

export type GuideTarget = { route: string } | { step: string }

export interface GuideItem {
  id: string
  text: string
  target: GuideTarget
}

const PLANS = '/miniapp/profile?panel=subscription'
const MORNING: GuideTarget = { route: '/miniapp/daily-cycle?session=morning' }
const EVENING: GuideTarget = { route: '/miniapp/daily-cycle?session=evening' }

const DAY_OPENS_MINUTES = 5 * 60
const EVENING_OPENS_MINUTES = 18 * 60
const WHEEL_REPEAT_DAYS = 30

export interface FirstStep extends GuideItem {
  title: string
  done: boolean
}

/** Ticks itself from real data: nothing has to be marked by hand. */
export function getFirstSteps(facts: GuideFacts): FirstStep[] {
  const steps: Array<Omit<FirstStep, 'done'> & { done: boolean | null }> = [
    { id: 'wheel', title: 'Колесо балансу', done: facts.hasWheel, target: { route: '/miniapp/tracker?panel=wheel' }, text: 'Оціни 8 сфер життя. Це точка, з якої буде видно зміни.' },
    { id: 'morning', title: 'Перший ранок', done: facts.morningEver, target: MORNING, text: 'Дай відповідь на ранкові питання. Після них з’являться завдання дня.' },
    { id: 'task', title: 'Перше завдання', done: facts.taskEver, target: { step: 'tasks' }, text: 'Вибери одне завдання й зроби маленький крок.' },
    { id: 'evening', title: 'Перший вечір', done: facts.eveningEver, target: EVENING, text: 'Підсумуй день, і отримаєш його аналіз.' },
    { id: 'zoom', title: 'Перший Zoom', done: facts.zoomEver, target: { step: 'booking' }, text: 'Запишись на зручний день.' },
  ]
  return steps.filter((step): step is FirstStep => step.done !== null)
}

/** What matters right now, the most timely first. Calm wording: an open door, never a debt. */
export function getGuideNotes(facts: GuideFacts): GuideItem[] {
  const notes: GuideItem[] = []
  if (facts.nextZoomLabel) notes.push({ id: 'zoom', text: `Zoom ${facts.nextZoomLabel}.`, target: { route: '/miniapp/zoom-calendar' } })
  if (!facts.dayAccess) {
    notes.push({ id: 'access', text: 'Щоденні питання відкриваються з підпискою або ФОКУСом.', target: { route: PLANS } })
    return notes
  }
  const eveningOpen = facts.nowMinutes >= Math.min(EVENING_OPENS_MINUTES, facts.eveningMinutes)
  if (eveningOpen && !facts.eveningToday) notes.push({ id: 'evening', text: 'Вечірні питання відкриті: кілька хвилин на підсумок дня.', target: EVENING })
  if (!eveningOpen && facts.nowMinutes >= DAY_OPENS_MINUTES && !facts.morningToday) {
    notes.push({ id: 'morning', text: 'Ранкові питання відкриті: з них починається день.', target: MORNING })
  }
  if (facts.openTasks > 0) notes.push({ id: 'tasks', text: facts.openTasks === 1 ? 'Є одне завдання на сьогодні.' : `Завдань на сьогодні: ${facts.openTasks}. Достатньо почати з одного.`, target: { step: 'tasks' } })
  if (facts.wheelAgeDays !== null && facts.wheelAgeDays >= WHEEL_REPEAT_DAYS) {
    notes.push({ id: 'wheel', text: 'Минув місяць від останнього колеса. Можна порівняти, що змінилося.', target: { route: '/miniapp/tracker?panel=wheel' } })
  }
  return notes
}
