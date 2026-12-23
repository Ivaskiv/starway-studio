// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const runtime = vi.hoisted(() => ({ miniApp: true }))
vi.mock('@/features/daily-cycle/components/DashboardChrome', () => ({ Greeting: () => <div>GREETING</div>, ExpertStatsSection: () => null }))
vi.mock('@/features/social/utils/telegramWebApp', () => ({ isTelegramMiniApp: () => runtime.miniApp }))
vi.mock('@/features/daily-cycle/components/aiMentorDashboard/AiMentorDashboardLevelUpCallout', () => ({ default: () => null }))
vi.mock('@/features/daily-cycle/components/aiMentorDashboard/AiMentorDashboardTodayGuardModal', () => ({ default: () => null }))
vi.mock('@/features/daily-cycle/components/aiMentorDashboard/AiMentorDashboardUserSection', () => ({ default: () => <div>TASK_CONTENT</div> }))
import Screen from '@/features/daily-cycle/components/aiMentorDashboard/AiMentorDashboardScreenContent'

const state = (path: string, activeTab = 'microtasks') => ({ activeTab, isExpert: false, location: { pathname: path }, visibleMicroTaskProgress: { completedCount: 1 }, visibleMicroTasks: [{}, {}], activeMicrotaskDateKey: '2026-12-16' }) as any

describe('microtask shell', () => {
  it('integrates the existing greeting above the day progress on Mini App tasks', () => {
    runtime.miniApp = true
    const html = renderToStaticMarkup(createElement(Screen, { state: state('/app/dashboard/tasks') }))
    expect(html).toContain('Мій день')
    expect(html).toContain('1/2 виконано')
    expect(html).toContain('16.12.2026')
    expect(html.indexOf('Мій день')).toBeLessThan(html.indexOf('1/2 виконано'))
    expect(html.indexOf('1/2 виконано')).toBeLessThan(html.indexOf('16.12.2026'))
    expect(html).toContain('GREETING')
    expect(html.match(/GREETING/g)).toHaveLength(1)
    expect(html.indexOf('GREETING')).toBeLessThan(html.indexOf('data-testid="day-progress"'))
    expect(html.indexOf('data-testid="day-progress"')).toBeLessThan(html.indexOf('TASK_CONTENT'))
    expect(html).toContain('TASK_CONTENT')
  })
  it('keeps the existing greeting in web and other Mini App tabs', () => {
    runtime.miniApp = false
    expect(renderToStaticMarkup(createElement(Screen, { state: state('/app/dashboard/tasks') }))).toContain('GREETING')
    runtime.miniApp = true
    expect(renderToStaticMarkup(createElement(Screen, { state: state('/miniapp/mentor', 'cycle') }))).toContain('GREETING')
  })
})
