// The pitch's geometry: each position keeps its own lane across and line along the 68 × 105 pitch, whatever other positions are absent.
export const PITCH_W = 68
export const PITCH_L = 105

const LINES = ['FW', 'AM', 'MF', 'DM', 'DF', 'LIB', 'GK'] as const
type Line = (typeof LINES)[number]

const lineOf = (slot: string): Line => (slot === 'GK' || slot === 'LIB' ? slot : (slot.slice(1) as Line))
const DEPTH: Record<Line, number> = { FW: 17, AM: 31, MF: 45, DM: 59, DF: 72.5, LIB: 85.5, GK: 98.5 }
const WING = 9
const LANE: Record<string, number> = { L: 0, C: 1, R: 2 }
const laneOf = (slot: string): number => (slot === 'GK' || slot === 'LIB' ? 1 : LANE[slot[0] ?? ''] ?? 1)

/** Each slot's place [across, along] in units, in the formation's slot order; a slot keeps its own lane when others are absent. */
export function slotPlaces(slots: readonly string[]): [number, number][] {
  const out: [number, number][] = new Array(slots.length)
  slots.forEach((slot, i) => {
    const lane = laneOf(slot)
    const x = lane === 0 ? WING : lane === 2 ? PITCH_W - WING : PITCH_W / 2
    out[i] = [x, DEPTH[lineOf(slot)]]
  })
  return out
}
