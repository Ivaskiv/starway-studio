import type { Request, Response } from 'express'
import type { AuthenticatedRequest } from '../../types/globalTypes.js'
import { microTaskEngine } from './engine.js'
import {
  completeMicroTask,
  createMicroTask,
  getMicroTaskStats,
  getResponsesByUser,
  getUserMicroTasks,
  completeResponse,
  createResponse,
} from './service.js'

export async function createFromAI(req: Request, res: Response) {
  try {
    const { userId, title, description, linkedQuestionId, durationDays } = req.body
    const taskPayload = microTaskEngine.createFromAI({
      userId,
      title,
      description,
      source: 'wheel',
      linkedQuestionId,
      durationDays,
    })

    const task = await createMicroTask({
      userId: taskPayload.userId,
      title: taskPayload.title,
      description: taskPayload.description,
      linkedQuestionId: taskPayload.linkedQuestionId,
      source: taskPayload.source as 'wheel',
      dueDate: taskPayload.expiresAt,
    })

    return res.json(task)
  } catch (err) {
    console.error('[microTask] createFromAI error', err)
    return res.status(500).json({ error: 'Failed to create microtask' })
  }
}

export async function getActive(req: Request, res: Response) {
  try {
    const { userId } = req.params
    const tasks = await getUserMicroTasks(userId)
    return res.json({ tasks })
  } catch (err) {
    console.error('[microTask] getActive error', err)
    return res.status(500).json({ error: 'Failed to get tasks' })
  }
}

export async function completeTask(req: Request, res: Response) {
  try {
    const { taskId } = req.params
    await completeMicroTask(taskId, req.body.userId ?? req.params.userId)
    return res.json({ success: true })
  } catch (err) {
    console.error('[microTask] completeTask error', err)
    return res.status(500).json({ error: 'Failed to complete task' })
  }
}

export async function getStats(req: Request, res: Response) {
  try {
    const { userId } = req.params
    const stats = await getMicroTaskStats(userId)
    return res.json(stats)
  } catch (err) {
    console.error('[microTask] stats error', err)
    return res.status(500).json({ error: 'Failed to get stats' })
  }
}

export async function createResponseHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) return res.status(401).json({ error: 'unauthorized' })
    const { microTaskId, reflection, completed, allowAnalysis } = req.body ?? {}
    if (typeof microTaskId !== 'string' || !microTaskId.trim() || typeof reflection !== 'string'
      || (completed !== undefined && typeof completed !== 'boolean')
      || (allowAnalysis !== undefined && typeof allowAnalysis !== 'boolean')) {
      return res.status(400).json({ error: 'invalid_response' })
    }
    const created = await createResponse({ microTaskId, userId, reflection, completed, allowAnalysis })
    if (!created) return res.status(404).json({ error: 'task_not_found' })
    return res.json(created)
  } catch (err) {
    console.error('[microTask] createResponse error', err)
    return res.status(500).json({ error: 'Failed to create response' })
  }
}

export async function getResponses(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) return res.status(401).json({ error: 'unauthorized' })
    if (req.params.userId && req.params.userId !== userId) return res.status(404).json({ error: 'not_found' })
    const responses = await getResponsesByUser(userId)
    return res.json(responses)
  } catch (err) {
    console.error('[microTask] getResponses error', err)
    return res.status(500).json({ error: 'Failed to get responses' })
  }
}

export async function completeResponseHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.id
    if (!userId) return res.status(401).json({ error: 'unauthorized' })
    const { responseId } = req.params
    const { reflection, allowAnalysis } = req.body ?? {}
    if ((reflection !== undefined && typeof reflection !== 'string') || (allowAnalysis !== undefined && typeof allowAnalysis !== 'boolean')) return res.status(400).json({ error: 'invalid_response' })
    const response = await completeResponse(responseId, userId, reflection, allowAnalysis)
    if (!response) return res.status(404).json({ error: 'not_found' })
    return res.json(response)
  } catch (err) {
    console.error('[microTask] completeResponse error', err)
    return res.status(500).json({ error: 'Failed to complete response' })
  }
}
