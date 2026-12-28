import { Router, type Response } from 'express'
import { authenticate } from '../auth/middleware/auth.js'
import type { AuthenticatedRequest } from '../../types/globalTypes.js'
import {
  FEEDBACK_SUMMARY_ROLES,
  getFeedbackSummary,
  isFeedbackId,
  parseCoachFeedbackStatus,
  parseSummaryDays,
  setFeedbackStatus,
  submitFeedback,
} from './feedback.service.js'

/** Safe diagnostics: error class, Prisma code and the first stack frame. Never the message (it can echo user input). */
export function describeFeedbackError(error: unknown): { name: string; code?: string; at?: string } {
  if (!(error instanceof Error)) return { name: 'unknown' }
  const code = (error as { code?: unknown }).code
  const frame = error.stack?.split('\n').find((line) => line.trimStart().startsWith('at '))?.trim()
  return { name: error.name, ...(typeof code === 'string' ? { code } : {}), ...(frame ? { at: frame } : {}) }
}

const router = Router()

router.use(authenticate)

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id
  if (!userId) return res.status(401).json({ error: 'unauthorized' })
  try {
    const result = await submitFeedback(userId, req.body)
    if (result.ok) return res.status(201).json({ success: true, id: result.id })
    return res.status(result.error === 'daily_limit' ? 409 : 400).json({ error: result.error })
  } catch (error) {
    console.error('[feedback] submit failed', describeFeedbackError(error))
    return res.status(500).json({ error: 'feedback_failed' })
  }
})

router.get('/summary', async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' })
  if (!FEEDBACK_SUMMARY_ROLES.includes(req.user.role)) return res.status(403).json({ error: 'forbidden' })
  try {
    return res.json(await getFeedbackSummary(parseSummaryDays(req.query.days)))
  } catch (error) {
    console.error('[feedback] summary failed', describeFeedbackError(error))
    return res.status(500).json({ error: 'feedback_summary_failed' })
  }
})

router.patch('/:id/status', async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' })
  if (!FEEDBACK_SUMMARY_ROLES.includes(req.user.role)) return res.status(403).json({ error: 'forbidden' })
  const status = parseCoachFeedbackStatus(req.body?.status)
  if (!isFeedbackId(req.params.id) || !status) return res.status(400).json({ error: 'invalid_input' })
  try {
    const result = await setFeedbackStatus(req.params.id, status)
    if (result === 'not_found') return res.status(404).json({ error: 'not_found' })
    return res.json({ success: true, status })
  } catch (error) {
    console.error('[feedback] status update failed', describeFeedbackError(error))
    return res.status(500).json({ error: 'feedback_status_failed' })
  }
})

export default router
