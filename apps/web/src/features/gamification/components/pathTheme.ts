/** Palette of the «Мій шлях» screen (approved preview). Scoped overrides: the rest of the app keeps its own tokens. */
export const PATH_THEME =
  '[--semantic-success:#3ddc97] [--semantic-warning:#e9c46a] [--accent-soft-rgb:79,140,255] [--text-primary:#f1f5ff] [--text-secondary:#9fb0d0] [--text-muted:#5d6e92] [--border:#1a2842] [--surface:#0a1224]'

/** Soft blue and green glow behind the screen, as in the preview. */
export const PATH_GLOW =
  'bg-[radial-gradient(420px_320px_at_85%_4%,rgba(79,140,255,0.16),transparent_70%),radial-gradient(380px_300px_at_0%_40%,rgba(61,220,151,0.09),transparent_70%)]'

/** Glass card of the preview. */
export const PATH_CARD =
  'rounded-[20px] border border-[rgba(255,255,255,0.11)] bg-[linear-gradient(145deg,rgba(255,255,255,0.075),rgba(255,255,255,0.015))] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_10px_28px_rgba(0,0,0,0.28)]'

/** Block title: small, spaced capitals, as the stage headers of the road. */
export const PATH_EYEBROW = 'text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--text-secondary)]'
