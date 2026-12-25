// A club's kit drawn front on: the game's pre-match shirt without the sponsor's print, with shorts and socks beside it in the
// same flat polygons. The whole outline is the sleeves' colour, the torso over it the shirt's, the pattern clipped to the
// torso, a V collar and two cuffs the trim's.
import { useId } from 'react'

import type { KitDrawing } from '../app/club-edit.ts'

/** The shirt in its 120 × 104 viewBox: the sleeves and body outline, the torso, the V collar and the two cuffs. */
const SLEEVES = '28,14 92,14 116,32 106,48 92,40 92,100 28,100 28,40 14,48 4,32'
const TORSO = '28,14 92,14 92,100 28,100'
const COLLAR = '50,14 70,14 60,27'
const CUFF_LEFT = '4,32 14,48 19,45 9,29'
const CUFF_RIGHT = '116,32 106,48 101,45 111,29'
const SHORTS = '138,28 178,28 186,88 168,88 158,54 148,88 130,88'
const WAISTBAND = '138,28 178,28 180,38 136,38'
const SOCK_LEFT = '192,34 206,34 206,84 206,96 196,96 192,88'
const SOCK_RIGHT = '212,34 226,34 226,84 226,96 216,96 212,88'
const SOCK_LEFT_TOP = '192,34 206,34 206,44 192,44'
const SOCK_RIGHT_TOP = '212,34 226,34 226,44 212,44'
const OUTLINE = { fill: 'none', stroke: 'var(--color-text)', strokeOpacity: 0.75, strokeWidth: 1, vectorEffect: 'non-scaling-stroke' } as const

/** The pattern's shapes inside the torso's box (28…92 × 14…100). */
function patternShapes(kit: KitDrawing) {
  if (kit.pattern === 'plain') return null
  const n = 3
  const x0 = 28, x1 = 92, y0 = 14, y1 = 100
  const w = (x1 - x0) / (2 * n)
  const h = (y1 - y0) / 5
  if (kit.pattern === 'stripes') return Array.from({ length: n }, (_, i) => (
    <rect key={i} x={x0 + w * (2 * i + 1)} y={y0} width={w} height={y1 - y0} />
  ))
  if (kit.pattern === 'hoops') return [1, 3].map((k) => (
    <rect key={k} x={x0} y={y0 + h * k} width={x1 - x0} height={h} />
  ))
  if (kit.pattern === 'halves') return <rect x={x0} y={y0} width={(x1 - x0) / 2} height={y1 - y0} />
  return null
}

export function ClubShirt({ kit, label, home }: { kit: KitDrawing; label: string; home?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const torsoClipId = `club-shirt-torso-${uid}`
  const shapes = patternShapes(kit)
  return (
    <div
      className="pm-shirt" data-testid="prematch-shirt" data-shirt={kit.shirt} data-pattern={kit.pattern}
      {...(home === undefined ? {} : { 'data-home': home ? 'true' : 'false' })}
    >
      <svg viewBox="0 0 226 104" role="img" aria-label={label}>
        <defs>
          <clipPath id={torsoClipId}><polygon points={TORSO} /></clipPath>
        </defs>
        <polygon points={SLEEVES} fill={kit.shirt} />
        <polygon points={TORSO} fill={kit.shirt} />
        {shapes && <g clipPath={`url(#${torsoClipId})`} fill={kit.patternColour}>{shapes}</g>}
        <polygon points={COLLAR} fill={kit.trim} />
        <polygon points={CUFF_LEFT} fill={kit.trim} />
        <polygon points={CUFF_RIGHT} fill={kit.trim} />
        <polygon points={SLEEVES} {...OUTLINE} />
        <polygon points={SHORTS} fill={kit.shorts} />
        <polygon points={WAISTBAND} fill={kit.trim} />
        <polygon points={SHORTS} {...OUTLINE} />
        <polygon points={SOCK_LEFT} fill={kit.socks} />
        <polygon points={SOCK_RIGHT} fill={kit.socks} />
        <polygon points={SOCK_LEFT_TOP} fill={kit.trim} />
        <polygon points={SOCK_RIGHT_TOP} fill={kit.trim} />
        <polygon points={SOCK_LEFT} {...OUTLINE} />
        <polygon points={SOCK_RIGHT} {...OUTLINE} />
      </svg>
    </div>
  )
}
