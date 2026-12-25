# The Open Football Almanac format, version 1.2

An almanac is a folder of JSON files that describes a world of football people and clubs: players, coaches and referees, the clubs they played for, and the trophies those clubs and nations won. A game or a tool reads it; Football Reborn builds its world from one. This document defines the files. [The authors' guide](authors-guide.md) explains what Football Reborn does with each field and how to make an almanac play well.

The JSON Schemas in [`schemas/`](../schemas) are the normative definition of each file. This document describes the same rules in prose, plus the rules that span files, which the validator checks in code. Where the two disagree, the schemas win, and the disagreement is a bug to report.

## Layout

```
manifest.json            the almanac's own record
people/<id>.json         one file per person
clubs/<id>.json          one file per club
nations/<CODE>.json      optional: one file per national team with trophies or sources
build/almanac.json       the built file, written by `ofa build` and committed
build/almanac.sqlite     optional, written by `ofa sqlite` on request; not committed
```

The validator reads only these paths. Anything else at the top of the folder, such as a README, a licence or `.git`, belongs to the repository and is ignored. Inside `people/`, `clubs/`, `nations/` and `build/`, any other file or folder is refused (`layout`), and so is a link: an almanac holds plain files only. Each file is UTF-8 JSON of at most 1 MiB; the built file has no such limit.

## Ids

A file's name, without `.json`, is its id, and every reference to a person or a club uses that id.

- An id is written in lowercase a–z, digits and single hyphens, from the Latin spelling of the name: `ansel-morrowby-1931`, `sporting-valdenza-1921`. Accents are dropped and other scripts transliterated.
- A person's id is the name followed by the birth year, which must equal the year of `born`.
- A club's id is the name followed by the founding year, which must equal the year of `founded`. A club with no known founding year has no year in its id.
- When two people or clubs would take the same id, the second takes `-2`, the third `-3`, and so on: `ivo-pellacane-1970` and `ivo-pellacane-1970-2`.
- A name may end in a number: `harbour-1880-1990` is the club Harbour 1880, founded in 1990, and `harbour-1880-1990-2` the second club of that name and year.
- A nation's file is named by its country code in capitals: `nations/ENG.json`.
- Ids are at most 80 characters.

**Ids are stable.** Once an almanac is published, an id never changes, even when a name is corrected: a saved game refers to people and clubs by id. A typo in a name is fixed inside the file; the id keeps it. A person or a club found to be two different people or clubs keeps its id, and the other takes a new one.

## Versioning

`formatVersion` in the manifest is `MAJOR.MINOR`; this document defines 1.2.

- A minor version (1.1, 1.2, …) only adds optional fields and values to lists, so an almanac of an older minor version stays valid as it is. A validator of 1.x reads any 1.y: in an almanac of a newer minor version, it skips a field it does not know and reads a list value it does not know as the fallback the schema names in `x-fallback`, and reports each as a note. A value with no fallback is refused. In an almanac of its own or an older minor version, an unknown field or value is refused.
- A field that a minor version added says so in this document and in the schema's `x-since`; an almanac that holds it declares that version or a later one, or is refused (`unknown-field`).
- Only a major version (2.0) changes or removes what exists, and only a major version needs a migration. `ofa migrate` brings an almanac of an older major version to the current one through a chain of migrations, one per major version, and writes only the files that change. Within 1.x it raises `formatVersion` to the version that added the newest field the almanac holds, and leaves the version of any other almanac as it is. A validator refuses an almanac of another major version whole (`format-version`).
- A field of your own never needs a new version: put it under `extensions`.

### Added in each minor version

| Version | Field |
|---|---|
| 1.1 | `characteristics.mentality` of a coach |
| 1.2 | `areas` of the manifest; `area` and `playable` of a club |

A game or a tool written for an older version ignores a field that came after it: it plays an almanac with `areas` by its clubs' countries, and draws a club with `playable` false like any other.

## manifest.json

| Field | Required | Value |
|---|---|---|
| `formatVersion` | yes | `"1.2"`, or an older version when the almanac holds no field added after it. |
| `kind` | yes | `"almanac"` |
| `name` | yes | The almanac's name, 1–120 characters. |
| `year` | yes | The last year the almanac's data describes, 1850–2200. No date in the almanac may be later, and a season may start in it at the latest. |
| `description` | | Up to 2,000 characters. |
| `license` | | The licence of the data, as an SPDX identifier such as `CC0-1.0` or `CC-BY-4.0`. |
| `authors` | | A list of names. |
| `language` | | The language of the prose fields, as a BCP 47 tag such as `en`; English when absent. |
| `areas` | | The areas the almanac divides its clubs into, 2 to 4; see [Areas](#areas). Since 1.2. |
| `buildExtensions` | | The members of `extensions` the built file keeps, by key: `{ "<key>": ["<member>", …] }`; see [extensions](#extensions). |
| `extensions` | | Anything of your own. |

### Areas

An area is a group of clubs that forms one league. `areas` is a list of 2 to 4 entries, each `{ "id", "name" }`, both required:

- `id` is 1–40 characters, lowercase a–z, digits and single hyphens;
- `name` is the league's name, 1–40 characters, shown as written in every language.

No two areas share an id or a name (`area`). Each club names its area in its own `area`. Either every club that is some player's `mainClub` names one, or none of them does; a club that is no player's main club, or whose `playable` is false, may name one or not. When none does, or the manifest has no `areas`, an application places the clubs by their `country`.

```json
"areas": [{ "id": "north", "name": "Northern League" }, { "id": "south", "name": "Southern League" }]
```

## people/&lt;id&gt;.json

A person is a player, a coach, a referee, or more than one of these: the file holds a profile for each, and at least one (`profile`).

| Field | Required | Value |
|---|---|---|
| `name` | yes | An object: `known` (required), the name the person is known by; optional `given`, `family`, `full` (the full legal name), `native` (in the person's own script) and `nickname`. Each is 1–120 characters. |
| `born` | yes | An ISO 8601 date of any precision: `1931`, `1931-01` or `1931-01-20`. |
| `died` | | The same, not before `born`. |
| `nationality` | yes | A country code (see [Countries](#countries)): the country the person played for, or would have. |
| `otherNationalities` | | A list of further country codes, without repeats and without `nationality`. |
| `appearance` | | See [Appearance](#appearance). |
| `player` | | See [Player](#player). |
| `coach` | | See [Coach](#coach). |
| `referee` | | `{}`: the person refereed. Version 1.0 holds no fields in it. |
| `sources` | | See [Sources](#sources). |
| `extensions` | | Anything of your own. |

### Appearance

Every field is optional; the game draws what is absent.

| Field | Value |
|---|---|
| `height` | Height in centimetres, 120–230. |
| `build` | `slight`, `lean`, `athletic`, `strong` or `heavy`. |
| `hairStyle` | `crop`, `long`, `ponytail`, `curls`, `shaved`, `crest` or `bald`. |
| `hairColour` | `black`, `dark-brown`, `brown`, `blond`, `red`, `grey` or `white`. |
| `beardStyle` | `none`, `stubble`, `moustache`, `goatee` or `full`. |
| `beardColour` | As `hairColour`; not with `beardStyle` `none` (`look`). |
| `skinTone` | `very-light`, `light`, `medium`, `dark` or `very-dark`. |
| `features` | Up to 500 characters of distinctive features, such as a scar or glasses. |

### Player

| Field | Required | Value |
|---|---|---|
| `role` | yes | `goalkeeper`, `defender`, `midfielder` or `forward`. |
| `mainPosition` | yes | One of the 16 positions below. A goalkeeper's main position is `GK`, and only a goalkeeper's is (`position`). |
| `otherPositions` | | A list of `{ "position", "level" }`: a position other than the main one, each once, and a level from 1 to 4. `LIB`, the libero, is allowed here only. |
| `foot` | yes | `right`, `left` or `both`. |
| `stature` | yes | A rating (0–255): how great the player was at their peak. |
| `primeYear` | yes | The year of the player's peak, 14 to 50 years after the birth year (`prime-year`). |
| `mainClub` | yes | The id of the club the player is most linked to; it must be in `clubs/`. |
| `categories` | | An object of up to six ratings, one per category; a category left out is the mean of its ten sub-attributes. |
| `attributes` | yes | The 60 sub-attributes below, ten per category, each a rating. |
| `playingStyle` | | Up to 2,000 characters on how the player played. |
| `careerSummary` | | Up to 2,000 characters on the career. |
| `career` | | A list of [career rows](#career-rows). |
| `nationalTeam` | | A list of [national-team rows](#national-team-rows). |
| `honours` | | A list of [honours](#honours). |
| `awards` | | A list of `{ "name", "season" }`: individual awards such as a player of the year. |

A rating is an integer from 0 to 255 (`rating-range`).

The 16 positions, by line:

| Line | Left | Centre | Right |
|---|---|---|---|
| Goal | | `GK` | |
| Defence | `LDF` | `CDF` | `RDF` |
| Defensive midfield | `LDM` | `CDM` | `RDM` |
| Midfield | `LMF` | `CMF` | `RMF` |
| Attacking midfield | `LAM` | `CAM` | `RAM` |
| Attack | `LFW` | `CFW` | `RFW` |

The 60 sub-attributes, by category:

| Category | Sub-attributes |
|---|---|
| `technical` | `ballControl`, `dribbling`, `finishing`, `longShots`, `shortPassing`, `longPassing`, `crossing`, `heading`, `tackling`, `sliding` |
| `physical` | `pace`, `acceleration`, `agility`, `balance`, `strength`, `stamina`, `elevation`, `reactions`, `flexibility`, `robustness` |
| `mental` | `composure`, `workRate`, `leadership`, `flair`, `determination`, `aggression`, `bravery`, `stability`, `concentration`, `thinkingSpeed` |
| `tactical` | `positioning`, `marking`, `offTheBall`, `anticipation`, `vision`, `decisions`, `communication`, `gameReading`, `tacticalDiscipline`, `gameManagement` |
| `goalkeeping` | `reflexes`, `shotStopping`, `handling`, `parrying`, `aerialCommand`, `oneOnOnes`, `gkPositioning`, `distribution`, `sweeping`, `penaltySaving` |
| `intangibles` | `naturalFitness`, `professionalism`, `versatility`, `adaptability`, `injuryResistance`, `sportsmanship`, `roleLearning`, `consistency`, `ambition`, `bigGameTemperament` |

In `attributes`, each category is an object of its ten sub-attributes, all required: `"attributes": { "technical": { "ballControl": 120, … }, … }`.

### Career rows

One row per season at a club, in the order the seasons ran.

| Field | Required | Value |
|---|---|---|
| `season` | yes | `1998/99` for a season across two years, `1998` for one within a year. The second year follows the first (`season`); the season starts no later than the almanac's year. |
| `club` | one of these two | The id of a club in `clubs/`. |
| `clubName` | | The name of a club the almanac does not hold. A row holds exactly one of `club` and `clubName` (`one-of`). |
| `apps` | | League appearances, 0–10,000. |
| `goals` | | League goals. |
| `conceded` | | Goals conceded, for a goalkeeper. |
| `loan` | | `true` when the player was on loan. |
| `comeback` | | `true` for a season after the player had retired and came back. |

A row with no figures says that the player was at the club that season.

### National-team rows

| Field | Required | Value |
|---|---|---|
| `team` | one of these two | A country code. |
| `teamName` | | The name of a team with no code, such as a regional or a historic select side. A row holds exactly one of `team` and `teamName`. |
| `squad` | | The squad when it is not the senior team, such as `U21` or `Olympic`. |
| `from` | yes | The first year. |
| `to` | | The last year; absent while the player still plays for the team. Not before `from`. |
| `caps`, `goals`, `conceded` | | Counts over those years. |

A row may cover a whole spell or a single year (`from` equal to `to`).

### Honours

A team trophy the person won: `{ "team", "competition", "season" }`. `team` is a club's id or a country code, and the team's file must list the same competition and season among its `trophies` (`honour`); for a country code that file is `nations/<CODE>.json`. So a trophy is written once, on its team, and each person who won it points to it.

### Coach

| Field | Required | Value |
|---|---|---|
| `stature` | yes | A rating (0–255): how great the coach was at their peak. |
| `formation` | | The coach's preferred formation, one of the 25 below. |
| `otherFormations` | | Further formations the coach used, without repeats and without `formation`. |
| `characteristics` | | `tempo`, `width`, `pressing`, `lineHeight`, `passingStyle` and `mentality` from 1 to 5 (`mentality` 1 very defensive, 3 the middle, 5 very attacking; 1.1); `discipline`, `reading`, `developing` and `motivating` from −2 to +2. Each is optional. |
| `spells` | | A list of `{ "team" or "teamName", "from", "to", "caretaker" }`: `team` is a club's id or a country code, `teamName` the name of a team the almanac does not hold; `caretaker` is `true` for an interim spell. |
| `honours` | | A list of [honours](#honours) won as coach. |

The 25 formations: `4-4-2`, `4-3-3`, `4-2-3-1`, `4-1-2-1-2`, `3-5-2`, `5-3-2`, `4-4-1-1`, `4-1-4-1`, `4-5-1`, `4-3-1-2`, `4-3-2-1`, `4-2-2-2`, `4-6-0`, `3-4-3`, `3-4-2-1`, `3-4-1-2`, `3-3-1-3`, `5-4-1`, `2-3-5`, `3-2-2-3`, `2-3-2-3`, `4-2-4`, `1-3-3-3`, `1-3-3-1-2`, `1-2-5-2`.

## clubs/&lt;id&gt;.json

| Field | Required | Value |
|---|---|---|
| `name` | yes | The name the club is known by. |
| `fullName` | | The full name. |
| `shortName` | | 2–4 capital letters or digits, as on a scoreboard. |
| `country` | yes | A country code. |
| `area` | | The id of one of the manifest's [areas](#areas) (`area`). Since 1.2. |
| `playable` | | `false` keeps the club in careers and honours and out of every world, also when it is a player's `mainClub`; `true` when absent. Since 1.2. |
| `founded` | | An ISO 8601 date of any precision, no later than the almanac's year. |
| `formerNames` | | A list of `{ "name", "from", "to" }`. |
| `colours` | | `{ "primary", "secondary" }`, each `#rrggbb` in lower case (`colour`); `primary` is required. |
| `crest` | | `{ "partition", "charge" }`, for a crest drawn the game's way; see below. |
| `kits` | | A list of kit eras; see below. |
| `trophies` | | A list of `{ "competition", "season" }`, each once (`duplicate`). |
| `sources` | | See [Sources](#sources). |
| `extensions` | | Anything of your own. |

**Kits.** A kit era is `{ "from", "to", "home", "away", "third" }`: `home` is required, `from` and `to` are years and either may be absent for an open end. Eras may share a boundary year and must not otherwise overlap (`kit`). A kit is `{ "shirt", "pattern", "patternColour", "trim", "shorts", "socks", "description" }`: `shirt`, `shorts` and `socks` are required colours; `pattern` is `plain`, `stripes`, `hoops` or `halves`, plain when absent, and a pattern other than plain needs `patternColour`; `trim` is the colour of collar and cuffs; `description` is up to 120 characters.

**Crest.** `partition` divides the shield: `plain`, `per-pale`, `per-fess`, `per-bend`, `per-bend-sinister`, `per-saltire`, `per-chevron`, `quarterly`, `chief` or `bordure`. `charge` is the figure on it, one of 40: `aquila`, `falco`, `corvus`, `noctua`, `cygnus`, `gallus`, `leo`, `lupa`, `ursus`, `taurus`, `equus`, `cervus`, `aper`, `draco`, `serpens`, `delphinus`, `piscis`, `apis`, `stella`, `luna`, `sol`, `fulmen`, `flamma`, `corona`, `gladius`, `hasta`, `ancora`, `clavis`, `rota`, `navis`, `turris`, `porta`, `pons`, `mons`, `fons`, `arbor`, `quercus`, `lilium`, `rosa`, `spica`. The crest is drawn in the club's colours.

## nations/&lt;CODE&gt;.json

Optional; needed for a national team that holds trophies a person's honours point to.

| Field | Value |
|---|---|
| `trophies` | A list of `{ "competition", "season" }`, each once. |
| `sources` | See [Sources](#sources). |
| `extensions` | Anything of your own. |

## Sources

`sources` is a list of `{ "type", "reference", "note" }` saying where the facts of a person, a club or a nation come from. It is the only place that holds an identifier or a link.

| `type` | `reference` |
|---|---|
| `wikidata` | A Wikidata QID such as `Q12345`. A person or a club holds at most one, and no two people, or two clubs, share one (`duplicate-qid`). |
| `wikipedia` | A link to a Wikipedia page. |
| `transfermarkt` | A link to a Transfermarkt page. |
| `other` | Any reference up to 500 characters: a book and page, a link, an archive. |

`note` is up to 500 characters. A reader of an older 1.x reads a type it does not know as `other`.

## extensions

The manifest, a person, a club and a nation each take an `extensions` object for what an author or an application keeps beyond the standard: provenance, notes, the fields of an editor, the values an application needs of its own.

- Each application keeps its data under a key of its own at the top of `extensions`, such as its name: `{ "extensions": { "myGame": { "badge": "gold" } } }`. Two applications never share a key.
- The validator checks nothing inside `extensions`.
- An application reads only its own key, never another application's.
- An application that reads a key documents it on a page of its own; the standard describes no application's fields. Football Reborn's page, `docs/almanac-extensions.md` in the game's repository, is one example.
- The built file leaves `extensions` out, except the members the manifest's `buildExtensions` names: `"buildExtensions": { "myGame": ["badge"] }` keeps `badge` of `extensions.myGame` from every file that holds it (see [the built file](#the-built-file-and-its-fingerprint)).

## Canonical form

`ofa format` writes every file in one canonical form, and every command that writes uses the same writer, so the same content always gives the same bytes and a save that changes nothing writes nothing.

- Keys follow the order the schema lists them; keys it does not list, such as those under `extensions`, follow in Unicode code point order.
- Two spaces of indent and a final newline. An object or a list whose members are all plain values goes on one line when the line fits in 120 characters.
- Lists keep their order. Strings are written as they are, with only the escapes JSON requires.

## The built file and its fingerprint

`ofa build` writes `build/almanac.json`: the whole almanac in one file, which is what an application downloads. Football Reborn downloads the committed file at the commit of the repository's latest published release, so the file is committed with each release and never attached to it ([authors' guide](authors-guide.md#publishing-a-version)). It holds `formatVersion`, `fingerprint`, and `manifest`, `people`, `clubs` and `nations`, the last three as objects keyed by id, each file without its `extensions`. Its schema is [`schemas/built.schema.json`](../schemas/built.schema.json).

When the manifest's `buildExtensions` names members that some file holds, the built file ends with an `extensions` object of those members alone: by key, then `manifest` with each member's value, and `people`, `clubs` and `nations` with each member's values by id. An application finds its values under its own key:

```json
"extensions": {
  "myGame": {
    "people": { "badge": { "ansel-morrowby-1931": "gold", "kofi-ambrell-1992": "silver" } },
    "clubs": { "motto": { "greywater-town": "Ever onward" } }
  }
}
```

A member's name is written once for the almanac rather than once a file, which keeps the built file small. A member the manifest does not name changes the fingerprint and nothing else in the built file.

The fingerprint is `sha256:` followed by the SHA-256, in hexadecimal, of one line per almanac file, in code point order of the paths: the SHA-256 of the file's canonical text, a space, the path, and a newline. It depends on the files' content and not on their layout.

`ofa validate` rebuilds the file in memory and compares it byte for byte with the committed one: an absent file is refused with `build-missing`, a different one with `fingerprint`. Commit the built file with the change that produced it.

A game records the almanac's repository, commit and version in a saved game, so the save reopens on the almanac it was played with, whatever the almanac's later commits change.

## The validator

```
node src/cli.ts validate <folder>   check the almanac and report its size
node src/cli.ts build <folder>      write build/almanac.json
node src/cli.ts format <folder>     rewrite every file in the canonical form
node src/cli.ts sqlite <folder>     write build/almanac.sqlite (--out <file> to choose)
node src/cli.ts migrate <folder>    bring an almanac to 1.x, at the version its fields need, and rebuild
```

`migrate` raises `formatVersion` when the almanac holds a field of a newer 1.y than it declares. It also moves three fields that the drafts of 1.0 held at the top of a file, and that left the format before it was published: a person's `dnaCode` and a club's `cloneName` and `cloneShortName`. They belong to Football Reborn, so they go to its key, `extensions.footballReborn`, and the manifest's `buildExtensions` names them, so the built file carries them as before. In a folder with nothing to raise or move, `migrate` changes nothing. It writes the files it changes in the canonical form and rebuilds `build/almanac.json` when it wrote a file.

Node.js 22.18 or later runs it with no dependency. Each command refuses to write anything for a refused almanac, and `--json` gives a machine-readable result. The exit status is 0 when the almanac passes, 1 when it is refused, 2 on a usage error.

`validate` also reports the size of the almanac: its players per role, those among them the game draws (a stature of 128, 4 stars, or more), and for each world size of Football Reborn (2, 3 or 4 leagues of 20 clubs, each with or without a second division of 20 more) whether the almanac fills it alone, or how many players and clubs the game generates. A club with `playable` false is not counted toward any world. When the clubs name the almanac's own areas, the report counts, in each area, the clubs that are some player's main club; each league needs 20 of them, or 43 with a second division (the 40 that play and the 3 that enter at the end of a season), and a world has at most as many leagues as the almanac has areas. It refuses no almanac for its size; the guide explains the arithmetic.

### In a browser

The package's entry `open-football-almanac/browser` runs the same checks, writer and build on an almanac held in memory, given as a map of path to text or bytes. It uses no module of Node.js.

```ts
import { buildAlmanac, validateAlmanac } from 'open-football-almanac/browser'

const files = new Map([['manifest.json', '…'], ['clubs/greywater-town.json', '…']])
const { refusals, sizes } = validateAlmanac(files)
const { text } = buildAlmanac(files) // the text of build/almanac.json, absent when the almanac is refused
```

### Refusal codes

Each refusal names a code, the file, the place in the file as a JSON Pointer, and what is wrong.

| Code | Meaning |
|---|---|
| `not-json` | A file is not UTF-8 JSON. |
| `too-large` | A file is over 1 MiB. |
| `layout` | The folder holds something the format does not: a stray file or folder, a link, or no manifest.json. |
| `id` | A file name is not a valid id, or a person's id does not end in the birth year, or a club's in the founding year. |
| `format-version` | `formatVersion` is malformed, or names a major version this validator does not read. |
| `kind` | `kind` is not `almanac`. |
| `missing-field` | A required field is absent or empty. |
| `unknown-field` | A field the format does not define; anything of your own goes under `extensions`. |
| `type` | A value has the wrong JSON type, or a count is out of its range. |
| `enum` | A value is not on the format's list for its field. |
| `rating-range` | A rating is not an integer from 0 to 255. |
| `country` | A country is not one of the format's codes. |
| `date` | A date or year is malformed, impossible, in the wrong order, or after the almanac's year. |
| `season` | A season is not written as 1998 or 1998/99. |
| `colour` | A colour is not written as `#rrggbb` in lower case. |
| `position` | A position is off the list, repeats the main position or another, or a goalkeeper's role and position disagree. |
| `look` | The appearance block is out of range or contradicts itself. |
| `kit` | A kit era ends before it starts, overlaps another, or a patterned kit has no pattern colour. |
| `coach` | A coach's formation or characteristic is off the list or out of range, or a formation repeats. |
| `source` | A source has a type off the list, a reference its type does not take, or a person or club holds two Wikidata rows. |
| `duplicate-qid` | Two people, or two clubs, hold the same Wikidata QID. |
| `dangling-ref` | A reference names a club, nation or team the almanac does not hold. |
| `honour` | An honour names a trophy its team's file does not list. |
| `duplicate` | A list repeats an item: a nationality, or a trophy of the same competition and season. |
| `profile` | A person holds no player, coach or referee profile. |
| `prime-year` | A prime year is not between 14 and 50 years after the birth year. |
| `too-long` | A text, a name or a list is longer than the format allows. |
| `one-of` | A row holds both, or neither, of two fields that exclude each other. |
| `area` | The manifest's areas are fewer than two, an area's id is malformed, two areas share an id or a name, a club's area is not one of them, or only some of the players' main clubs name one. |
| `build-missing` | `build/almanac.json` is absent. |
| `fingerprint` | `build/almanac.json` does not match the almanac's files: run `ofa build`. |

## Countries

A country is a FIFA trigram. The list adds the four home nations, which FIFA lists apart, and the codes of historic teams, so a player of the 1950s keeps the country they played for. A reader of an older 1.x keeps a code it does not know as written.

### UEFA

| Code | Country |
|---|---|
| `ALB` | Albania |
| `AND` | Andorra |
| `ARM` | Armenia |
| `AUT` | Austria |
| `AZE` | Azerbaijan |
| `BLR` | Belarus |
| `BEL` | Belgium |
| `BIH` | Bosnia and Herzegovina |
| `BUL` | Bulgaria |
| `CRO` | Croatia |
| `CYP` | Cyprus |
| `CZE` | Czechia |
| `DEN` | Denmark |
| `ENG` | England |
| `EST` | Estonia |
| `FRO` | Faroe Islands |
| `FIN` | Finland |
| `FRA` | France |
| `GEO` | Georgia |
| `GER` | Germany |
| `GIB` | Gibraltar |
| `GRE` | Greece |
| `HUN` | Hungary |
| `ISL` | Iceland |
| `ISR` | Israel |
| `ITA` | Italy |
| `KAZ` | Kazakhstan |
| `KVX` | Kosovo |
| `LVA` | Latvia |
| `LIE` | Liechtenstein |
| `LTU` | Lithuania |
| `LUX` | Luxembourg |
| `MLT` | Malta |
| `MDA` | Moldova |
| `MNE` | Montenegro |
| `NED` | Netherlands |
| `MKD` | North Macedonia |
| `NIR` | Northern Ireland |
| `NOR` | Norway |
| `POL` | Poland |
| `POR` | Portugal |
| `IRL` | Republic of Ireland |
| `ROU` | Romania |
| `RUS` | Russia |
| `SMR` | San Marino |
| `SCO` | Scotland |
| `SRB` | Serbia |
| `SVK` | Slovakia |
| `SVN` | Slovenia |
| `ESP` | Spain |
| `SWE` | Sweden |
| `SUI` | Switzerland |
| `TUR` | Türkiye |
| `UKR` | Ukraine |
| `WAL` | Wales |

### CONMEBOL

| Code | Country |
|---|---|
| `ARG` | Argentina |
| `BOL` | Bolivia |
| `BRA` | Brazil |
| `CHI` | Chile |
| `COL` | Colombia |
| `ECU` | Ecuador |
| `PAR` | Paraguay |
| `PER` | Peru |
| `URU` | Uruguay |
| `VEN` | Venezuela |

### CONCACAF

| Code | Country |
|---|---|
| `AIA` | Anguilla |
| `ATG` | Antigua and Barbuda |
| `ARU` | Aruba |
| `BAH` | Bahamas |
| `BRB` | Barbados |
| `BLZ` | Belize |
| `BER` | Bermuda |
| `VGB` | British Virgin Islands |
| `CAN` | Canada |
| `CAY` | Cayman Islands |
| `CRC` | Costa Rica |
| `CUB` | Cuba |
| `CUW` | Curaçao |
| `DMA` | Dominica |
| `DOM` | Dominican Republic |
| `SLV` | El Salvador |
| `GRN` | Grenada |
| `GUA` | Guatemala |
| `GUY` | Guyana |
| `HAI` | Haiti |
| `HON` | Honduras |
| `JAM` | Jamaica |
| `MEX` | Mexico |
| `MSR` | Montserrat |
| `NCA` | Nicaragua |
| `PAN` | Panama |
| `PUR` | Puerto Rico |
| `SKN` | Saint Kitts and Nevis |
| `LCA` | Saint Lucia |
| `VIN` | Saint Vincent and the Grenadines |
| `SUR` | Suriname |
| `TRI` | Trinidad and Tobago |
| `TCA` | Turks and Caicos Islands |
| `USA` | United States |
| `VIR` | US Virgin Islands |

### CAF

| Code | Country |
|---|---|
| `ALG` | Algeria |
| `ANG` | Angola |
| `BEN` | Benin |
| `BOT` | Botswana |
| `BFA` | Burkina Faso |
| `BDI` | Burundi |
| `CPV` | Cape Verde |
| `CMR` | Cameroon |
| `CTA` | Central African Republic |
| `CHA` | Chad |
| `COM` | Comoros |
| `CGO` | Congo |
| `COD` | DR Congo |
| `DJI` | Djibouti |
| `EGY` | Egypt |
| `EQG` | Equatorial Guinea |
| `ERI` | Eritrea |
| `SWZ` | Eswatini |
| `ETH` | Ethiopia |
| `GAB` | Gabon |
| `GAM` | Gambia |
| `GHA` | Ghana |
| `GUI` | Guinea |
| `GNB` | Guinea-Bissau |
| `CIV` | Côte d'Ivoire |
| `KEN` | Kenya |
| `LES` | Lesotho |
| `LBR` | Liberia |
| `LBY` | Libya |
| `MAD` | Madagascar |
| `MWI` | Malawi |
| `MLI` | Mali |
| `MTN` | Mauritania |
| `MRI` | Mauritius |
| `MAR` | Morocco |
| `MOZ` | Mozambique |
| `NAM` | Namibia |
| `NIG` | Niger |
| `NGA` | Nigeria |
| `RWA` | Rwanda |
| `STP` | São Tomé and Príncipe |
| `SEN` | Senegal |
| `SEY` | Seychelles |
| `SLE` | Sierra Leone |
| `SOM` | Somalia |
| `RSA` | South Africa |
| `SSD` | South Sudan |
| `SDN` | Sudan |
| `TAN` | Tanzania |
| `TOG` | Togo |
| `TUN` | Tunisia |
| `UGA` | Uganda |
| `ZAM` | Zambia |
| `ZIM` | Zimbabwe |

### AFC

| Code | Country |
|---|---|
| `AFG` | Afghanistan |
| `AUS` | Australia |
| `BHR` | Bahrain |
| `BAN` | Bangladesh |
| `BHU` | Bhutan |
| `BRU` | Brunei |
| `CAM` | Cambodia |
| `CHN` | China |
| `TPE` | Chinese Taipei |
| `GUM` | Guam |
| `HKG` | Hong Kong |
| `IND` | India |
| `IDN` | Indonesia |
| `IRN` | Iran |
| `IRQ` | Iraq |
| `JPN` | Japan |
| `JOR` | Jordan |
| `KOR` | South Korea |
| `PRK` | North Korea |
| `KUW` | Kuwait |
| `KGZ` | Kyrgyzstan |
| `LAO` | Laos |
| `LBN` | Lebanon |
| `MAC` | Macau |
| `MAS` | Malaysia |
| `MDV` | Maldives |
| `MNG` | Mongolia |
| `MYA` | Myanmar |
| `NEP` | Nepal |
| `OMA` | Oman |
| `PAK` | Pakistan |
| `PLE` | Palestine |
| `PHI` | Philippines |
| `QAT` | Qatar |
| `KSA` | Saudi Arabia |
| `SGP` | Singapore |
| `SRI` | Sri Lanka |
| `SYR` | Syria |
| `TJK` | Tajikistan |
| `THA` | Thailand |
| `TLS` | Timor-Leste |
| `TKM` | Turkmenistan |
| `UAE` | United Arab Emirates |
| `UZB` | Uzbekistan |
| `VIE` | Vietnam |
| `YEM` | Yemen |

### OFC

| Code | Country |
|---|---|
| `ASA` | American Samoa |
| `COK` | Cook Islands |
| `FIJ` | Fiji |
| `NCL` | New Caledonia |
| `NZL` | New Zealand |
| `PNG` | Papua New Guinea |
| `SAM` | Samoa |
| `SOL` | Solomon Islands |
| `TAH` | Tahiti |
| `TGA` | Tonga |
| `VAN` | Vanuatu |

### Historic and other

| Code | Country |
|---|---|
| `URS` | Soviet Union |
| `YUG` | Yugoslavia |
| `TCH` | Czechoslovakia |
| `GDR` | East Germany |
| `FRG` | West Germany |
| `SCG` | Serbia and Montenegro |
| `CIS` | Commonwealth of Independent States |
| `ZAI` | Zaire |
| `ANT` | Netherlands Antilles |
| `DEI` | Dutch East Indies |
| `SAA` | Saarland |
| `MON` | Monaco |
