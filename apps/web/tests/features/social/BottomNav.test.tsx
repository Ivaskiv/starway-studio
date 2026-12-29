// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import BottomNav from '@/components/miniapp/BottomNav'

// The profile tab is wrapped with the feedback badge, so unwrap it to reach the button.
const unwrapTab = (node: any) => (node.type === 'div' ? node.props.children[0] : node)

describe('USER bottom navigation', () => {
  it('shows the profile label and keeps each tab action and active state', () => {
    const onTabChange = vi.fn()
    const nav = BottomNav({ activeTab: 'profile', onTabChange })
    const buttons = nav.props.children.props.children.map(unwrapTab)
    expect(buttons.map((button: any) => button.props['aria-label'])).toEqual(['ФОКУС', 'ABSYSTEM', 'Календар', 'КОУЧ', 'ПРОФІЛЬ'])
    expect(buttons.filter((button: any) => button.props['aria-current'] === 'page')).toHaveLength(1)
    buttons.forEach((button: any) => button.props.onClick())
    expect(onTabChange.mock.calls.map(([id]) => id)).toEqual(['focus', 'tracker', 'home', 'ai', 'profile'])
  })

  it('keeps the existing COACH navigation actions and active state', () => {
    const onTabChange = vi.fn()
    const nav = BottomNav({ activeTab: 'analytics', onTabChange, variant: 'coach' })
    const buttons = nav.props.children.props.children
    expect(buttons.map((button: any) => button.props['aria-label'])).toEqual(['Сповіщення', 'Календар', 'Учасники', 'Аналітика', 'Ще'])
    expect(buttons.filter((button: any) => button.props['aria-current'] === 'page')).toHaveLength(1)
    buttons.forEach((button: any) => button.props.onClick())
    expect(onTabChange.mock.calls.map(([id]) => id)).toEqual(['notifications', 'home', 'participants', 'analytics', 'more'])
  })
})
