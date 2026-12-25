// Validates an almanac: each file against its schema, then the rules that span fields and files, then the built file
// against the files it was built from. Every refusal carries a code of codes.ts. An almanac of a newer minor version
// passes with notes for what this version skips; one of another major version is refused whole.
import { REFUSAL_CODES, isRefusalCode, type Note, type Refusal, type RefusalCode } from './codes.ts'
import { byCodePoint } from './canonical.ts'
import { builtText } from './build.ts'
import { FOLDERS, fileOf, isCountry, readFiles, type AlmanacFiles, type AlmanacSource, type Folder } from './read.ts'
import { check, minorOf, rootOf } from './schema.ts'

/** The format version this validator reads and writes. */
export const FORMAT_MAJOR = 1
export const FORMAT_MINOR = 2
export const FORMAT_VERSION = `${FORMAT_MAJOR}.${FORMAT_MINOR}`

export interface Report {
  refusals: Refusal[]
  notes: Note[]
  files: AlmanacFiles
}

type Doc = Record<string, any>
const isObject = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v)
const yearOf = (v: unknown) => (typeof v === 'string' && /^[0-9]{4}/.test(v) ? Number(v.slice(0, 4)) : undefined)
const QID = /^Q[1-9][0-9]*$/

/** Reads the manifest's version: its major and minor, or null when it cannot be read. */
export function versionOf(manifest: unknown): { major: number; minor: number } | null {
  const v = isObject(manifest) ? manifest.formatVersion : undefined
  const m = typeof v === 'string' ? /^([0-9]+)\.([0-9]+)$/.exec(v) : null
  return m ? { major: Number(m[1]), minor: Number(m[2]) } : null
}

/**
 * The years an id may end in: its last four digits, and the four before a clash suffix. A name may itself end in a number (a
 * club named for its first year, a known name with such a club in brackets), so `<name 1880>-1990` reads as 1990 or as 1880
 * with the suffix 1990, and the id holds its year when either reading gives it.
 */
export function idYears(id: string): number[] {
  const years: number[] = []
  const plain = /-([0-9]{4})$/.exec(id)
  if (plain) years.push(Number(plain[1]))
  const suffixed = /-([0-9]{4})-(?:[2-9]|[1-9][0-9]+)$/.exec(id)
  if (suffixed) years.push(Number(suffixed[1]))
  return years
}

/** Validates an almanac read from a source. With `build: false` it leaves build/almanac.json unchecked. */
export function validateSource(source: AlmanacSource, options: { build?: boolean } = {}): Report {
  return validateRead(readFiles(source), options)
}

/** Validates an almanac already read, combining the reader's refusals with the validator's. */
export function validateRead(read: { files: AlmanacFiles; refusals: Refusal[] }, options: { build?: boolean } = {}): Report {
  const { files, refusals } = read
  // A file the folder could not give is missing from `files`, so the built file is compared only when the folder read clean.
  const result = validateFiles(files, { build: options.build !== false && refusals.length === 0 })
  return { refusals: sortRefusals([...refusals, ...result.refusals]), notes: result.notes, files }
}

export function sortRefusals(refusals: Refusal[]): Refusal[] {
  return refusals.sort((a, b) => byCodePoint(a.file, b.file) || byCodePoint(a.pointer, b.pointer) || byCodePoint(a.code, b.code))
}

/** Validates an almanac already read. */
export function validateFiles(files: AlmanacFiles, options: { build?: boolean } = {}): { refusals: Refusal[]; notes: Note[] } {
  const refusals: Refusal[] = []
  const notes: Note[] = []
  const version = versionOf(files.manifest)
  if (files.manifest !== undefined && version && version.major !== FORMAT_MAJOR) {
    refusals.push({
      code: 'format-version',
      file: 'manifest.json',
      pointer: '/formatVersion',
      message:
        version.major < FORMAT_MAJOR
          ? `${version.major}.${version.minor} is an older major version: run \`ofa migrate\` to bring it to ${FORMAT_MAJOR}.x`
          : `${version.major}.${version.minor} needs a validator of version ${version.major}; this one reads ${FORMAT_MAJOR}.x`,
    })
    return { refusals, notes }
  }
  const newerMinor = !!version && version.minor > FORMAT_MINOR

  const schemaCheck = (file: string, kind: 'manifest' | 'person' | 'club' | 'nation', value: unknown) => {
    for (const v of check(value, rootOf(kind), { newerMinor, minor: version?.minor })) {
      if (v.tolerated) notes.push({ file, pointer: v.pointer, message: v.message })
      else if (isRefusalCode(v.code)) refusals.push({ code: v.code, file, pointer: v.pointer, message: v.message })
      else throw new Error(`the schemas name the code ${v.code}, which codes.ts does not list`)
    }
  }
  if (files.manifest !== undefined) schemaCheck('manifest.json', 'manifest', files.manifest)
  for (const folder of Object.keys(FOLDERS) as Folder[]) {
    for (const [id, value] of files[folder]) schemaCheck(fileOf(folder, id), FOLDERS[folder], value)
  }
  crossCheck(files, refusals, version?.minor)

  if (options.build !== false && refusals.length === 0 && files.manifest !== undefined) {
    if (files.built === undefined) {
      refusals.push({ code: 'build-missing', file: 'build/almanac.json', pointer: '', message: 'is absent: run `ofa build`' })
    } else if (files.built !== builtText(files)) {
      refusals.push({ code: 'fingerprint', file: 'build/almanac.json', pointer: '', message: 'does not match the almanac\'s files: run `ofa build` and commit the result' })
    }
  }
  return { refusals, notes }
}

/** The lowest 1.y that has every field the almanac's files hold; 1.0 when none came with a minor version. */
export function neededVersion(files: AlmanacFiles): string {
  let minor = 0
  const consider = (kind: 'manifest' | 'person' | 'club' | 'nation', value: unknown) => {
    for (const v of check(value, rootOf(kind), { newerMinor: false, minor: 0 })) {
      const since = minorOf(v.since)
      if (since !== null) minor = Math.max(minor, since)
    }
  }
  if (files.manifest !== undefined) consider('manifest', files.manifest)
  for (const folder of Object.keys(FOLDERS) as Folder[]) {
    for (const value of files[folder].values()) consider(FOLDERS[folder], value)
  }
  return `${FORMAT_MAJOR}.${minor}`
}

/** The rules a schema cannot state: they span fields, files, or the almanac's year. */
function crossCheck(files: AlmanacFiles, refusals: Refusal[], minor: number | undefined) {
  const fail = (code: RefusalCode, file: string, pointer: string, message: string) => refusals.push({ code, file, pointer, message })
  const manifest = isObject(files.manifest) ? files.manifest : {}
  const almanacYear = Number.isInteger(manifest.year) ? (manifest.year as number) : Infinity
  const afterYear = (file: string, pointer: string, year: number | undefined) => {
    if (year !== undefined && year > almanacYear) fail('date', file, pointer, `${year} is after the almanac's year ${almanacYear}`)
  }
  const fromTo = (file: string, pointer: string, row: Doc, code: RefusalCode = 'date') => {
    if (Number.isInteger(row.from) && Number.isInteger(row.to) && row.from > row.to) fail(code, file, pointer, `ends in ${row.to}, before it starts in ${row.from}`)
    afterYear(file, `${pointer}/from`, Number.isInteger(row.from) ? row.from : undefined)
    afterYear(file, `${pointer}/to`, Number.isInteger(row.to) ? row.to : undefined)
  }
  const oneOf = (file: string, pointer: string, row: Doc, a: string, b: string) => {
    if ((a in row) === (b in row)) fail('one-of', file, pointer, `holds ${a in row ? 'both' : 'neither'} of ${a} and ${b}: give exactly one`)
  }
  const list = (v: unknown): Doc[] => (Array.isArray(v) ? v.filter(isObject) : [])
  const trophyKey = (t: Doc) => `${String(t.competition)}\u0000${String(t.season)}`
  const trophySets = new Map<string, Set<string>>()
  const trophiesOf = (team: string): Set<string> | null => {
    const holder = /^[A-Z]{3}$/.test(team) ? files.nations.get(team) : files.clubs.get(team)
    if (!isObject(holder)) return null
    let set = trophySets.get(team)
    if (!set) trophySets.set(team, (set = new Set(list(holder.trophies).map(trophyKey))))
    return set
  }

  const trophies = (file: string, pointer: string, value: unknown) => {
    const seen = new Set<string>()
    list(value).forEach((t, i) => {
      if (seen.has(trophyKey(t))) fail('duplicate', file, `${pointer}/${i}`, `repeats ${String(t.competition)} ${String(t.season)}`)
      seen.add(trophyKey(t))
      afterYear(file, `${pointer}/${i}/season`, yearOf(t.season))
    })
  }
  const honours = (file: string, pointer: string, value: unknown) => {
    list(value).forEach((h, i) => {
      const at = `${pointer}/${i}`
      afterYear(file, `${at}/season`, yearOf(h.season))
      if (typeof h.team !== 'string') return
      const nation = /^[A-Z]{3}$/.test(h.team)
      if (nation && !isCountry(h.team)) return fail('country', file, `${at}/team`, `${h.team} is not a country code of the format`)
      const set = trophiesOf(h.team)
      if (!set) {
        return fail('dangling-ref', file, `${at}/team`, nation ? `nations/${h.team}.json is absent: an honour is checked against its team's trophies` : `club ${h.team} is not in the almanac`)
      }
      if (!set.has(trophyKey(h))) fail('honour', file, at, `${h.team}'s file lists no ${String(h.competition)} ${String(h.season)}`)
    })
  }
  const qids = { person: new Map<string, string>(), club: new Map<string, string>() }
  const sources = (file: string, value: unknown, holder: 'person' | 'club' | 'nation', id: string) => {
    let wikidata = 0
    list(value).forEach((row, i) => {
      const at = `/sources/${i}/reference`
      const ref = typeof row.reference === 'string' ? row.reference.trim() : null
      if (ref === null) return
      if (!ref) return fail('source', file, at, 'is blank')
      if (row.type === 'wikidata') {
        wikidata++
        if (!QID.test(ref)) return fail('source', file, at, `${ref} is not a Wikidata QID such as Q12345`)
        if (holder !== 'nation') {
          const seen = qids[holder].get(ref)
          if (seen) fail('duplicate-qid', file, at, `${ref} is also the QID of ${seen}`)
          else qids[holder].set(ref, file)
        }
      }
      if (row.type === 'wikipedia' && !linkTo(ref, /\.wikipedia\.org$/)) fail('source', file, at, `${ref} is not a link to a Wikipedia page`)
      if (row.type === 'transfermarkt' && !linkTo(ref, /(^|\.)transfermarkt(\.[a-z]{2,3}){1,2}$/)) fail('source', file, at, `${ref} is not a link to a Transfermarkt page`)
    })
    if (wikidata > 1) fail('source', file, '/sources', `${id} holds ${wikidata} Wikidata rows; a person or a club is one Wikidata item`)
  }

  // People.
  for (const [id, p] of files.people) {
    if (!isObject(p)) continue
    const file = fileOf('people', id)
    const born = yearOf(p.born)
    const years = idYears(id)
    if (born !== undefined && years.length && !years.includes(born)) fail('id', file, '', `${id} ends in ${years.join(' or ')}; the birth year is ${born}`)
    if (born !== undefined && born < 1800) fail('date', file, '/born', `${born} is before 1800`)
    afterYear(file, '/born', born)
    if (typeof p.died === 'string' && typeof p.born === 'string') {
      const n = Math.min(p.died.length, p.born.length)
      if (p.died.slice(0, n) < p.born.slice(0, n)) fail('date', file, '/died', `${p.died} is before the birth, ${p.born}`)
    }
    afterYear(file, '/died', yearOf(p.died))
    if (Array.isArray(p.otherNationalities) && p.otherNationalities.includes(p.nationality)) {
      fail('duplicate', file, '/otherNationalities', `repeats the nationality ${String(p.nationality)}`)
    }
    if (!isObject(p.player) && !isObject(p.coach) && !isObject(p.referee)) fail('profile', file, '', 'holds no player, coach or referee profile')
    if (isObject(p.appearance) && p.appearance.beardStyle === 'none' && 'beardColour' in p.appearance) {
      fail('look', file, '/appearance/beardColour', 'is given for a person with no beard')
    }
    sources(file, p.sources, 'person', id)

    if (isObject(p.player)) {
      const pl = p.player
      if (typeof pl.role === 'string' && typeof pl.mainPosition === 'string' && (pl.role === 'goalkeeper') !== (pl.mainPosition === 'GK')) {
        fail('position', file, '/player/mainPosition', `${pl.mainPosition} with the role ${pl.role}: a goalkeeper's main position is GK, and only a goalkeeper's is`)
      }
      const seen = new Set<unknown>()
      list(pl.otherPositions).forEach((o, i) => {
        if (o.position === pl.mainPosition) fail('position', file, `/player/otherPositions/${i}`, `repeats the main position ${String(o.position)}`)
        else if (seen.has(o.position)) fail('position', file, `/player/otherPositions/${i}`, `lists ${String(o.position)} twice`)
        seen.add(o.position)
      })
      if (born !== undefined && Number.isInteger(pl.primeYear) && (pl.primeYear - born < 14 || pl.primeYear - born > 50)) {
        fail('prime-year', file, '/player/primeYear', `${pl.primeYear} is ${pl.primeYear - born} years after the birth; a prime year is 14 to 50 years after it`)
      }
      if (typeof pl.mainClub === 'string' && !files.clubs.has(pl.mainClub)) fail('dangling-ref', file, '/player/mainClub', `club ${pl.mainClub} is not in the almanac`)
      list(pl.career).forEach((row, i) => {
        const at = `/player/career/${i}`
        oneOf(file, at, row, 'club', 'clubName')
        if (typeof row.club === 'string' && !files.clubs.has(row.club)) fail('dangling-ref', file, `${at}/club`, `club ${row.club} is not in the almanac: name a club the almanac does not hold with clubName`)
        afterYear(file, `${at}/season`, yearOf(row.season))
      })
      list(pl.nationalTeam).forEach((row, i) => {
        oneOf(file, `/player/nationalTeam/${i}`, row, 'team', 'teamName')
        fromTo(file, `/player/nationalTeam/${i}`, row)
      })
      honours(file, '/player/honours', pl.honours)
      list(pl.awards).forEach((a, i) => afterYear(file, `/player/awards/${i}/season`, yearOf(a.season)))
    }

    if (isObject(p.coach)) {
      const c = p.coach
      if (typeof c.formation === 'string' && Array.isArray(c.otherFormations) && c.otherFormations.includes(c.formation)) {
        fail('coach', file, '/coach/otherFormations', `repeats the main formation ${c.formation}`)
      }
      list(c.spells).forEach((s, i) => {
        const at = `/coach/spells/${i}`
        oneOf(file, at, s, 'team', 'teamName')
        if (typeof s.team === 'string') {
          if (/^[A-Z]{3}$/.test(s.team)) {
            if (!isCountry(s.team)) fail('country', file, `${at}/team`, `${s.team} is not a country code of the format`)
          } else if (!files.clubs.has(s.team)) {
            fail('dangling-ref', file, `${at}/team`, `club ${s.team} is not in the almanac: name a club the almanac does not hold with teamName`)
          }
        }
        fromTo(file, at, s)
      })
      honours(file, '/coach/honours', c.honours)
    }
  }

  // Clubs.
  for (const [id, c] of files.clubs) {
    if (!isObject(c)) continue
    const file = fileOf('clubs', id)
    const founded = yearOf(c.founded)
    if (founded !== undefined) {
      const years = idYears(id)
      if (!years.includes(founded)) fail('id', file, '', `${id} ${years.length ? `ends in ${years.join(' or ')}` : 'ends in no year'}; a club founded in ${founded} is named <name>-${founded}`)
      if (founded < 1800) fail('date', file, '/founded', `${founded} is before 1800`)
      afterYear(file, '/founded', founded)
    }
    list(c.formerNames).forEach((n, i) => fromTo(file, `/formerNames/${i}`, n))
    const eras = list(c.kits)
    eras.forEach((era, i) => {
      fromTo(file, `/kits/${i}`, era, 'kit')
      for (const which of ['home', 'away', 'third']) {
        const kit = era[which]
        if (isObject(kit) && typeof kit.pattern === 'string' && kit.pattern !== 'plain' && !('patternColour' in kit)) {
          fail('kit', file, `/kits/${i}/${which}`, `has the pattern ${kit.pattern} and no patternColour`)
        }
      }
      for (let j = 0; j < i; j++) {
        const other = eras[j]
        const lo = (e: Doc) => (Number.isInteger(e.from) ? e.from : -Infinity)
        const hi = (e: Doc) => (Number.isInteger(e.to) ? e.to : Infinity)
        if (lo(era) < hi(other) && lo(other) < hi(era)) fail('kit', file, `/kits/${i}`, `overlaps kit era ${j}: eras may share a boundary year and nothing more`)
      }
    })
    trophies(file, '/trophies', c.trophies)
    sources(file, c.sources, 'club', id)
  }

  // Nations.
  for (const [code, n] of files.nations) {
    if (!isObject(n)) continue
    const file = fileOf('nations', code)
    trophies(file, '/trophies', n.trophies)
    sources(file, n.sources, 'nation', code)
  }

  // Areas, in an almanac that declares 1.2 or later; in an older one the schema refuses the fields.
  if (minor !== undefined && minor >= 2) areas(files, manifest, fail)
}

type Fail = (code: RefusalCode, file: string, pointer: string, message: string) => void

/** The manifest's areas differ, a club names one of them, and every club that is a player's main club names one or none does; a club kept out of the game needs none. */
function areas(files: AlmanacFiles, manifest: Doc, fail: Fail) {
  const clubs = [...files.clubs].filter((entry): entry is [string, Doc] => isObject(entry[1]))
  if (!Object.hasOwn(manifest, 'areas')) {
    for (const [id, c] of clubs) if (typeof c.area === 'string') fail('area', fileOf('clubs', id), '/area', 'names an area, and the manifest lists no areas')
    return
  }
  if (!Array.isArray(manifest.areas)) return
  const seen = { id: new Set<string>(), name: new Set<string>() }
  manifest.areas.forEach((area, i) => {
    for (const key of ['id', 'name'] as const) {
      const value = isObject(area) ? area[key] : undefined
      if (typeof value !== 'string') continue
      if (seen[key].has(value)) fail('area', 'manifest.json', `/areas/${i}/${key}`, `repeats the ${key} ${value}`)
      seen[key].add(value)
    }
  })
  // An area without a readable id is the schema's refusal; which clubs meant it cannot be told.
  if (manifest.areas.every((area) => isObject(area) && typeof area.id === 'string')) {
    for (const [id, c] of clubs) {
      if (typeof c.area === 'string' && !seen.id.has(c.area)) fail('area', fileOf('clubs', id), '/area', `${c.area} is not one of the manifest's areas: ${[...seen.id].join(', ')}`)
    }
  }
  const mainIds = new Set([...files.people.values()].map((p) => (isObject(p) && isObject(p.player) ? p.player.mainClub : undefined)))
  const main = clubs.filter(([id, c]) => mainIds.has(id) && c.playable !== false)
  const without = main.filter(([, c]) => !Object.hasOwn(c, 'area'))
  if (without.length === main.length) return
  for (const [id] of without) {
    fail('area', fileOf('clubs', id), '/area', `is absent: ${main.length - without.length} of the ${main.length} clubs that are a player's main club name an area; give one to each of them, or to none`)
  }
}

function linkTo(reference: string, host: RegExp): boolean {
  try {
    const url = new URL(reference)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.pathname.length > 1 && host.test(url.hostname.toLowerCase())
  } catch {
    return false
  }
}

export { REFUSAL_CODES }
