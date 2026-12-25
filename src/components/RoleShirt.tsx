// RoleShirt: how good a person is in a position, as a flat shirt with no number, named by the band of its 0–255 value:
// 1 Awkward, 2 Competent, 3 Accomplished, 4 Natural. Level 2 is yellow, 3 yellow-green and 4 full green; placed level 1 is red.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'

/** The shirt in a 24 × 24 box: the body, the sleeves and the cut of the collar, one polygon. */
export const SHIRT = '7,2.5 10,1.5 12,3.5 14,1.5 17,2.5 23,7.5 19.5,11.5 17.5,10 17.5,22.5 6.5,22.5 6.5,10 4.5,11.5 1,7.5'

/** The level the shirt shows: the learned whole level when it is above the current one. */
export const shownLevel = (level: number, learned: number | null): number => Math.max(level, learned ?? 0)

/** the band's word, Awkward, Competent, Accomplished or Natural. */
export const roleLabel = (level: number, learned: number | null): string => t(`lineup.fit.${Math.min(4, Math.max(1, shownLevel(level, learned)))}` as Key)

/** The shirt as an SVG polygon at (x, y), `size` units wide, for a drawing that holds several. */
export function ShirtMark({ level, learned = null, x, y, size, placed = false }: {
  level: number
  learned?: number | null
  x: number
  y: number
  size: number
  /** The person stands in this slot: level 1 is drawn, in red. */
  placed?: boolean
}) {
  const shown = Math.max(1, shownLevel(level, learned))
  if (shown < 2 && !placed) return null
  return <polygon className={`role-shirt-${shown}`} points={SHIRT} transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`} />
}

export function RoleShirt({ level, learned = null, size = 18, placed = false }: {
  level: number
  learned?: number | null
  /** The shirt's side in px; `fill` sizes it from CSS. */
  size?: number | 'fill'
  placed?: boolean
}) {
  const px = size === 'fill' ? undefined : size
  return (
    <span className="role-shirt" role="img" aria-label={roleLabel(level, learned)} data-level={level} style={px === undefined ? undefined : { width: px, height: px }}>
      {(placed || shownLevel(level, learned) >= 2) && (
        <svg width={px ?? '100%'} height={px ?? '100%'} viewBox="0 0 24 24" aria-hidden="true">
          <ShirtMark level={level} learned={learned} x={12} y={12} size={24} placed={placed} />
        </svg>
      )}
    </span>
  )
}
