// Pure edits of a team's trophies and the honours that point at them: adding, changing and removing a trophy, and carrying a
// change into the people's honour rows.
import type { Doc } from '../core/types.ts'
import { docs, isDoc, setAt, text } from '../core/values.ts'
import { addTrophyToTeam, trophyId, type Trophy } from './person-edit.ts'

export type { Trophy }

export type SeasonProblem = 'required' | 'format' | null

/** What is wrong with a season, or null when it is 1998 or 1998/99 with the second year following the first. */
export function seasonProblem(season: string): SeasonProblem {
  const s = season.trim()
  if (s === '') return 'required'
  if (!/^[0-9]{4}(\/[0-9]{2})?$/.test(s)) return 'format'
  if (s.length > 4) {
    const first = Number(s.slice(0, 4))
    const second = Number(s.slice(5))
    if (second !== (first + 1) % 100) return 'format'
  }
  return null
}

/** The trophies a club's or a nation's document lists, ignoring malformed rows. */
export function trophiesOf(doc: Doc | null): Trophy[] {
  if (!doc) return []
  const out: Trophy[] = []
  for (const row of docs(doc.trophies)) {
    const competition = text(row.competition)
    const season = text(row.season)
    if (competition !== null && competition !== '' && season !== null && season !== '') out.push({ competition, season })
  }
  return out
}

/** The competitions already used by a list of team documents. */
export function competitionsOf(docsList: readonly Doc[]): string[] {
  const seen = new Set<string>()
  for (const doc of docsList) for (const trophy of trophiesOf(doc)) seen.add(trophy.competition)
  return [...seen].sort((a, b) => a.localeCompare(b))
}

/** Adds a trophy when it is not empty and not already listed. */
export function addTrophy(doc: Doc, competition: string, season: string): Doc {
  return addTrophyToTeam(doc, competition, season) ?? doc
}

/** Removes a trophy from a team's document; an empty list leaves its key. */
export function removeTrophy(doc: Doc, trophy: Trophy): Doc {
  const rows = docs(doc.trophies)
  const key = trophyId(trophy)
  const next = rows.filter((row) => trophyId({ competition: text(row.competition) ?? '', season: text(row.season) ?? '' }) !== key)
  if (next.length === rows.length) return doc
  return next.length === 0 ? setAt(doc, ['trophies'], undefined) : setAt(doc, ['trophies'], next)
}

/** Replaces a trophy's competition and season in a team's document, keeping the row's other fields. */
export function changeTrophy(doc: Doc, from: Trophy, to: Trophy): Doc {
  const rows = docs(doc.trophies)
  const key = trophyId(from)
  let changed = false
  const next = rows.map((row) => {
    if (trophyId({ competition: text(row.competition) ?? '', season: text(row.season) ?? '' }) !== key) return row
    changed = true
    return { ...row, competition: to.competition, season: to.season }
  })
  return changed ? setAt(doc, ['trophies'], next) : doc
}

/** Rewrites every honour row of a person that names `team` and `from` to the new trophy. */
export function changeHonours(doc: Doc, team: string, from: Trophy, to: Trophy): Doc {
  const key = trophyId(from)
  let next = doc
  const rewrite = (holder: Doc, keyName: 'player' | 'coach'): void => {
    const block = isDoc(holder[keyName]) ? holder[keyName] as Doc : null
    if (!block) return
    const rows = docs(block.honours)
    if (rows.length === 0) return
    let changed = false
    const updated = rows.map((row) => {
      if (text(row.team) !== team) return row
      if (trophyId({ competition: text(row.competition) ?? '', season: text(row.season) ?? '' }) !== key) return row
      changed = true
      return { ...row, competition: to.competition, season: to.season }
    })
    if (changed) next = setAt(next, [keyName, 'honours'], updated)
  }
  rewrite(next, 'player')
  rewrite(next, 'coach')
  return next
}

/** The honours rows of a person that refer to a team, for a read-only list. */
export function honourRowsOf(doc: Doc): { kind: 'player' | 'coach'; row: Doc }[] {
  const out: { kind: 'player' | 'coach'; row: Doc }[] = []
  for (const kind of ['player', 'coach'] as const) {
    const block = isDoc(doc[kind]) ? doc[kind] as Doc : null
    if (!block) continue
    for (const row of docs(block.honours)) out.push({ kind, row })
  }
  return out
}
