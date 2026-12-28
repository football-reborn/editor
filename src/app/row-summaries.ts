// Pure helpers for the row editors: the one-line summaries of a career, national team, honour, award and spell, and the row a
// JSON pointer names. The summaries name a club from the bank when it holds the id.
import type { ClubHead, Doc } from '../core/types.ts'
import { int, text } from '../core/values.ts'
import { countryName } from '../i18n/countries.ts'
import { formatCount, t } from '../i18n/t.ts'

export const ROW_FOCUS_EVENT = 'rows-editor-focus'

/** Tells the row editors on the page that a JSON pointer is about to be focused, so a closed row opens. */
export function requestRowOpen(pointer: string): void {
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent<string>(ROW_FOCUS_EVENT, { detail: pointer }))
  }
}

/** The row index a JSON pointer names under a list's base pointer, or null when it names no row of it. */
export function rowIndexForPointer(base: string | undefined, pointer: string): number | null {
  if (base === undefined || base === '') return null
  const prefix = base.endsWith('/') ? base : `${base}/`
  if (!pointer.startsWith(prefix)) return null
  const first = pointer.slice(prefix.length).split('/')[0] ?? ''
  if (!/^\d+$/.test(first)) return null
  const index = Number(first)
  return Number.isSafeInteger(index) ? index : null
}

const NATION = /^[A-Z]{3}$/

const teamName = (row: Doc, clubs: readonly ClubHead[]): string => {
  const team = text(row.team) ?? ''
  if (team !== '') {
    const club = clubs.find((candidate) => candidate.id === team)
    if (club) return club.name
    if (NATION.test(team)) return countryName(team)
    return team
  }
  return text(row.teamName) ?? ''
}

const years = (from: number | null, to: number | null): string => {
  if (from !== null && to !== null) return from === to ? String(from) : `${from}–${to}`
  if (from !== null) return String(from)
  if (to !== null) return String(to)
  return ''
}

const appsText = (n: number): string =>
  t(n === 1 ? 'rows.summary.apps.one' : 'rows.summary.apps.other', { n: formatCount(n) })
const goalsText = (n: number): string =>
  t(n === 1 ? 'rows.summary.goals.one' : 'rows.summary.goals.other', { n: formatCount(n) })
const concededText = (n: number): string => t('rows.summary.conceded', { n: formatCount(n) })
const capsText = (n: number): string =>
  t(n === 1 ? 'rows.summary.caps.one' : 'rows.summary.caps.other', { n: formatCount(n) })

const counts = (values: readonly [number | null, (n: number) => string][]): string =>
  values
    .filter((entry): entry is [number, (n: number) => string] => entry[0] !== null)
    .map(([value, format]) => format(value))
    .join(', ')

const summaryOf = (parts: readonly string[]): string =>
  parts.length === 0 ? t('rows.new') : parts.filter((part) => part !== '').join(' · ')

/** One line for a club career row: season, club, apps and goals, and Loan or Back after retiring when set. */
export function careerSummary(row: Doc, clubs: readonly ClubHead[]): string {
  const parts: string[] = []
  const season = text(row.season) ?? ''
  if (season !== '') parts.push(season)
  const club = text(row.club) ?? ''
  const clubName = text(row.clubName) ?? ''
  const team = club !== '' ? (clubs.find((candidate) => candidate.id === club)?.name ?? club) : clubName
  if (team !== '') parts.push(team)
  const stats = counts([
    [int(row.apps), appsText],
    [int(row.goals), goalsText],
    [int(row.conceded), concededText],
  ])
  if (stats !== '') parts.push(stats)
  if (row.loan === true) parts.push(t('person.career.loan'))
  if (row.comeback === true) parts.push(t('person.career.comeback'))
  return summaryOf(parts)
}

/** One line for a national team career row: the years, the team, the squad and the caps and goals. */
export function nationalCareerSummary(row: Doc): string {
  const parts: string[] = []
  const span = years(int(row.from), int(row.to))
  if (span !== '') parts.push(span)
  const team = text(row.team) ?? ''
  const teamName = team !== '' ? (NATION.test(team) ? countryName(team) : team) : text(row.teamName) ?? ''
  if (teamName !== '') parts.push(teamName)
  const squad = text(row.squad) ?? ''
  if (squad !== '') parts.push(squad)
  const stats = counts([
    [int(row.caps), capsText],
    [int(row.goals), goalsText],
    [int(row.conceded), concededText],
  ])
  if (stats !== '') parts.push(stats)
  return summaryOf(parts)
}

/** One line for a team honour row: the competition, the season and the team. */
export function honourSummary(row: Doc, clubs: readonly ClubHead[]): string {
  const parts: string[] = []
  const competition = text(row.competition) ?? ''
  if (competition !== '') parts.push(competition)
  const season = text(row.season) ?? ''
  if (season !== '') parts.push(season)
  const team = teamName(row, clubs)
  if (team !== '') parts.push(team)
  return summaryOf(parts)
}

/** One line for an individual award row: the award and the season. */
export function awardSummary(row: Doc): string {
  const parts: string[] = []
  const name = text(row.name) ?? ''
  if (name !== '') parts.push(name)
  const season = text(row.season) ?? ''
  if (season !== '') parts.push(season)
  return summaryOf(parts)
}

/** One line for a coach's spell: the years, the team and Caretaker when set. */
export function spellSummary(row: Doc, clubs: readonly ClubHead[]): string {
  const parts: string[] = []
  const span = years(int(row.from), int(row.to))
  if (span !== '') parts.push(span)
  const team = teamName(row, clubs)
  if (team !== '') parts.push(team)
  if (row.caretaker === true) parts.push(t('person.coach.caretaker'))
  return summaryOf(parts)
}
