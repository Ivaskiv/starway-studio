import { describe, expect, it, vi } from 'vitest'
import BottomNav from '@/components/miniapp/BottomNav'

describe('USER bottom navigation', () => {
  it('shows the profile label and keeps each tab action and active state', () => {
    const onTabChange = vi.fn()
    const nav = BottomNav({ activeTab: 'profile', onTabChange })
    const buttons = nav.props.children.props.children
    expect(buttons.map((button: any) => button.props['aria-label'])).toEqual(['Календар', 'Мої цілі', 'AI-КОУЧ', 'Матеріали', 'ПРОФІЛЬ'])
    expect(buttons.filter((button: any) => button.props['aria-current'] === 'page')).toHaveLength(1)
    buttons.forEach((button: any) => button.props.onClick())
    expect(onTabChange.mock.calls.map(([id]) => id)).toEqual(['home', 'tracker', 'ai', 'library', 'profile'])
  })

  it('keeps the existing COACH navigation actions and active state', () => {
    const onTabChange = vi.fn()
    const nav = BottomNav({ activeTab: 'analytics', onTabChange, variant: 'coach' })
    const buttons = nav.props.children.props.children
    expect(buttons.map((button: any) => button.props['aria-label'])).toEqual(['Календар', 'Учасники', 'Battle', 'Аналітика', 'Ще'])
    expect(buttons.filter((button: any) => button.props['aria-current'] === 'page')).toHaveLength(1)
    buttons.forEach((button: any) => button.props.onClick())
    expect(onTabChange.mock.calls.map(([id]) => id)).toEqual(['home', 'participants', 'battle', 'analytics', 'more'])
  })
})
