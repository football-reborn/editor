// The format's lists, read once from the schemas through the format library; the editor never retypes them.
import { listOf } from '../core/format.ts'

export const ROLES: readonly string[] = listOf('person', 'player', 'role')
export const MAIN_POSITIONS: readonly string[] = listOf('person', 'player', 'mainPosition')
export const OTHER_POSITIONS: readonly string[] = listOf('person', 'player', 'otherPositions', 0, 'position')
export const OUTFIELD_POSITIONS: readonly string[] = MAIN_POSITIONS.filter((p) => p !== 'GK')
export const FORMATIONS: readonly string[] = listOf('person', 'coach', 'formation')
export const FEET: readonly string[] = listOf('person', 'player', 'foot')
export const ATTRIBUTE_CATEGORIES: readonly string[] = listOf('person', 'player', 'attributes')
/** The five categories the game shows; the sixth, intangibles, is edited with the rest. */
export const RADAR_CATEGORIES: readonly string[] = ATTRIBUTE_CATEGORIES.slice(0, 5)
export const ATTRIBUTES: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  ATTRIBUTE_CATEGORIES.map((category) => [category, listOf('person', 'player', 'attributes', category)]),
)
export const COACH_CHARACTERISTICS: readonly string[] = listOf('person', 'coach', 'characteristics')
export const APPEARANCE = {
  build: listOf('person', 'appearance', 'build'),
  hairStyle: listOf('person', 'appearance', 'hairStyle'),
  hairColour: listOf('person', 'appearance', 'hairColour'),
  beardStyle: listOf('person', 'appearance', 'beardStyle'),
  beardColour: listOf('person', 'appearance', 'beardColour'),
  skinTone: listOf('person', 'appearance', 'skinTone'),
} as const
export type AppearanceField = keyof typeof APPEARANCE
