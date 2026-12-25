// Every refusal the validator can report, with what it means. docs/format.md lists the same codes, and a test checks that
// each one has a fixture that triggers it.

export const REFUSAL_CODES = {
  'not-json': 'A file is not UTF-8 JSON.',
  'too-large': 'A file is over 1 MiB.',
  layout: 'The folder holds something the format does not: a stray file or folder, a link, or no manifest.json.',
  id: 'A file name is not a valid id, or a person\'s id does not end in the birth year, or a club\'s in the founding year.',
  'format-version': 'formatVersion is malformed, or names a major version this validator does not read.',
  kind: 'kind is not "almanac".',
  'missing-field': 'A required field is absent or empty.',
  'unknown-field': 'A field the format does not define; anything of your own goes under extensions.',
  type: 'A value has the wrong JSON type, or a count is out of its range.',
  enum: 'A value is not on the format\'s list for its field.',
  'rating-range': 'A rating is not an integer from 0 to 255.',
  country: 'A country is not one of the format\'s codes.',
  date: 'A date or year is malformed, impossible, in the wrong order, or after the almanac\'s year.',
  season: 'A season is not written as 1998 or 1998/99.',
  colour: 'A colour is not written as #rrggbb in lower case.',
  position: 'A position is off the list, repeats the main position or another, or a goalkeeper\'s role and position disagree.',
  look: 'The appearance block is out of range or contradicts itself.',
  kit: 'A kit era ends before it starts, overlaps another, or a patterned kit has no pattern colour.',
  coach: 'A coach\'s formation or characteristic is off the list or out of range, or a formation repeats.',
  source: 'A source has a type off the list, a reference its type does not take, or a person or club holds two Wikidata rows.',
  'duplicate-qid': 'Two people, or two clubs, hold the same Wikidata QID.',
  'dangling-ref': 'A reference names a club, nation or team the almanac does not hold.',
  honour: 'An honour names a trophy its team\'s file does not list.',
  duplicate: 'A list repeats an item: a nationality, or a trophy of the same competition and season.',
  profile: 'A person holds no player, coach or referee profile.',
  'prime-year': 'A prime year is not between 14 and 50 years after the birth year.',
  'too-long': 'A text, a name or a list is longer than the format allows.',
  'one-of': 'A row holds both, or neither, of two fields that exclude each other.',
  area: 'The manifest\'s areas are fewer than two, an area\'s id is malformed, two areas share an id or a name, a club\'s area is not one of them, or only some of the players\' main clubs name one.',
  'build-missing': 'build/almanac.json is absent.',
  fingerprint: 'build/almanac.json does not match the almanac\'s files: run `ofa build`.',
} as const

export type RefusalCode = keyof typeof REFUSAL_CODES

/** One thing wrong with an almanac: its code, the file (relative to the almanac's folder), where in it, and what. */
export interface Refusal { code: RefusalCode; file: string; pointer: string; message: string }
/** Something a reader of this version skipped or read as a fallback, in an almanac of a newer minor version. */
export interface Note { file: string; pointer: string; message: string }

export const isRefusalCode = (code: string): code is RefusalCode => code in REFUSAL_CODES
