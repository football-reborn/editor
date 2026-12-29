import test from 'node:test'
import assert from 'node:assert/strict'

import { REFUSAL_CODES } from '../vendor/open-football-almanac/src/codes.ts'
import type { Refusal, SizeReport, WorldSize } from '../src/core/format.ts'
import type { Heads } from '../src/core/types.ts'
import { en } from '../src/i18n/en.ts'
import { t } from '../src/i18n/t.ts'
import {
  UnsavedError,
  checkStale,
  checkTabText,
  currentCheck,
  filterRefusals,
  progressText,
  refusalCounts,
  refusalPlace,
  refusalTitle,
  runCheck,
  sizeSummary,
  useChecks,
} from '../src/stores/checks.ts'
import { onFlush } from '../src/stores/draft.ts'
import type { CheckResult } from '../src/worker/client.ts'

const result = (revision: number, total = 0): CheckResult => ({
  revision,
  refusals: [],
  total,
  notes: [],
  sizes: {
    players: { goalkeeper: 0, defender: 0, midfielder: 0, forward: 0 },
    drawn: { goalkeeper: 0, defender: 0, midfielder: 0, forward: 0 },
    coaches: 0,
    referees: 0,
    clubs: 0,
    playableClubs: 0,
    sizes: [],
  },
  version: '1.2',
})

test('every refusal code has its title in the catalogue', () => {
  for (const code of Object.keys(REFUSAL_CODES)) {
    assert.equal(Object.hasOwn(en, `issue.${code}`), true, code)
  }
  assert.equal(refusalTitle('missing-field'), t('issue.missing-field'))
})

test('the tab badge is OK, the number of problems, or nothing for unknown and old results', () => {
  assert.equal(checkTabText(null, 1), '')
  assert.equal(checkTabText(result(1, 0), 1), 'OK')
  assert.equal(checkTabText(result(1, 3), 1), '3')
  assert.equal(checkTabText(result(1, 1200), 1), '99+')
  assert.equal(checkTabText(result(1, 0), 2), '')
  assert.equal(checkStale(null, 1), true)
  assert.equal(checkStale(result(1), 1), false)
  assert.equal(checkStale(result(1), 2), true)
  assert.equal(currentCheck({ k: result(2, 1) }, 'k', 2)?.total, 1)
  assert.equal(currentCheck({ k: result(1, 1) }, 'k', 2), null)
  assert.equal(currentCheck({}, 'k', 2), null)
})

test('refusals group by code and filter by code', () => {
  const list: Refusal[] = [
    { code: 'missing-field', file: 'people/a-1990.json', pointer: '/name', message: 'is missing' },
    { code: 'missing-field', file: 'clubs/b-1900.json', pointer: '/name', message: 'is missing' },
    { code: 'date', file: 'manifest.json', pointer: '/year', message: 'is bad' },
  ]
  const counts = refusalCounts(list)
  assert.deepEqual(counts, [
    { code: 'missing-field', count: 2 },
    { code: 'date', count: 1 },
  ])
  assert.equal(filterRefusals(list, '').length, 3)
  assert.deepEqual(filterRefusals(list, 'date').map((r) => r.file), ['manifest.json'])
  assert.equal(filterRefusals(list, 'nope').length, 0)
})

test('a refusal opens its record at the pointer, or the Almanac tab for the manifest', () => {
  const heads: Heads = {
    people: [{
      id: 'a-1990', name: 'A Person', born: 1990, nationality: 'ENG', role: null, position: null, stature: null,
      coach: false, referee: false, mainClub: null, teams: [],
    }],
    clubs: [{
      id: 'b-1900', name: 'B Club', country: 'ENG', founded: 1900, area: null, playable: true, primary: null, secondary: null,
    }],
    nations: [{ id: 'ENG', trophies: 0 }],
  }
  assert.deepEqual(refusalPlace('people/a-1990.json', '/name/known', heads, 'Manifest'), {
    name: 'A Person', screen: 'record', folder: 'people', id: 'a-1990', at: '/name/known',
  })
  assert.equal(refusalPlace('clubs/b-1900.json', '/kits/0', heads, 'Manifest').name, 'B Club')
  assert.deepEqual(refusalPlace('nations/ENG.json', '', heads, 'Manifest'), {
    name: 'ENG', screen: 'record', folder: 'nations', id: 'ENG', at: '',
  })
  assert.deepEqual(refusalPlace('manifest.json', '/year', heads, 'Manifest'), {
    name: 'Manifest', screen: 'almanac', folder: null, id: null, at: '/year',
  })
  assert.deepEqual(refusalPlace('manifest.json', '/year', heads, null), {
    name: 'Details', screen: 'almanac', folder: null, id: null, at: '/year',
  })
  assert.equal(refusalPlace('README.md', '', heads, 'Manifest').screen, null)
})

test('progress lines name the stage', () => {
  assert.equal(progressText(null), t('progress.working'))
  assert.equal(progressText({ stage: 'reading', done: 0, total: null }), t('progress.reading'))
  assert.equal(progressText({ stage: 'writing', done: 1, total: 1 }), t('progress.writing'))
  assert.equal(progressText({ stage: 'checking', done: 0, total: 1 }), t('progress.checking'))
  assert.equal(progressText({ stage: 'saving', done: 3200, total: 12790 }), 'Saving 3,200 of 12,790')
})

test('a world size is filled by the bank or names the players and clubs the game adds', () => {
  const need = { goalkeeper: 10, defender: 10, midfielder: 10, forward: 10 }
  const full = { goalkeeper: 10, defender: 10, midfielder: 10, forward: 10 }
  const report = (drawn: typeof need, over: Partial<SizeReport> = {}): SizeReport => ({
    players: need, drawn, coaches: 0, referees: 0, clubs: 0, playableClubs: 0, sizes: [], ...over,
  })
  const size = (over: Partial<WorldSize> = {}): WorldSize => ({
    leagues: 2, secondDivision: false, clubs: 40, need,
    fillsPlayers: false, fillsClubs: false, missingClubs: 0, missingLeagues: 0, fillsAlone: false, ...over,
  })
  assert.equal(sizeSummary(size({ fillsAlone: true }), report(full)), t('check.size.fills'))
  assert.equal(sizeSummary(size(), report({ goalkeeper: 9, defender: 8, midfielder: 7, forward: 6 })),
    t('check.size.adds', { parts: '10 players' }))
  assert.equal(sizeSummary(size({ missingClubs: 1 }), report(full)), t('check.size.adds', { parts: '1 club' }))
  assert.equal(sizeSummary(size({ missingClubs: 2 }), report({ ...full, goalkeeper: 9 })),
    t('check.size.adds', { parts: '1 player and 2 clubs' }))
  const areas = [{ id: 'north', name: 'Northern League', clubs: 20 }]
  assert.equal(sizeSummary(size({ missingLeagues: 1, fillsClubs: false }), report(full, { areas })),
    t('check.size.areas', { n: '1' }))
})

test('the check store keeps the last result and runCheck stops when a draft could not be written', async () => {
  useChecks.getState().setResult('k', result(2, 1))
  assert.equal(useChecks.getState().results.k?.total, 1)
  useChecks.getState().clear('k')
  assert.equal(useChecks.getState().results.k, undefined)

  const off = onFlush(async () => false)
  try {
    await assert.rejects(runCheck('k'), (err: unknown) => err instanceof UnsavedError && err.code === 'unsaved')
  } finally {
    off()
  }
})
