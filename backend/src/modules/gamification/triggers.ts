import { notificationService } from '../../services/notifications/NotificationService.js'
import { NotificationEvent } from '../../services/notifications/NotificationEvent.js'

// Only a new level is announced. "Almost a level" and streak risk/broken messages are retired:
// the progress is shown inside the app, and a skipped day is never reproached.
export async function onXpGained(params: { userId: string; previousLevel: number; nextLevel: number; previousXp: number; nextXp: number }) {
  if (params.nextLevel > params.previousLevel) {
    await notificationService.emit(NotificationEvent.LEVEL_UP, params.userId, {
      level: params.nextLevel,
    })
  }
}
