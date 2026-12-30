import { Router, type Response } from 'express'
import { authenticate } from '../auth/middleware/auth.js'
import type { AuthenticatedRequest } from '../../types/globalTypes.js'
import { listGuideProgress, parseGuideProgressInput, saveGuideProgress } from './guide.service.js'

const router = Router()

router.use(authenticate)

router.get('/progress', async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id
  if (!userId) return res.status(401).json({ error: 'unauthorized' })
  try {
    return res.json({ items: await listGuideProgress(userId) })
  } catch (error) {
    console.error('[guide] list failed', error instanceof Error ? error.name : 'unknown')
    return res.status(500).json({ error: 'guide_failed' })
  }
})

router.put('/progress/:excursion', async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id
  if (!userId) return res.status(401).json({ error: 'unauthorized' })
  const input = parseGuideProgressInput(req.params.excursion, req.body)
  if (!input) return res.status(400).json({ error: 'invalid_input' })
  try {
    return res.json(await saveGuideProgress(userId, input))
  } catch (error) {
    console.error('[guide] save failed', error instanceof Error ? error.name : 'unknown')
    return res.status(500).json({ error: 'guide_failed' })
  }
})

export default router
