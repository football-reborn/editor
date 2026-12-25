// Crest: a club's crest from its two colours, partition and charge, drawn by crest.ts as flat polygons. A club's own colours
// are #rrggbb values of the almanac; the game's palette names also work.
import { composeCrest, CREST, type CrestClub, type CrestDrawing } from './crest.ts'
import type { CrestValues } from '../app/club-edit.ts'

/** A crest is composed once per colours, partition and charge. */
const composed = new Map<string, ReturnType<typeof composeCrest>>()

function drawingFor(club: CrestClub): CrestDrawing {
  const palette = CREST.colours
  if (palette[club.primaryColour] && palette[club.secondaryColour]) return CREST
  return {
    ...CREST,
    colours: {
      ...palette,
      [club.primaryColour]: club.primaryColour,
      [club.secondaryColour]: club.secondaryColour,
      white: palette.white ?? '#ffffff',
      black: palette.black ?? '#000000',
    },
  }
}

const crestOf = (club: CrestClub) => {
  const key = `${club.primaryColour}|${club.secondaryColour}|${club.crestPartition}|${club.crestCharge}|${club.kitShirt ?? ''}|${club.kitSecond ?? ''}`
  let c = composed.get(key)
  if (!c) { c = composeCrest(club, drawingFor(club)); composed.set(key, c) }
  return c
}

/** The game's crest input from the editor's colour, partition and charge values. */
export function crestClubOf(values: CrestValues): CrestClub {
  return {
    primaryColour: values.primary,
    secondaryColour: values.secondary,
    crestPartition: values.partition,
    crestCharge: values.charge,
  }
}

/** Composes the crests of `clubs` ahead of a long list, ten at a time between tasks, so its rows draw from the cache. */
export function warmCrests(clubs: CrestClub[]): void {
  let i = 0
  const step = () => {
    for (const end = Math.min(clubs.length, i + 10); i < end; i++) crestOf(clubs[i])
    if (i < clubs.length) setTimeout(step, 0)
  }
  setTimeout(step, 0)
}

export function Crest({ club, height = 24 }: { club: CrestClub; height?: number }) {
  const crest = crestOf(club)
  return (
    <svg width={(height * crest.viewBox[2]) / crest.viewBox[3]} height={height} viewBox={crest.viewBox.join(' ')} aria-hidden="true">
      {crest.pieces.map((p, i) => <path key={i} d={p.rings.map(ringPath).join(' ')} fill={p.fill} />)}
    </svg>
  )
}

const ringPath = (ring: number[]): string => {
  let d = ''
  for (let i = 0; i < ring.length; i += 2) d += `${i ? 'L' : 'M'}${ring[i]} ${ring[i + 1]}`
  return `${d}Z`
}
