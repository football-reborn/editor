// Head summaries for lists and reference discovery/rewriting inside a person's document.

import type { ClubHead, Doc, NationHead, PersonHead } from './types.ts'
import { docs, int, isDoc, pathOf, setAt, text, yearOf } from './values.ts'

export interface Ref {
  team: string
  pointer: string
  kind: 'mainClub' | 'career' | 'spell' | 'honour'
  label: string
}

function honourLabel(row: Doc): string {
  const competition = text(row.competition) ?? ''
  const season = text(row.season) ?? ''
  return [competition, season].filter((part) => part !== '').join(' ')
}

function yearsLabel(row: Doc): string {
  const from = int(row.from)
  const to = int(row.to)
  if (from !== null && to !== null) return from === to ? String(from) : `${from}–${to}`
  if (from !== null) return String(from)
  if (to !== null) return String(to)
  return ''
}

export function refsOf(doc: Doc): Ref[] {
  const refs: Ref[] = []
  const player = isDoc(doc.player) ? doc.player : null
  const coach = isDoc(doc.coach) ? doc.coach : null
  if (player) {
    const mainClub = text(player.mainClub)
    if (mainClub) refs.push({ team: mainClub, pointer: '/player/mainClub', kind: 'mainClub', label: '' })
    docs(player.career).forEach((row, i) => {
      const team = text(row.club)
      if (team) refs.push({ team, pointer: `/player/career/${i}/club`, kind: 'career', label: text(row.season) ?? '' })
    })
  }
  if (coach) {
    docs(coach.spells).forEach((row, i) => {
      const team = text(row.team)
      if (team) refs.push({ team, pointer: `/coach/spells/${i}/team`, kind: 'spell', label: yearsLabel(row) })
    })
  }
  if (player) {
    docs(player.honours).forEach((row, i) => {
      const team = text(row.team)
      if (team) refs.push({ team, pointer: `/player/honours/${i}/team`, kind: 'honour', label: honourLabel(row) })
    })
  }
  if (coach) {
    docs(coach.honours).forEach((row, i) => {
      const team = text(row.team)
      if (team) refs.push({ team, pointer: `/coach/honours/${i}/team`, kind: 'honour', label: honourLabel(row) })
    })
  }
  return refs
}

export function personHead(id: string, doc: Doc): PersonHead {
  const name = isDoc(doc.name) ? doc.name : null
  const player = isDoc(doc.player) ? doc.player : null
  const coach = isDoc(doc.coach) ? doc.coach : null
  const teams: string[] = []
  for (const ref of refsOf(doc)) if (!teams.includes(ref.team)) teams.push(ref.team)
  return {
    id,
    name: text(name?.known) ?? id,
    born: yearOf(doc.born),
    nationality: text(doc.nationality) ?? '',
    role: text(player?.role) ?? null,
    position: text(player?.mainPosition) ?? null,
    stature: int(player?.stature) ?? int(coach?.stature) ?? null,
    coach: isDoc(doc.coach),
    referee: isDoc(doc.referee),
    mainClub: text(player?.mainClub) ?? null,
    teams,
  }
}

export function clubHead(id: string, doc: Doc): ClubHead {
  const colours = isDoc(doc.colours) ? doc.colours : null
  const crest = isDoc(doc.crest) ? doc.crest : null
  const head: ClubHead = {
    id,
    name: text(doc.name) ?? id,
    country: text(doc.country) ?? '',
    founded: yearOf(doc.founded),
    area: text(doc.area) ?? null,
    playable: doc.playable !== false,
    primary: text(colours?.primary) ?? null,
    secondary: text(colours?.secondary) ?? null,
  }
  const partition = text(crest?.partition)
  const charge = text(crest?.charge)
  if (partition !== null) head.crestPartition = partition
  if (charge !== null) head.crestCharge = charge
  return head
}

export function nationHead(id: string, doc: Doc): NationHead {
  return { id, trophies: docs(doc.trophies).length }
}

export function replaceTeam(doc: Doc, from: string, to: string): Doc {
  const matched = refsOf(doc).filter((ref) => ref.team === from)
  if (matched.length === 0) return doc
  let next = doc
  for (const ref of matched) next = setAt(next, pathOf(ref.pointer, next), to)
  return next
}
