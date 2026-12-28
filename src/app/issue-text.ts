// Turns a validator refusal into the plain words a record shows: where it is, in the form's own section and field names, and
// what is wrong, without the raw pointer or the validator's jargon.
import type { RefusalCode } from '../core/format.ts'
import type { Key } from '../i18n/en.ts'
import { attrLabel, catLabel, hasCopy, t } from '../i18n/t.ts'
import { ATTRIBUTES, ATTRIBUTE_CATEGORIES } from './schema-values.ts'

export type IssueRecord = 'people' | 'clubs' | 'nations'

const parse = (pointer: string): string[] => pointer.split('/').filter((part) => part !== '')
  .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
const isIndex = (part: string | undefined): part is string => part !== undefined && /^\d+$/.test(part)
const join = (...parts: string[]): string => parts.filter((part) => part !== '').join(' · ')
const row = (part: string | undefined): string => (isIndex(part) ? t('issue.row', { n: Number(part) + 1 }) : '')

const sectionOf = (kind: IssueRecord | undefined): string => {
  if (kind === 'clubs') return t('club.section.club')
  if (kind === 'nations') return t('nations.section.trophies')
  return t('person.section.person')
}

const fieldLabel = (key: string, table: Readonly<Record<string, Key>>): string => {
  const found = table[key]
  return found === undefined ? '' : t(found)
}

const PERSON_FIELDS: Readonly<Record<string, Key>> = {
  known: 'person.name.known', given: 'person.name.given', family: 'person.name.family',
  full: 'person.name.full', native: 'person.name.native', nickname: 'person.name.nickname',
}
const APPEARANCE_FIELDS: Readonly<Record<string, Key>> = {
  height: 'appearance.height', build: 'appearance.build', hairStyle: 'appearance.hairStyle',
  hairColour: 'appearance.hairColour', beardStyle: 'appearance.beardStyle', beardColour: 'appearance.beardColour',
  skinTone: 'appearance.skinTone', features: 'appearance.features',
}
const PLAYER_FIELDS: Readonly<Record<string, Key>> = {
  role: 'new-person.role', mainPosition: 'pitch.main-position', foot: 'person.foot', stature: 'person.stature',
  primeYear: 'person.prime-year', mainClub: 'new-person.club', playingStyle: 'person.playing-style',
  careerSummary: 'person.career-summary',
}
const CAREER_FIELDS: Readonly<Record<string, Key>> = {
  season: 'person.career.season', club: 'person.career.club-field', clubName: 'person.career.club-field',
  apps: 'person.career.apps', goals: 'person.career.goals', conceded: 'person.career.conceded',
  loan: 'person.career.loan', comeback: 'person.career.comeback',
}
const NATIONAL_FIELDS: Readonly<Record<string, Key>> = {
  team: 'person.career.nation', teamName: 'person.career.nation', squad: 'person.career.squad',
  from: 'person.career.from', to: 'person.career.to', caps: 'person.career.caps',
  goals: 'person.career.goals', conceded: 'person.career.conceded',
}
const HONOUR_FIELDS: Readonly<Record<string, Key>> = {
  team: 'person.honours.team', competition: 'person.honours.competition', season: 'person.honours.season',
}
const AWARD_FIELDS: Readonly<Record<string, Key>> = { name: 'person.awards.name', season: 'person.honours.season' }
const SPELL_FIELDS: Readonly<Record<string, Key>> = {
  team: 'person.coach.spell-team', teamName: 'person.coach.spell-team', from: 'person.coach.from',
  to: 'person.coach.to', caretaker: 'person.coach.caretaker',
}
const SOURCE_FIELDS: Readonly<Record<string, Key>> = {
  type: 'person.sources.type', reference: 'person.sources.reference', note: 'person.sources.note',
}
const CLUB_FIELDS: Readonly<Record<string, Key>> = {
  name: 'club.name', fullName: 'club.full-name', shortName: 'club.short-name', country: 'club.country',
  area: 'club.area', playable: 'club.playable', founded: 'club.founded',
}
const FORMER_FIELDS: Readonly<Record<string, Key>> = {
  name: 'club.former.name', from: 'club.former.from', to: 'club.former.to',
}
const KIT_ERA_FIELDS: Readonly<Record<string, Key>> = { from: 'club.kits.from', to: 'club.kits.to' }
const KIT_FIELDS: Readonly<Record<string, Key>> = {
  home: 'club.kits.home', away: 'club.kits.away', third: 'club.kits.third',
}
const TROPHY_FIELDS: Readonly<Record<string, Key>> = {
  competition: 'trophies.competition', season: 'trophies.season',
}

function characteristicsLabel(id: string | undefined): string {
  if (id === undefined) return t('person.panel.characteristics')
  if (hasCopy(`tactics.slider.${id}`)) return t(`tactics.slider.${id}` as Key)
  if (hasCopy(`coach.char.${id}`)) return t(`coach.char.${id}` as Key)
  return t('person.panel.characteristics')
}

function whereOf(parts: string[], kind: IssueRecord | undefined): string {
  const [a, b, c, d] = parts
  if (a === undefined) return sectionOf(kind)

  if (a === 'player') {
    const section = t('person.section.player')
    if (b === 'attributes') {
      const ratings = t('person.section.ratings')
      if (c !== undefined && ATTRIBUTE_CATEGORIES.includes(c)) {
        if (d !== undefined && (ATTRIBUTES[c] ?? []).includes(d)) return join(ratings, attrLabel(d))
        return join(ratings, catLabel(c))
      }
      return ratings
    }
    if (b === 'categories') {
      const ratings = t('person.section.ratings')
      if (c !== undefined && ATTRIBUTE_CATEGORIES.includes(c)) {
        return join(ratings, t('ratings.category-rating', { category: catLabel(c) }))
      }
      return ratings
    }
    if (b === 'career') {
      const section = t('person.section.career')
      if (isIndex(c)) {
        const label = fieldLabel(d ?? '', CAREER_FIELDS)
        return join(section, row(c), label)
      }
      return section
    }
    if (b === 'nationalTeam') {
      const section = t('person.section.career')
      if (isIndex(c)) {
        const label = fieldLabel(d ?? '', NATIONAL_FIELDS)
        return join(section, t('person.career.nation'), row(c), label)
      }
      return section
    }
    if (b === 'honours') {
      const section = t('person.section.honours')
      if (isIndex(c)) return join(section, row(c), fieldLabel(d ?? '', HONOUR_FIELDS))
      return section
    }
    if (b === 'awards') {
      const section = t('person.section.honours')
      if (isIndex(c)) return join(section, row(c), fieldLabel(d ?? '', AWARD_FIELDS))
      return section
    }
    if (b === 'otherPositions') {
      const positions = t('person.other-positions')
      if (isIndex(c)) {
        const label = d === 'position' ? t('issue.position-label') : d === 'level' ? t('issue.level') : ''
        return join(section, positions, row(c), label)
      }
      return join(section, positions)
    }
    if (b === undefined) return section
    const label = fieldLabel(b, PLAYER_FIELDS)
    return label === '' ? section : join(section, label)
  }

  if (a === 'coach') {
    const section = t('person.section.coach')
    if (b === 'spells') {
      if (isIndex(c)) return join(section, row(c), fieldLabel(d ?? '', SPELL_FIELDS))
      return section
    }
    if (b === 'honours') {
      if (isIndex(c)) return join(section, row(c), fieldLabel(d ?? '', HONOUR_FIELDS))
      return section
    }
    if (b === 'otherFormations') {
      const label = t('person.panel.formations')
      if (isIndex(c)) return join(section, label, row(c))
      return join(section, label)
    }
    if (b === 'characteristics') return join(section, characteristicsLabel(c))
    if (b === 'stature') return join(section, t('person.stature'))
    if (b === 'formation') return join(section, t('person.coach.formation'))
    return section
  }

  if (a === 'name') {
    if (kind === 'clubs') return join(t('club.section.club'), t('club.name'))
    if (kind === 'people' || b !== undefined) {
      const section = t('person.section.person')
      if (b === undefined) return join(section, t('person.panel.names'))
      const label = fieldLabel(b, PERSON_FIELDS)
      return label === '' ? section : join(section, label)
    }
    return join(t('club.section.club'), t('club.name'))
  }
  if (a === 'born' || a === 'died' || a === 'nationality' || a === 'otherNationalities' || a === 'appearance' || a === 'referee') {
    const section = t('person.section.person')
    if (a === 'born') return join(section, t('person.born'))
    if (a === 'died') return join(section, t('person.died'))
    if (a === 'nationality') return join(section, t('person.nationality'))
    if (a === 'otherNationalities') return join(section, t('person.panel.other-nationalities'))
    if (a === 'referee') return join(section, t('profile.referee'))
    if (b === undefined) return join(section, t('person.panel.appearance'))
    const label = fieldLabel(b, APPEARANCE_FIELDS)
    return label === '' ? section : join(section, label)
  }

  if (a === 'sources') {
    const section = t('person.panel.sources')
    if (isIndex(b)) return join(section, row(b), fieldLabel(c ?? '', SOURCE_FIELDS))
    return section
  }
  if (a === 'kits') {
    const section = t('club.section.kits')
    if (isIndex(b)) {
      const era = t('club.kits.era', { n: Number(b) + 1 })
      if (c === undefined) return join(section, era)
      if (Object.hasOwn(KIT_ERA_FIELDS, c)) return join(section, era, t(KIT_ERA_FIELDS[c]!))
      if (Object.hasOwn(KIT_FIELDS, c)) return join(section, era, t(KIT_FIELDS[c]!))
      return join(section, era)
    }
    return section
  }
  if (a === 'trophies') {
    const section = t('trophies.panel')
    if (isIndex(b)) return join(section, row(b), fieldLabel(c ?? '', TROPHY_FIELDS))
    return section
  }
  if (a === 'formerNames') {
    const section = t('club.section.club')
    if (isIndex(b)) return join(section, row(b), fieldLabel(c ?? '', FORMER_FIELDS))
    return join(section, t('club.panel.former-names'))
  }
  if (a === 'colours') {
    const section = t('club.section.club')
    if (b === 'primary') return join(section, t('club.primary'))
    if (b === 'secondary') return join(section, t('club.secondary'))
    return join(section, t('club.panel.colours'))
  }
  if (a === 'crest') {
    const section = t('club.section.club')
    if (b === 'partition') return join(section, t('club.crest.partition'))
    if (b === 'charge') return join(section, t('club.crest.charge'))
    return join(section, t('club.panel.crest'))
  }
  if (Object.hasOwn(CLUB_FIELDS, a)) {
    return join(t('club.section.club'), t(CLUB_FIELDS[a]!))
  }
  if (a === 'extensions') return sectionOf(kind)
  return sectionOf(kind)
}

function textOf(code: RefusalCode, parts: string[]): string {
  if (code === 'missing-field') return t('issue.fill')
  if (code === 'one-of') {
    const [a, b, c] = parts
    if (a === 'player' && b === 'career' && c !== undefined) return t('issue.one-of.club')
    if ((a === 'player' && b === 'nationalTeam' && c !== undefined) || (a === 'coach' && b === 'spells' && c !== undefined)) {
      return t('issue.one-of.team')
    }
  }
  return t(`issue.${code}` as Key)
}

/** Where a refusal is, in the form's words, and what is wrong, in a short sentence. */
export function issueText({ code, pointer, kind }: { code: RefusalCode; pointer: string; kind?: IssueRecord }): { where: string; text: string } {
  const parts = parse(pointer)
  return { where: whereOf(parts, kind), text: textOf(code, parts) }
}
