/** Weekly invitation after the five follow-ups of the test. Wording uses the coach's own lines about FOCUS. */
export const FOCUS_INVITE = {
  /** TODO(coach): until the coach approves this text, nobody receives it; it is shown only by /test_offers. */
  approvedByCoach: false,
  title: 'Найближча практика ФОКУС',
  when: (date: string, time: string) => `${date} о ${time} за Києвом: живий Zoom-розбір.`,
  result: (title: string) => `Твій результат тесту: ${title}. Можна прийти саме з цим.`,
  point: 'Розберемо одну твою ситуацію і визначимо твій наступний крок.',
} as const
