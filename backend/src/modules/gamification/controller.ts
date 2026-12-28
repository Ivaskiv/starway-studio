import type { Response } from 'express'
import type { AuthenticatedRequest } from '../../types/globalTypes.js'
import { getPathView } from './path.js'
import { getProfile, getStreakSummary, getSummary } from './service.js'
import { trackEvent } from '../events/service.js'
import { resolveUserState } from '../telegram-mentor/handlers/start.js'

export async function getProfileHandler(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ error: 'unauthorized' })
  try {
    const profile = await getProfile(req.user.id)
    const state = await resolveUserState(req.user.id).catch(() => null)
    await trackEvent({
      userId: req.user.id,
      type: 'web_gamification_profile_viewed',
      source: 'web',
      state,
      payload: {
        level: profile.level ?? null,
      },
    })
    return res.json({ success: true, profile })
  } catch (err) {
    console.error('❌ getGamificationProfile', err)
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function getStreakSummaryHandler(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ error: 'unauthorized' })
  try {
    const summary = await getStreakSummary(req.user.id)
    const state = await resolveUserState(req.user.id).catch(() => null)
    await trackEvent({
      userId: req.user.id,
      type: 'web_gamification_streak_viewed',
      source: 'web',
      state,
      payload: {
        current: summary.currentStreak,
        best: summary.longestStreak,
      },
    })
    return res.json({ success: true, summary })
  } catch (err) {
    console.error('❌ getGamificationStreak', err)
    return res.status(500).json({ error: 'server_error' })
  }
}

export async function getSummaryHandler(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ error: 'unauthorized' })
  try {
    const summary = await getSummary(req.user.id)
    const state = await resolveUserState(req.user.id).catch(() => null)
    await trackEvent({
      userId: req.user.id,
      type: 'web_gamification_summary_viewed',
      source: 'web',
      state,
      payload: {
        level: summary.xp.level,
        current: summary.streak.current,
      },
    })
    return res.json({ success: true, summary })
  } catch (err) {
    console.error('❌ getGamificationSummary', err)
    return res.status(500).json({ error: 'server_error' })
  }
}

// Rewards are granted only by server-side flows (session finalize, wheel, streaks).
// A client-triggered event used to grant XP on every call, so the endpoint is closed.
export function postEventHandler(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ error: 'unauthorized' })
  return res.status(410).json({ error: 'gamification_events_server_side_only' })
}

export async function getPathHandler(req: AuthenticatedRequest, res: Response) {
  if (!req.user?.id) return res.status(401).json({ error: 'unauthorized' })
  try {
    return res.json({ success: true, path: await getPathView(req.user.id) })
  } catch (err) {
    console.error('❌ getGamificationPath', err)
    return res.status(500).json({ error: 'server_error' })
  }
}
