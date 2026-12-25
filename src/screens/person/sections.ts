// The person record's section table: a new section is one entry here, and its tab appears in the same order.
import type { Doc } from '../../core/types.ts'
import { isDoc } from '../../core/values.ts'
import type { Key } from '../../i18n/en.ts'

export type PersonSectionId = 'person' | 'player' | 'ratings' | 'career' | 'honours' | 'coach' | 'sources'

export interface PersonSectionDef { id: PersonSectionId; label: Key }

export const PERSON_SECTIONS: readonly PersonSectionDef[] = [
  { id: 'person', label: 'person.section.person' },
  { id: 'player', label: 'person.section.player' },
  { id: 'ratings', label: 'person.section.ratings' },
  { id: 'career', label: 'person.section.career' },
  { id: 'honours', label: 'person.section.honours' },
  { id: 'coach', label: 'person.section.coach' },
  { id: 'sources', label: 'person.section.sources' },
]

const SEGMENT_SECTION: Readonly<Record<string, PersonSectionId>> = {
  name: 'person', born: 'person', died: 'person', nationality: 'person', otherNationalities: 'person',
  appearance: 'person', player: 'player', coach: 'coach', referee: 'person', sources: 'sources',
}

const PLAYER_SECTIONS: readonly PersonSectionId[] = ['player', 'ratings', 'career', 'honours']

/** The section a JSON Pointer belongs to; the first segment names it. */
export function sectionForPointer(pointer: string): PersonSectionId {
  const first = pointer.split('/')[1] ?? ''
  if (first === 'player') {
    const second = pointer.split('/')[2] ?? ''
    if (second === 'categories' || second === 'attributes') return 'ratings'
    if (second === 'honours' || second === 'awards') return 'honours'
    if (second === 'career' || second === 'nationalTeam') return 'career'
    return 'player'
  }
  if (first === 'coach') return 'coach'
  if (first === 'sources') return 'sources'
  return SEGMENT_SECTION[first] ?? 'person'
}

/** Whether a section exists for the document: player sections need a player block and Coach needs a coach block. */
export function sectionPresent(id: PersonSectionId, doc?: Doc): boolean {
  if (!doc) return true
  if (PLAYER_SECTIONS.includes(id)) return isDoc(doc.player)
  if (id === 'coach') return isDoc(doc.coach)
  return true
}

/** The section shown when the one a pointer names is not present in the document. */
export function availableSection(id: PersonSectionId, doc?: Doc): PersonSectionId {
  return sectionPresent(id, doc) ? id : 'person'
}
