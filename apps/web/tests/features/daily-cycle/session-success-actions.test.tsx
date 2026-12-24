import { Provider } from 'react-redux'
import { configureStore } from '@reduxjs/toolkit'
import { api } from '@/services/api'
// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
vi.mock('@/features/microTask/components/MicroTaskCard', () => ({ MicroTaskCard: ({ task }: any) => <div>{task.title} {task.description}</div> }))

import { SessionSuccess } from '@/features/daily-cycle/components/session/SessionSuccess'

it('exposes the agreed morning actions and calls each supplied handler', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const toTasks = vi.fn(), toEvening = vi.fn(), toJournal = vi.fn()
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<Provider store={testStore}><SessionSuccess session="morning" embedded onFinishDay={vi.fn()} onGoToTasks={toTasks} onGoToEvening={toEvening} onReturnToJournal={toJournal} tasks={[{ id: 'task-1', userId: 'user-1', source: 'aiMentor', title: 'Перший крок' }]} /></Provider>))
    expect(container.textContent).toContain('Перший крок')
    for (const [label, handler] of [['НАЗАД', toJournal], ['ПЕРЕЙТИ ДО ЗАВДАНЬ', toTasks], ['ПЕРЕЙТИ ДО ВЕЧІРНЬОЇ СЕСІЇ', toEvening]] as const) {
      const button = [...container.querySelectorAll('button')].find(element => element.textContent === label)
      expect(button).toBeDefined()
      await act(async () => button!.click())
      expect(handler).toHaveBeenCalledOnce()
    }
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})

const testStore = configureStore({
  reducer: { [api.reducerPath]: api.reducer },
  middleware: getDefaultMiddleware =>
    getDefaultMiddleware().concat(api.middleware),
})
