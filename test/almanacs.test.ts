import test from 'node:test'
import assert from 'node:assert/strict'

import { checkContent } from '../src/core/export.ts'
import type { Doc, Heads, Skipped } from '../src/core/types.ts'
import {
  emptyContent, errorCode, exportState, newManifest, renameInHeads, skippedPage, withDoc, withMany, withoutDoc,
} from '../src/stores/almanacs.ts'

function heads(): Heads {
  return {
    people: [{
      id: 'p-one-1990', name: 'P One', born: 1990, nationality: 'ENG', role: null, position: null, stature: null,
      coach: false, referee: false, mainClub: 'club-one-1900', teams: ['club-one-1900'],
    }],
    clubs: [{ id: 'club-one-1900', name: 'Club One', country: 'ENG', founded: 1900, area: null, playable: true, primary: null, secondary: null }],
    nations: [{ id: 'ENG', trophies: 1 }],
  }
}

test('withDoc replaces or adds a head and withoutDoc removes one', () => {
  const base = heads()
  const updated = withDoc(base, 'people', 'p-one-1990', { name: { known: 'P Renamed' }, born: '1990-01-02' })
  assert.equal(updated.people.length, 1)
  assert.equal(updated.people[0]!.name, 'P Renamed')
  assert.equal(base.people[0]!.name, 'P One')
  const added = withDoc(updated, 'clubs', 'club-two-2000', { name: 'Club Two', country: 'ITA' })
  assert.deepEqual(added.clubs.map((c) => c.id), ['club-one-1900', 'club-two-2000'])
  const removed = withoutDoc(added, 'clubs', 'club-one-1900')
  assert.deepEqual(removed.clubs.map((c) => c.id), ['club-two-2000'])
  const more = withMany(base, [
    { folder: 'nations', id: 'ITA', doc: { trophies: [] } },
    { folder: 'people', id: 'p-one-1990', doc: { name: { known: 'P Again' } } },
  ])
  assert.deepEqual(more.nations.map((n) => n.id), ['ENG', 'ITA'])
  assert.equal(more.people[0]!.name, 'P Again')
})

test('renameInHeads moves a club and the people that refer to it, and moves a person or nation head', () => {
  const renamed = renameInHeads(heads(), 'clubs', 'club-one-1900', 'club-new-1900')
  assert.equal(renamed.clubs[0]!.id, 'club-new-1900')
  assert.equal(renamed.people[0]!.mainClub, 'club-new-1900')
  assert.deepEqual(renamed.people[0]!.teams, ['club-new-1900'])
  const person = renameInHeads(heads(), 'people', 'p-one-1990', 'p-two-1990')
  assert.equal(person.people[0]!.id, 'p-two-1990')
  const nation = renameInHeads(heads(), 'nations', 'ENG', 'GBR')
  assert.equal(nation.nations[0]!.id, 'GBR')
})

test('newManifest keeps the format fields and only the filled manifest fields', () => {
  const full = newManifest({
    name: '  Made Up Almanac  ', description: 'A description', year: 2026, licence: 'CC0-1.0',
    authors: 'First Author\n\n  Second Author  \n', language: 'en',
  })
  assert.deepEqual(full, {
    formatVersion: '1.1', kind: 'almanac', name: 'Made Up Almanac', description: 'A description', year: 2026,
    license: 'CC0-1.0', authors: ['First Author', 'Second Author'], language: 'en',
  })
  const minimal = newManifest({ name: 'Minimal', description: ' ', year: 2026, licence: '', authors: '\n', language: ' ' })
  assert.deepEqual(minimal, { formatVersion: '1.1', kind: 'almanac', name: 'Minimal', year: 2026 })
  const content = emptyContent(minimal)
  assert.deepEqual(checkContent(emptyContent(full)).refusals, [])
  assert.deepEqual(checkContent(content).refusals, [])
  assert.equal(content.manifest.name, 'Minimal')
  assert.equal(content.people.size, 0)
  assert.equal(content.clubs.size, 0)
  assert.equal(content.nations.size, 0)
  assert.equal(content.extras.size, 0)
})

test('exportState tells untouched, never exported with changes, changed and clean', () => {
  assert.equal(exportState({ revision: 1, exported: null }), 'clean')
  assert.equal(exportState({ revision: 2, exported: null }), 'none')
  assert.equal(exportState({ revision: 3, exported: { revision: 2, at: 10 } }), 'changed')
  assert.equal(exportState({ revision: 2, exported: { revision: 2, at: 10 } }), 'clean')
})

test('errorCode reads a code and skippedPage shows the first 200 with the total', () => {
  assert.equal(errorCode({ code: 'not-zip' }), 'not-zip')
  assert.equal(errorCode(new Error('x')), 'failed')
  const rows: Skipped[] = Array.from({ length: 201 }, (_, i) => ({ path: `file-${i}.json`, reason: 'layout' as const }))
  const page = skippedPage(rows)
  assert.equal(page.rows.length, 200)
  assert.equal(page.total, 201)
  assert.equal(page.more, true)
  const small = skippedPage(rows.slice(0, 2))
  assert.equal(small.rows.length, 2)
  assert.equal(small.more, false)
})

test('the manifest is a plain document', () => {
  const manifest: Doc = newManifest({ name: 'X', description: '', year: 2026, licence: 'other', authors: '', language: 'en' })
  assert.equal(Object.getPrototypeOf(manifest), Object.prototype)
})
