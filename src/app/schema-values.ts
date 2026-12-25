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
export const COACH_SLIDERS: readonly string[] = COACH_CHARACTERISTICS.slice(0, 6)
export const COACH_TRAITS: readonly string[] = COACH_CHARACTERISTICS.slice(6)
export const SOURCE_TYPES: readonly string[] = listOf('person', 'sources', 0, 'type')

/** The keys the schemas list for the objects the editor reads and writes, used to show unknown fields read only. */
export const PERSON_KEYS: readonly string[] = listOf('person')
export const NAME_KEYS: readonly string[] = listOf('person', 'name')
export const APPEARANCE_KEYS: readonly string[] = listOf('person', 'appearance')
export const PLAYER_KEYS: readonly string[] = listOf('person', 'player')
export const OTHER_POSITION_KEYS: readonly string[] = listOf('person', 'player', 'otherPositions', 0)
export const CAREER_ROW_KEYS: readonly string[] = listOf('person', 'player', 'career', 0)
export const NATIONAL_ROW_KEYS: readonly string[] = listOf('person', 'player', 'nationalTeam', 0)
export const HONOUR_KEYS: readonly string[] = listOf('person', 'player', 'honours', 0)
export const AWARD_KEYS: readonly string[] = listOf('person', 'player', 'awards', 0)
export const COACH_KEYS: readonly string[] = listOf('person', 'coach')
export const CHARACTERISTIC_KEYS: readonly string[] = listOf('person', 'coach', 'characteristics')
export const SPELL_KEYS: readonly string[] = listOf('person', 'coach', 'spells', 0)
export const SOURCE_KEYS: readonly string[] = listOf('person', 'sources', 0)
export const TROPHY_KEYS: readonly string[] = listOf('club', 'trophies', 0)

/** The club's fields, lists and values, read from the club schema. */
export const CLUB_KEYS: readonly string[] = listOf('club')
export const CLUB_COLOUR_KEYS: readonly string[] = listOf('club', 'colours')
export const CLUB_CREST_KEYS: readonly string[] = listOf('club', 'crest')
export const CLUB_CREST_PARTITIONS: readonly string[] = listOf('club', 'crest', 'partition')
export const CLUB_CREST_CHARGES: readonly string[] = listOf('club', 'crest', 'charge')
export const FORMER_NAME_KEYS: readonly string[] = listOf('club', 'formerNames', 0)
export const KIT_ERA_KEYS: readonly string[] = listOf('club', 'kits', 0)
export const KIT_KEYS: readonly string[] = listOf('club', 'kits', 0, 'home')
export const KIT_PATTERNS: readonly string[] = listOf('club', 'kits', 0, 'home', 'pattern')

/** The nation's fields and the manifest's fields, read from their schemas. */
export const NATION_KEYS: readonly string[] = listOf('nation')
export const MANIFEST_KEYS: readonly string[] = listOf('manifest')
export const AREA_KEYS: readonly string[] = listOf('manifest', 'areas', 0)
export const APPEARANCE = {
  build: listOf('person', 'appearance', 'build'),
  hairStyle: listOf('person', 'appearance', 'hairStyle'),
  hairColour: listOf('person', 'appearance', 'hairColour'),
  beardStyle: listOf('person', 'appearance', 'beardStyle'),
  beardColour: listOf('person', 'appearance', 'beardColour'),
  skinTone: listOf('person', 'appearance', 'skinTone'),
} as const
export type AppearanceField = keyof typeof APPEARANCE
