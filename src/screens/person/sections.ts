// The person record's section table: a new section is one entry here, and its tab appears in the same order.
import type { Key } from '../../i18n/en.ts'

export type PersonSectionId = 'person' | 'player' | 'ratings' | 'career' | 'honours' | 'coach' | 'sources'

export interface PersonSectionDef { id: PersonSectionId; label: Key }

export const PERSON_SECTIONS: readonly PersonSectionDef[] = [
  { id: 'person', label: 'person.section.person' },
]

const SEGMENT_SECTION: Readonly<Record<string, PersonSectionId>> = {
  name: 'person', born: 'person', died: 'person', nationality: 'person', otherNationalities: 'person',
  appearance: 'person', player: 'player', coach: 'coach', referee: 'person', sources: 'sources',
}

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

/** The section shown when the one a pointer names is not in the table yet. */
export function availableSection(id: PersonSectionId): PersonSectionId {
  return PERSON_SECTIONS.some((s) => s.id === id) ? id : PERSON_SECTIONS[0]!.id
}
