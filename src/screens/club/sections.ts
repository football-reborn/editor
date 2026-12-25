// The club record's section table: a new section is one entry here, and its tab appears in the same order.
import type { Doc } from '../../core/types.ts'
import type { Key } from '../../i18n/en.ts'

export type ClubSectionId = 'club' | 'kits' | 'trophies' | 'players' | 'sources'

export interface ClubSectionDef { id: ClubSectionId; label: Key }

export const CLUB_SECTIONS: readonly ClubSectionDef[] = [
  { id: 'club', label: 'club.section.club' },
  { id: 'kits', label: 'club.section.kits' },
  { id: 'trophies', label: 'club.section.trophies' },
  { id: 'players', label: 'club.section.players' },
  { id: 'sources', label: 'club.section.sources' },
]

const SEGMENT_SECTION: Readonly<Record<string, ClubSectionId>> = {
  name: 'club', fullName: 'club', shortName: 'club', country: 'club', founded: 'club', area: 'club', playable: 'club',
  formerNames: 'club', colours: 'club', crest: 'club', kits: 'kits', trophies: 'trophies', sources: 'sources',
}

/** The section a JSON Pointer belongs to; the first segment names it. */
export function sectionForPointer(pointer: string): ClubSectionId {
  const first = pointer.split('/')[1] ?? ''
  return SEGMENT_SECTION[first] ?? 'club'
}

/** Whether a section exists for the document; every club section is always present. */
export function sectionPresent(_id: ClubSectionId, _doc?: Doc): boolean {
  return true
}

/** The section shown when the one a pointer names is not present in the document. */
export function availableSection(id: ClubSectionId, doc?: Doc): ClubSectionId {
  return sectionPresent(id, doc) ? id : 'club'
}
