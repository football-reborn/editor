// Pitch: the positions on a real pitch of 68 × 105, attack at the top, in solid polygons. A tap on a slot sets the main position
// or cycles the level of another position; the main position is drawn as Natural and does not move.
import { memo, type CSSProperties } from 'react'

import { OTHER_POSITIONS, MAIN_POSITIONS } from '../app/schema-values.ts'
import type { Key } from '../i18n/en.ts'
import { positionCode, t } from '../i18n/t.ts'
import { RoleShirt, SHIRT, roleLabel } from './RoleShirt.tsx'

import { PITCH_L, PITCH_W, slotPlaces } from '../app/pitch.ts'

export { slotPlaces }

const frame = (x0: number, y0: number, x1: number, y1: number, w: number): string =>
  `M${x0},${y0}H${x1}V${y1}H${x0}Z M${x0 + w},${y0 + w}V${y1 - w}H${x1 - w}V${y0 + w}Z`
const ring = (cx: number, cy: number, r: number, w: number): string => {
  const pts = (rad: number, dir: 1 | -1) => Array.from({ length: 24 }, (_, i) => {
    const a = (dir * i * Math.PI) / 12
    return `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`
  })
  return `M${pts(r, 1).join('L')}Z M${pts(r - w, -1).join('L')}Z`
}
const spot = (cx: number, cy: number, r: number): string => `M${cx - r},${cy}L${cx},${cy - r}L${cx + r},${cy}L${cx},${cy + r}Z`
const LW = 0.5
const MID = PITCH_W / 2
const MARKS = [
  frame(0, 0, PITCH_W, PITCH_L, LW),
  `M0,${PITCH_L / 2 - LW / 2}H${PITCH_W}V${PITCH_L / 2 + LW / 2}H0Z`,
  ring(MID, PITCH_L / 2, 9.15, LW), spot(MID, PITCH_L / 2, 0.7),
  frame(MID - 20.16, 0, MID + 20.16, 16.5, LW), frame(MID - 9.16, 0, MID + 9.16, 5.5, LW), spot(MID, 11, 0.5),
  frame(MID - 20.16, PITCH_L - 16.5, MID + 20.16, PITCH_L, LW), frame(MID - 9.16, PITCH_L - 5.5, MID + 9.16, PITCH_L, LW), spot(MID, PITCH_L - 11, 0.5),
].join(' ')

function Ground({ across }: { across: boolean }) {
  return (
    <svg
      className={`pitch-ground ${across ? 'pitch-ground-across' : 'pitch-ground-up'}`} viewBox={across ? `0 0 ${PITCH_L} ${PITCH_W}` : `0 0 ${PITCH_W} ${PITCH_L}`}
      preserveAspectRatio="none" aria-hidden="true"
    >
      <g transform={across ? `matrix(0 1 -1 0 ${PITCH_L} 0)` : undefined}>
        <polygon points={`0,0 ${PITCH_W},0 ${PITCH_W},${PITCH_L} 0,${PITCH_L}`} className="pitch-grass" />
        {Array.from({ length: 5 }, (_, i) => <polygon key={i} points={`0,${i * 21} ${PITCH_W},${i * 21} ${PITCH_W},${i * 21 + 10.5} 0,${i * 21 + 10.5}`} className="pitch-band" />)}
        <path d={MARKS} className="pitch-mark" fillRule="evenodd" />
      </g>
    </svg>
  )
}

export type PitchMode = 'main' | 'other'
export interface PitchOther { position: string; level: number }

const SlotButton = memo(function SlotButton({ slot, at, level, main, mode, onPick, pointer }: {
  slot: string
  at: [number, number]
  level: number
  main: boolean
  mode: PitchMode
  onPick?: (slot: string) => void
  pointer?: string
}) {
  const place = { '--x': at[0], '--y': at[1] } as CSSProperties
  const locked = mode === 'other' && main
  const shown = locked ? 4 : mode === 'main' ? (main ? 4 : 0) : level
  const label = mode === 'main'
    ? positionCode(slot)
    : locked
      ? t('pitch.slot-level', { position: positionCode(slot), level: roleLabel(4, null) })
      : t('pitch.slot-level', { position: positionCode(slot), level: level > 0 ? roleLabel(level, null) : t('pitch.none') })
  const inner = (
    <>
      <span className="pitch-kit" aria-hidden="true">
        {shown > 0
          ? <RoleShirt level={shown} size="fill" placed={mode === 'other' || main} />
          : <svg viewBox="0 0 24 24" className="pitch-kit-shirt"><polygon points={SHIRT} className="pitch-kit-neutral" /></svg>}
      </span>
      <span className="pitch-name t-label">{positionCode(slot)}</span>
    </>
  )
  if (locked || !onPick) {
    return (
      <div
        role="group" className="pitch-slot pitch-slot-shape" style={place} data-testid={`slot-${slot}`} data-slot={slot}
        data-level={shown} aria-label={label}
      >
        {inner}
      </div>
    )
  }
  return (
    <button
      type="button" className="pitch-slot pitch-slot-shape" style={place} data-testid={`slot-${slot}`} data-slot={slot} data-level={shown}
      data-pointer={pointer} aria-label={label} aria-pressed={mode === 'main' ? main : level > 0} onClick={() => onPick(slot)}
    >{inner}</button>
  )
})

export function Pitch({ mode = 'main', main = null, others = [], positions, onMain, onOther, label, pointer }: {
  mode?: PitchMode
  main?: string | null
  others?: readonly PitchOther[]
  positions?: readonly string[]
  onMain?: (position: string) => void
  onOther?: (position: string, level: number) => void
  label: string
  pointer?: string
}) {
  const shownPositions = positions ?? (mode === 'main' ? MAIN_POSITIONS : OTHER_POSITIONS)
  const at = slotPlaces(shownPositions)
  const levels = new Map(others.map((o) => [o.position, o.level]))
  const pick = (slot: string) => {
    if (mode === 'main') {
      onMain?.(slot)
      return
    }
    const current = levels.get(slot) ?? 0
    onOther?.(slot, current >= 4 ? 0 : current + 1)
  }
  return (
    <div className="flex flex-col gap-3" data-testid="pitch-wrap">
      <p className="t-label m-0 text-muted">{label}</p>
      <div className="pitch" role="group" aria-label={label} data-testid="pitch" data-mode={mode}>
        <Ground across={false} />
        {shownPositions.map((slot, i) => (
          <SlotButton
            key={slot} slot={slot} at={at[i]!} level={levels.get(slot) ?? 0} main={main === slot} mode={mode}
            onPick={mode === 'main' ? (onMain ? pick : undefined) : (onOther ? pick : undefined)} pointer={pointer}
          />
        ))}
      </div>
    </div>
  )
}

/** The labels of the level band, exported for screens that show a key under the pitch. */
export const levelLabel = (level: number): string => roleLabel(level, null) as string

/** A short key for the pitch's levels. */
export const PITCH_LEVELS: readonly number[] = [1, 2, 3, 4]

/** The key of a position's level, for a screen that names it. */
export const positionLevelKey = (position: string): Key => `position.${position}` as Key
