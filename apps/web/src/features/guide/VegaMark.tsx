import { useId } from 'react'

interface VegaMarkProps {
  size?: number
  className?: string
}

const BG_STARS: ReadonlyArray<readonly [number, number, number]> = [
  [10, 12, 0.7], [52, 9, 0.5], [15, 48, 0.6], [50, 50, 0.7], [8, 30, 0.5], [56, 28, 0.5], [22, 7, 0.4], [44, 57, 0.5],
]
const BURST_ANGLES = Array.from({ length: 12 }, (_, index) => index * 30)
const MINI_LIMIT_PX = 32

/** Guide mark: the star Vega as photographed, with a blue halo and thin diffraction spikes. Small sizes use the simplified mark. */
export default function VegaMark({ size = 40, className }: VegaMarkProps) {
  const uid = useId().replace(/:/g, '')
  const id = (name: string) => `vega-${name}-${uid}`
  const url = (name: string) => `url(#${id(name)})`
  const mini = size < MINI_LIMIT_PX

  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id('bg')} cx="50%" cy="50%" r="70%"><stop offset="0" stopColor="#0b1a33" /><stop offset="1" stopColor="#040a14" /></radialGradient>
        <radialGradient id={id('halo')} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#6aa6ff" stopOpacity="0.85" /><stop offset="0.7" stopColor="#2358c8" stopOpacity="0.5" /><stop offset="1" stopColor="#1f4fc0" stopOpacity="0.28" /></radialGradient>
        <radialGradient id={id('glow')} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ffffff" stopOpacity="1" /><stop offset="0.45" stopColor="#bcd9ff" stopOpacity="0.55" /><stop offset="1" stopColor="#9cc8ff" stopOpacity="0" /></radialGradient>
        <linearGradient id={id('v')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dff0ff" stopOpacity="0" /><stop offset="0.5" stopColor="#ffffff" stopOpacity="1" /><stop offset="1" stopColor="#dff0ff" stopOpacity="0" /></linearGradient>
        <linearGradient id={id('h')} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#dff0ff" stopOpacity="0" /><stop offset="0.5" stopColor="#ffffff" stopOpacity="0.95" /><stop offset="1" stopColor="#dff0ff" stopOpacity="0" /></linearGradient>
      </defs>
      {mini ? null : (
        <>
          <circle cx="32" cy="32" r="31" fill={url('bg')} />
          {BG_STARS.map(([x, y, opacity]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="0.7" fill="#cfe0ff" opacity={opacity} />
          ))}
        </>
      )}
      <circle cx="32" cy="32" r={mini ? 15 : 16.5} fill={url('halo')} />
      <circle cx="32" cy="32" r="10" fill={url('glow')} />
      {mini ? null : BURST_ANGLES.map((angle, index) => (
        <line key={angle} x1="32" y1="32" x2="32" y2={index % 2 === 0 ? 19 : 22} stroke="#dff0ff" strokeWidth="0.4" opacity="0.65" transform={`rotate(${angle} 32 32)`} />
      ))}
      <path d={mini ? 'M32 5 33.3 32 32 59 30.7 32Z' : 'M32 2 32.6 32 32 62 31.4 32Z'} fill={url('v')} />
      <path d={mini ? 'M7 32 32 30.8 57 32 32 33.2Z' : 'M9 32 32 31.5 55 32 32 32.5Z'} fill={url('h')} />
      <circle cx="32" cy="32" r="3.6" fill="#ffffff" opacity="0.5" />
      <circle cx="32" cy="32" r="2.1" fill="#ffffff" />
    </svg>
  )
}
