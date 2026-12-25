// The issues of one record: the format library's validateFiles run over a small almanac of the manifest, this record and the
// clubs and nations its rows refer to, keeping the refusals about its own file.
import { fileOf, validateFiles, type Refusal } from '../core/format.ts'
import { refsOf } from '../core/heads.ts'
import type { AlmanacContent, Doc, Folder } from '../core/types.ts'
import { getStore } from '../stores/almanacs.ts'

export interface IssueContent {
  manifest: Doc
  people?: ReadonlyMap<string, Doc>
  clubs: ReadonlyMap<string, Doc>
  nations: ReadonlyMap<string, Doc>
}

const NATION = /^[A-Z]{3}$/

/** The refusals about this record's file, in the validator's order. */
export function recordIssues(kind: Folder, id: string, doc: Doc, content: IssueContent): Refusal[] {
  const people = new Map<string, Doc>()
  const clubs = new Map<string, Doc>()
  const nations = new Map<string, Doc>()
  if (kind === 'clubs') {
    for (const [clubId, clubDoc] of content.clubs ?? []) clubs.set(clubId, clubDoc)
    clubs.set(id, doc)
    for (const [personId, personDoc] of content.people ?? []) people.set(personId, personDoc)
    for (const [nationId, nationDoc] of content.nations ?? []) nations.set(nationId, nationDoc)
  }
  if (kind === 'people') people.set(id, doc)
  if (kind === 'nations') nations.set(id, doc)
  if (kind === 'people') {
    for (const ref of refsOf(doc)) {
      const team = ref.team
      if (NATION.test(team)) {
        const nation = content.nations.get(team)
        if (nation) nations.set(team, nation)
      } else {
        const club = content.clubs.get(team)
        if (club) clubs.set(team, club)
      }
    }
  }
  const { refusals } = validateFiles({ manifest: content.manifest, people, clubs, nations }, { build: false })
  const file = fileOf(kind, id)
  return refusals.filter((refusal) => refusal.file === file)
}

/** Reads the manifest and the clubs and nations the record refers to from the store. */
export async function loadIssueContent(key: string, kind: Folder, id: string, doc: Doc): Promise<AlmanacContent> {
  const store = await getStore()
  const manifest = (await store.manifest(key)) ?? {}
  const people = new Map<string, Doc>()
  const clubs = new Map<string, Doc>()
  const nations = new Map<string, Doc>()
  if (kind === 'people') people.set(id, doc)
  if (kind === 'nations') nations.set(id, doc)
  if (kind === 'people') {
    const teams = [...new Set(refsOf(doc).map((ref) => ref.team))]
    for (const team of teams) {
      if (NATION.test(team)) {
        if (!nations.has(team)) {
          const nation = await store.doc(key, 'nations', team)
          if (nation) nations.set(team, nation)
        }
      } else if (!clubs.has(team)) {
        const club = await store.doc(key, 'clubs', team)
        if (club) clubs.set(team, club)
      }
    }
  }
  return { manifest, people, clubs, nations, extras: new Map() }
}
