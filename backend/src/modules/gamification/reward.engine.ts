import { applyReward, awardStreakBonus } from './service.js'

export type DailyRewardSession = 'morning' | 'evening' | 'entry'

export const rewardEngine = {
  // `day` is the journal day (YYYY-MM-DD). One reward per user, day and session,
  // regardless of the channel (Mini App, Telegram) or how many times it is saved.
  async onDailySessionCompleted(userId: string, session: DailyRewardSession, day: string) {
    return applyReward(userId, { xp: 10 }, { awardKey: `daily:${day}:${session}` })
  },
  async onMicroTaskCompleted(userId: string) {
    return applyReward(userId, { bitMind: 5 })
  },
  async onWheelCompleted(userId: string) {
    return applyReward(userId, { xp: 50 })
  },
  async onMentorSessionCompleted(userId: string) {
    return applyReward(userId, { xp: 5 })
  },
  async onSevenDayStreak(userId: string) {
    return awardStreakBonus(userId)
  },
}
