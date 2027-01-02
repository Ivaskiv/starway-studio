import FeedbackNavBadge from '@/features/feedback/components/FeedbackNavBadge'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export type BottomNavTab = 'focus' | 'home' | 'library' | 'ai' | 'tracker' | 'profile' | 'notifications' | 'participants' | 'battle' | 'analytics' | 'more'
export type BottomNavVariant = 'user' | 'coach'

export interface BottomNavProps {
  activeTab: BottomNavTab
  onTabChange: (tab: BottomNavTab) => void
  variant?: BottomNavVariant
}

type NavItem = {
  id: BottomNavTab
  label: string
  Icon: () => ReactNode
}

function FocusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
      <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
      <rect x="4" y="5" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 3v4M16 3v4M4 10h16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
      <path
        d="M3.75 10.75 12 4l8.25 6.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6.75 9.75v8.5a1 1 0 0 0 1 1h8.5a1 1 0 0 0 1-1v-8.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.75 19.25v-5a1 1 0 0 1 1-1h2.5a1 1 0 0 1 1 1v5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.92"
      />
    </svg>
  )
}

function LibraryIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
      <path
        d="M6.25 5.25h7.25a2 2 0 0 1 2 2v10.5H8.25a2 2 0 0 0-2 2V5.25Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 7.25h2.25A1.75 1.75 0 0 1 19.5 9v10.75h-9.25a2 2 0 0 1-2-2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.92"
      />
      <path
        d="M9 9.25h4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  )
}

function AIIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
      <path
        d="M12 3.5 13.75 8.25 18.5 10 13.75 11.75 12 16.5 10.25 11.75 5.5 10l4.75-1.75L12 3.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18.25 4.75 18.8 6.2l1.45.55-1.45.55-.55 1.45-.55-1.45-1.45-.55 1.45-.55.55-1.45ZM6.25 15.6l.65 1.65 1.65.65-1.65.65-.65 1.65-.65-1.65-1.65-.65 1.65-.65.65-1.65Z"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.56"
      />
    </svg>
  )
}

function TrackerIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
      <path
        d="m12 3.75 6.75 5.5L12 20.25 5.25 9.25 12 3.75Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m12 3.75 2.8 5.5L12 20.25 9.2 9.25 12 3.75Z"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.82"
      />
      <path
        d="M5.25 9.25h13.5"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        opacity="0.42"
      />
    </svg>
  )
}

function ProfileIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
      <path
        d="M12 12.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 19.25a7.5 7.5 0 0 1 14 0"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

const USER_NAV_ITEMS: NavItem[] = [
  { id: 'focus', label: 'ФОКУС', Icon: FocusIcon },
  { id: 'tracker', label: 'ABSYSTEM', Icon: TrackerIcon },
  { id: 'home', label: 'Календар', Icon: CalendarIcon },
  { id: 'ai', label: 'КОУЧ', Icon: AIIcon },
  { id: 'profile', label: 'ПРОФІЛЬ', Icon: ProfileIcon },
]

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
      <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 2 6.5H4c.5-1 2-2.5 2-6.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 19a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

const COACH_NAV_ITEMS: NavItem[] = [
  { id: 'notifications', label: 'Сповіщення', Icon: BellIcon },
  { id: 'home', label: 'Календар', Icon: HomeIcon },
  { id: 'participants', label: 'Учасники', Icon: ProfileIcon },
  { id: 'analytics', label: 'Аналітика', Icon: LibraryIcon },
  { id: 'more', label: 'Ще', Icon: AIIcon },
]

export default function BottomNav({
  activeTab,
  onTabChange,
  variant = 'user',
}: BottomNavProps) {
  const navItems = variant === 'coach' ? COACH_NAV_ITEMS : USER_NAV_ITEMS

  return (
    <nav className="miniapp-bottomnav-shell" aria-label={variant === 'coach' ? 'Coach Mini App navigation' : 'Mini App navigation'} data-miniapp-nav-variant={variant}>
      <div className="miniapp-bottomnav">
        {navItems.map(({ id, label, Icon }) => {
          const active = activeTab === id

          const tab = (
            <button
              key={id}
              type="button"
              data-miniapp-tab={id}
              onClick={() => onTabChange(id)}
              className={cn(
                'miniapp-bottomnav__item group',
                active && 'miniapp-bottomnav__item--active',
              )}
              aria-current={active ? 'page' : undefined}
              aria-label={label}
            >
              <span
                className={cn(
                  'miniapp-bottomnav__icon btn-icon',
                  id === 'ai' && active && 'miniapp-bottomnav__icon--pulse',
                )}
                aria-hidden="true"
              >
                <Icon />
              </span>
              <span className="miniapp-bottomnav__label">{label}</span>
              <span
                className={cn(
                  'miniapp-bottomnav__dot',
                  active && 'miniapp-bottomnav__dot--active',
                )}
                aria-hidden="true"
              />
            </button>
          )

          if (variant === 'coach' || id !== 'profile') return tab

          return (
            <div key={id} className="relative flex min-w-0 flex-1">
              {tab}
              <FeedbackNavBadge screen={activeTab} />
            </div>
          )
        })}
      </div>
    </nav>
  )
}
