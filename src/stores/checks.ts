// The almanac's last check kept in memory by almanac and revision, with the pure helpers the Check tab, the tab badge and the
// Export tab share: the tab's text, the counts by kind, the place a refusal opens, and the check run that flushes drafts first.
import { create } from 'zustand'

import type { Refusal, RefusalCode, Role, SizeReport, WorldSize } from '../core/format.ts'
import type { Folder, Heads } from '../core/types.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, t } from '../i18n/t.ts'
import type { CheckResult, Progress } from '../worker/client.ts'
import { flushDrafts } from './draft.ts'
import { useAlmanacs } from './almanacs.ts'

export interface ChecksState {
  /** The last result of each almanac, keyed by the almanac's key. */
  results: Record<string, CheckResult>
  setResult(key: string, result: CheckResult): void
  clear(key: string): void
}

export const useChecks = create<ChecksState>((set) => ({
  results: {},
  setResult: (key, result) => set((state) => ({ results: { ...state.results, [key]: result } })),
  clear: (key) => set((state) => {
    if (!(key in state.results)) return state
    const results = { ...state.results }
    delete results[key]
    return { results }
  }),
}))

/** The result of `key` when it is of exactly `revision`, else null (unknown or old). */
export function currentCheck(
  results: Readonly<Record<string, CheckResult | undefined>>,
  key: string,
  revision: number,
): CheckResult | null {
  const result = results[key]
  return result && result.revision === revision ? result : null
}

/** True when there is no result of `revision`: unknown, or the result of an older revision. */
export function checkStale(result: CheckResult | null | undefined, revision: number): boolean {
  return !result || result.revision !== revision
}

/** The Check tab's badge: OK when it passes, the number of problems, or nothing when the result is unknown or old. */
export function checkTabText(result: CheckResult | null | undefined, revision: number): string {
  if (!result || result.revision !== revision) return ''
  if (result.total === 0) return t('check.tab.ok')
  return result.total > 99 ? '99+' : formatCount(result.total)
}

/** The refusal kinds of a result, the most common first, each with its count. */
export function refusalCounts(refusals: readonly Refusal[]): { code: RefusalCode; count: number }[] {
  const counts = new Map<RefusalCode, number>()
  for (const refusal of refusals) counts.set(refusal.code, (counts.get(refusal.code) ?? 0) + 1)
  return [...counts].map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
}

/** The refusals of one kind, or all of them when `code` is empty. */
export function filterRefusals(refusals: readonly Refusal[], code: string): Refusal[] {
  return code === '' ? refusals.slice() : refusals.filter((refusal) => refusal.code === code)
}

export interface RefusalPlace {
  /** The record's name, or the manifest's name, or the file's path when it has no record. */
  name: string
  /** Where the row opens: a record, the Almanac tab, or nowhere. */
  screen: 'record' | 'almanac' | null
  folder: Folder | null
  id: string | null
  /** The JSON Pointer to open at, the refusal's own place. */
  at: string
}

/** Where a refusal or a note points: its record's name and the screen and field it opens. */
export function refusalPlace(
  file: string,
  pointer: string,
  heads: Heads | null,
  manifestName: string | null,
): RefusalPlace {
  if (file === 'manifest.json' || file === 'build/almanac.json') {
    return {
      name: manifestName && manifestName !== '' ? manifestName : t('tab.almanac'),
      screen: 'almanac', folder: null, id: null, at: pointer,
    }
  }
  const match = /^(people|clubs|nations)\/(.+)\.json$/.exec(file)
  if (match) {
    const folder = match[1] as Folder
    const id = match[2]!
    let name = id
    if (heads) {
      if (folder === 'people') name = heads.people.find((head) => head.id === id)?.name ?? id
      else if (folder === 'clubs') name = heads.clubs.find((head) => head.id === id)?.name ?? id
    }
    return { name, screen: 'record', folder, id, at: pointer }
  }
  return { name: file, screen: null, folder: null, id: null, at: pointer }
}

/** A progress line's text for the worker's stages. */
export function progressText(progress: Progress | null): string {
  if (!progress) return t('progress.working')
  if (progress.stage === 'reading') return t('progress.reading')
  if (progress.stage === 'writing') return t('progress.writing')
  if (progress.stage === 'checking') return t('progress.checking')
  if (progress.stage === 'saving') {
    return progress.total === null
      ? t('progress.working')
      : t('progress.saving', { done: formatCount(progress.done), total: formatCount(progress.total) })
  }
  if (progress.stage === 'upload') {
    return progress.total === null
      ? t('progress.upload-none')
      : t('progress.upload', { done: formatCount(progress.done), total: formatCount(progress.total) })
  }
  return t('progress.working')
}

/** A change that could not be written: the check, the exports and Play stop and say so. */
export class UnsavedError extends Error {
  readonly code = 'unsaved'

  constructor() {
    super('the last change is not saved')
    this.name = 'UnsavedError'
  }
}

/** Flushes drafts, runs the worker's check and keeps the result for the almanac and revision it names. */
export async function runCheck(key: string, onProgress?: (progress: Progress) => void): Promise<CheckResult> {
  const flushed = await flushDrafts()
  if (!flushed) throw new UnsavedError()
  const result = await useAlmanacs.getState().check(key, onProgress)
  useChecks.getState().setResult(key, result)
  return result
}

/** The refusal's title, a key per code of the format. */
export const refusalTitle = (code: RefusalCode): string => t(`issue.${code}` as Key)

const ROLES: readonly Role[] = ['goalkeeper', 'defender', 'midfielder', 'forward']

/** A world size in one line: whether the bank fills it, or the players and clubs the game adds. */
export function sizeSummary(size: WorldSize, report: SizeReport): string {
  if (size.fillsAlone) return t('check.size.fills')
  const missingPlayers = ROLES.reduce((sum, role) => sum + Math.max(size.need[role] - report.drawn[role], 0), 0)
  const missingClubs = size.fillsClubs ? 0 : size.missingClubs
  const parts: string[] = []
  if (missingPlayers > 0) {
    parts.push(t(missingPlayers === 1 ? 'check.size.players.one' : 'check.size.players.other', {
      n: formatCount(missingPlayers), count: missingPlayers,
    }))
  }
  if (missingClubs > 0) {
    parts.push(t(missingClubs === 1 ? 'check.size.clubs.one' : 'check.size.clubs.other', {
      n: formatCount(missingClubs), count: missingClubs,
    }))
  }
  if (parts.length === 0) {
    return report.areas && size.missingLeagues > 0
      ? t('check.size.areas', { n: formatCount(report.areas.length) })
      : t('check.size.nothing')
  }
  return t('check.size.adds', { parts: parts.join(' and ') })
}
