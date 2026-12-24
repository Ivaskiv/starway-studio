import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ create: vi.fn(), cacheGet: vi.fn(), cacheSet: vi.fn(), cacheDel: vi.fn() }))
vi.mock('@/lib/openai.js', () => ({ openai: { chat: { completions: { create: mocks.create } } } }))
vi.mock('@/lib/cache/index.js', () => ({ cacheGet: mocks.cacheGet, cacheSet: mocks.cacheSet, cacheDel: mocks.cacheDel }))
import { clearUnusableTaskGeneration, generateTasksWithAi } from '@/modules/microTask/ai.js'

it('requests a contextual 1–7 day duration and avoids the old one-day cache', async () => {
  mocks.cacheGet.mockResolvedValue(null)
  mocks.create.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ tasks: [{ title: 'task', durationDays: 7 }] }) } }] })
  const result = await generateTasksWithAi({ userName: 'user', userGoal: '', userState: '', userPain: '', weakSpheres: [], existingTasks: [], slotsAvailable: 1, answers: {}, carryOverTasks: [] })
  expect(result.tasks?.[0].durationDays).toBe(7)
  expect(mocks.cacheGet.mock.calls[0][0]).toMatch(/^morning-output:v3:/)
  expect(mocks.create.mock.calls[0][0].messages[0].content).toContain('durationDays: ціле число від 1 до 7')
  expect(mocks.create.mock.calls[0][0].messages[0].content).not.toContain('durationDays: завжди 1')
})

it('passes confirmed map and morning context into the actual provider request and permits an empty result', async () => {
  mocks.cacheGet.mockReset().mockResolvedValue(null)
  mocks.cacheSet.mockReset()
  mocks.create.mockReset().mockResolvedValue({ choices: [{ message: { content: '{"tasks":[]}' } }] })
  await generateTasksWithAi({ userName: 'user', userGoal: 'goal', userState: 'state', userPain: '', webMapGoals: ['map goal'], monthFocus: 'month focus', monthActions: ['month action'], weakSpheres: [], existingTasks: [], slotsAvailable: 2, answers: { focus: 'day focus' }, carryOverTasks: [] })
  const messages = mocks.create.mock.calls[0][0].messages
  expect(messages[1].content).toContain('map goal')
  expect(messages[1].content).toContain('month focus')
  expect(messages[1].content).toContain('day focus')
  expect(messages[0].content).toContain('не створюй копію')
  expect(mocks.cacheSet).not.toHaveBeenCalled()
})


it('clears the same cached request when all returned tasks are unusable', async () => {
  const input = { userName: 'user', userGoal: '', userState: '', userPain: '', weakSpheres: [], existingTasks: [], slotsAvailable: 1, answers: {}, carryOverTasks: [] }
  mocks.cacheGet.mockReset().mockResolvedValue(null)
  mocks.cacheSet.mockReset()
  mocks.cacheDel.mockReset()
  mocks.create.mockReset().mockResolvedValue({ choices: [{ message: { content: '{"tasks":[{"title":"duplicate"}]}' } }] })
  await generateTasksWithAi(input)
  await clearUnusableTaskGeneration(input)
  expect(mocks.cacheDel).toHaveBeenCalledWith(mocks.cacheSet.mock.calls[0][0])
})
