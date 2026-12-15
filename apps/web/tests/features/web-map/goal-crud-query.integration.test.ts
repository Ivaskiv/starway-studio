import { configureStore } from '@reduxjs/toolkit'
import { createApi } from '@reduxjs/toolkit/query/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ map: {} as any }))
vi.mock('@/services/api', () => ({
  api: createApi({
    reducerPath: 'testApi', tagTypes: ['WebMap', 'WebMapDailyQuestion'],
    baseQuery: async (request: any) => {
      if (request === '/web-map') return { data: { map: structuredClone(state.map) } }
      if (request.method === 'PUT' && request.url === '/web-map/main-goal') {
        state.map.mainGoalId = request.body.goalId
        return { data: { map: structuredClone(state.map) } }
      }
      if (request.method === 'PATCH') {
        Object.assign(state.map.goals.find((goal: any) => request.url.endsWith(goal.id)), request.body)
        return { data: { goal: {} } }
      }
      if (request.method === 'DELETE') {
        const id = request.url.split('/').pop()
        state.map.goals = state.map.goals.filter((goal: any) => goal.id !== id)
        if (state.map.mainGoalId === id) state.map.mainGoalId = null
        return { data: { success: true } }
      }
      return { error: { status: 400, data: null } }
    },
    endpoints: () => ({}),
  }),
}))

describe('WEB map RTK Query synchronization', () => {
  beforeEach(() => { state.map = { id: 'map', mainGoalId: 'g1', goals: [{ id: 'g1', title: 'Initial goal', progress: 35, actions: [] }, { id: 'g2', title: 'Second goal', progress: 70, actions: [] }] } })
  it('refetches shared map after edit and deletion and reads persisted state in a new store', async () => {
    const { webMapApi } = await import('@/features/web-map/services/web-map.api')
    const makeStore = () => configureStore({ reducer: { [webMapApi.reducerPath]: webMapApi.reducer }, middleware: getDefault => getDefault().concat(webMapApi.middleware) })
    const store = makeStore()
    const subscription = store.dispatch(webMapApi.endpoints.getWebMap.initiate())
    await subscription.unwrap()
    await store.dispatch(webMapApi.endpoints.editWebMapGoal.initiate({ id: 'g1', title: 'Updated goal', description: 'Updated description', actions: ['one'] })).unwrap()
    await vi.waitFor(() => expect(webMapApi.endpoints.getWebMap.select()(store.getState()).data?.goals[0].title).toBe('Updated goal'))
    expect(webMapApi.endpoints.getWebMap.select()(store.getState()).data?.goals[0].progress).toBe(35)
    await store.dispatch(webMapApi.endpoints.deleteWebMapGoal.initiate('g1')).unwrap()
    await vi.waitFor(() => expect(webMapApi.endpoints.getWebMap.select()(store.getState()).data?.mainGoalId).toBeNull())
    await store.dispatch(webMapApi.endpoints.setPrimaryGoal.initiate({ goalId: 'g2' })).unwrap()
    await vi.waitFor(() => expect(webMapApi.endpoints.getWebMap.select()(store.getState()).data?.mainGoalId).toBe('g2'))
    const reloaded = makeStore()
    const freshQuery = reloaded.dispatch(webMapApi.endpoints.getWebMap.initiate())
    const map = await freshQuery.unwrap()
    expect(map?.goals.map(goal => goal.id)).toEqual(['g2'])
    expect(map?.goals[0].progress).toBe(70)
    subscription.unsubscribe(); freshQuery.unsubscribe()
    store.dispatch(webMapApi.util.resetApiState()); reloaded.dispatch(webMapApi.util.resetApiState())
  })
})
