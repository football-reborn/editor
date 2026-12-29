// Check: the Check tab of an open DNA bank: runs the check when opened if the last result is old, lists the problems by kind
// in a VirtualList and the notes under them, then the counts and the six world sizes.
import { useEffect, useMemo, useRef, useState } from 'react'

import { issueText } from '../app/issue-text.ts'
import { currentScreen, useNav } from '../app/screens.ts'
import type { Refusal, Role, SizeReport, WorldSize } from '../core/format.ts'
import { Spinner } from '../components/Spinner.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { VirtualList } from '../components/VirtualList.tsx'
import { useWide } from '../components/useWide.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, t } from '../i18n/t.ts'
import { useAlmanacs } from '../stores/almanacs.ts'
import {
  UnsavedError,
  checkStale,
  currentCheck,
  filterRefusals,
  progressText,
  refusalCounts,
  refusalPlace,
  refusalTitle,
  runCheck,
  sizeSummary,
  useChecks,
  type RefusalPlace,
} from '../stores/checks.ts'
import type { Progress } from '../worker/client.ts'
import { AlmanacFrame } from './AlmanacFrame.tsx'

const PROBLEM_ROW_PX = 88
const ROLES: readonly Role[] = ['goalkeeper', 'defender', 'midfielder', 'forward']

const ROLE_COUNT_KEY: Readonly<Record<Role, Key>> = {
  goalkeeper: 'check.count.goalkeeper',
  defender: 'check.count.defender',
  midfielder: 'check.count.midfielder',
  forward: 'check.count.forward',
}

const sizeName = (size: WorldSize): string =>
  size.secondDivision ? t('check.size.second', { leagues: size.leagues }) : t(`check.size.${size.leagues}` as Key)

const sizeStatus = (size: WorldSize, report: SizeReport): string => {
  if (size.fillsAlone) return t('check.size.nothing')
  if (report.areas && size.missingLeagues > 0) {
    return t('check.size.areas', { n: formatCount(report.areas.length) })
  }
  const parts: string[] = []
  for (const role of ROLES) {
    const missing = Math.max(size.need[role] - report.drawn[role], 0)
    if (missing > 0) parts.push(t(`check.size.${role}.${missing === 1 ? 'one' : 'other'}` as Key, { n: formatCount(missing), count: missing }))
  }
  if (!size.fillsClubs) {
    const clubs = size.missingClubs
    parts.push(t(clubs === 1 ? 'check.size.clubs.one' : 'check.size.clubs.other', { n: formatCount(clubs), count: clubs }))
  }
  return parts.length === 0 ? t('check.size.nothing') : parts.join(', ')
}

function ProblemRow({ refusal, place, onOpen, testId }: {
  refusal: Pick<Refusal, 'code' | 'file' | 'pointer' | 'message'>
  place: RefusalPlace
  onOpen: () => void
  testId: string
}) {
  const detail = [refusal.message, `${refusal.file}${refusal.pointer}`].filter((part) => part !== '').join(' · ')
  const { where, text } = issueText({ code: refusal.code, pointer: refusal.pointer, kind: place.folder ?? undefined })
  const body = (
    <>
      <span className="min-w-0 flex-1" title={detail}>
        <span className="block truncate font-semibold" data-testid={`${testId}-name`}>{place.name}</span>
        <span className="block truncate" data-testid={`${testId}-title`}>{`${where}: ${text}`}</span>
      </span>
    </>
  )
  if (place.screen === null) {
    return <div className="row-btn h-full" data-testid={testId} data-code={refusal.code}>{body}</div>
  }
  return (
    <button
      type="button" className="row-btn h-full" data-testid={testId} data-code={refusal.code}
      onClick={onOpen}
    >{body}</button>
  )
}

export function Check() {
  const screen = useNav(currentScreen)
  const key = screen.name === 'almanac' || screen.name === 'record' ? screen.key : ''
  const push = useNav((n) => n.push)
  const reset = useNav((n) => n.reset)
  const info = useAlmanacs((s) => (s.openKey === key ? s.openInfo : null))
  const heads = useAlmanacs((s) => (s.openKey === key ? s.openHeads : null))
  const stored = useChecks((s) => s.results[key] ?? null)
  const shown = info ? currentCheck({ [key]: stored ?? undefined }, key, info.revision) : null
  const wide = useWide()
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filterCode, setFilterCode] = useState('')
  const runningRef = useRef(false)
  const autoKey = useRef<string | null>(null)

  const run = async (): Promise<void> => {
    if (runningRef.current) return
    runningRef.current = true
    setRunning(true)
    setError(null)
    setProgress(null)
    try {
      await runCheck(key, (p) => setProgress(p))
    } catch (err) {
      setError(err instanceof UnsavedError ? t('app.unsaved') : t('check.failed'))
    } finally {
      runningRef.current = false
      setRunning(false)
      setProgress(null)
    }
  }

  useEffect(() => {
    if (!info) return
    if (autoKey.current === key) return
    autoKey.current = key
    if (checkStale(stored, info.revision)) void run()
    // the check runs once when the tab opens; the button runs it again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, info, stored])

  const counts = useMemo(() => (shown ? refusalCounts(shown.refusals) : []), [shown])
  const code = counts.some((item) => item.code === filterCode) ? filterCode : ''
  const problems = shown ? filterRefusals(shown.refusals, code) : []
  const report = shown?.sizes ?? null

  const openPlace = (place: RefusalPlace): void => {
    if (place.screen === 'record' && place.folder !== null && place.id !== null) {
      push({ name: 'record', key, tab: place.folder, id: place.id, at: place.at })
    } else if (place.screen === 'almanac') {
      reset({ name: 'almanac', key, tab: 'almanac' })
    }
  }

  const placeOf = (file: string, pointer: string): RefusalPlace =>
    refusalPlace(file, pointer, heads, info?.name ?? null)

  const summary = shown
    ? shown.total === 0
      ? t('check.passes')
      : t(shown.total === 1 ? 'check.problems.one' : 'check.problems.other', { n: formatCount(shown.total), count: shown.total })
    : ''
  const empty = shown !== null && shown.total === 0 && report !== null && report.clubs === 0
    && ROLES.every((role) => report.players[role] === 0)

  return (
    <AlmanacFrame tab="check">
      <div className="flex flex-col gap-4" data-testid="check-screen">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {summary !== '' && (
            <p role="status" className="t-data m-0" data-testid="check-summary">{summary}</p>
          )}
          <button
            type="button" className="btn btn-primary" data-testid="btn-check-run" disabled={running}
            onClick={() => { void run() }}
          >{t('check.run')}</button>
        </div>
        {empty && <p className="m-0" data-testid="check-empty">{t('check.empty')}</p>}
        {running && (
          <div className="flex items-center gap-3" role="status" data-testid="check-progress">
            <Spinner label={progressText(progress)} />
            <p className="m-0">{progressText(progress)}</p>
          </div>
        )}
        {error && <p role="alert" className="panel panel-need m-0 text-danger" data-testid="check-error">{error}</p>}

        {shown && shown.refusals.length > 0 && (
          <section aria-labelledby="check-problems-head" data-testid="check-problems-section">
            <h2 id="check-problems-head" className="t-label m-0 mb-2 text-muted">{t('check.problems')}</h2>
            <div className="mb-2 max-w-xs">
              <SelectField
                label={t('check.filter')} value={code} id="check-filter-code"
                options={[
                  { value: '', label: t('check.filter.all', { n: formatCount(shown.refusals.length) }) },
                  ...counts.map((item) => ({
                    value: item.code,
                    label: `${refusalTitle(item.code)} (${formatCount(item.count)})`,
                  })),
                ]}
                onChange={setFilterCode}
              />
            </div>
            {shown.total > shown.refusals.length && (
              <p className="t-note m-0 mb-2 text-muted" data-testid="check-more">
                {t('check.more', { n: formatCount(shown.refusals.length) })}
              </p>
            )}
            <VirtualList
              items={problems} rowHeight={PROBLEM_ROW_PX} label={t('check.problems')} testId="check-problems"
              getKey={(refusal, index) => `${refusal.code}-${refusal.file}-${refusal.pointer}-${index}`}
              renderItem={(refusal, index) => {
                const place = placeOf(refusal.file, refusal.pointer)
                return (
                  <ProblemRow
                    refusal={refusal} place={place} testId={`check-problem-${index}`}
                    onOpen={() => openPlace(place)}
                  />
                )
              }}
            />
          </section>
        )}

        {shown && shown.notes.length > 0 && (
          <section aria-labelledby="check-notes-head" data-testid="check-notes-section">
            <h2 id="check-notes-head" className="t-label m-0 mb-2 text-muted">{t('check.notes')}</h2>
            <ul className="rows m-0 list-none p-0" data-testid="check-notes-list">
              {shown.notes.map((note, index) => {
                const place = placeOf(note.file, note.pointer)
                const detail = [note.message, `${note.file}${note.pointer}`].filter((part) => part !== '').join(' · ')
                const { where, text } = issueText({ code: 'unknown-field', pointer: note.pointer, kind: place.folder ?? undefined })
                const body = (
                  <span className="min-w-0 flex-1" title={detail}>
                    <span className="block truncate font-semibold" data-testid={`check-note-${index}-name`}>{place.name}</span>
                    <span className="block truncate" data-testid={`check-note-${index}-title`}>{`${where}: ${text}`}</span>
                  </span>
                )
                return (
                  <li key={`${note.file}-${note.pointer}-${index}`}>
                    {place.screen === null ? (
                      <div className="row-btn" data-testid={`check-note-${index}`}>{body}</div>
                    ) : (
                      <button
                        type="button" className="row-btn" data-testid={`check-note-${index}`}
                        onClick={() => openPlace(place)}
                      >{body}</button>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {shown && report && (
          <>
            <section aria-labelledby="check-counts-head" data-testid="check-counts">
              <h2 id="check-counts-head" className="t-label m-0 mb-2 text-muted">{t('check.counts')}</h2>
              <div className="stats-scroll">
                <table className="stats-table" data-testid="check-counts-table">
                  <thead>
                    <tr>
                      <th scope="col"><span className="sr-only">{t('check.counts')}</span></th>
                      <th scope="col">{t('check.count.players')}</th>
                      <th scope="col">{t('check.count.drawn')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ROLES.map((role) => (
                      <tr key={role}>
                        <th scope="row">{t(ROLE_COUNT_KEY[role])}</th>
                        <td>{formatCount(report.players[role])}</td>
                        <td>{formatCount(report.drawn[role])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="t-note m-0 mt-2 text-muted" data-testid="check-counts-note">{t('check.count.drawn-note')}</p>
              <dl className="m-0 mt-3 grid grid-cols-3 gap-2" data-testid="check-totals">
                {(['coaches', 'referees', 'clubs'] as const).map((label) => (
                  <div key={label}>
                    <dt className="t-label text-muted">{t(`check.count.${label}` as Key)}</dt>
                    <dd className="t-data m-0">
                      {formatCount(label === 'coaches' ? report.coaches : label === 'referees' ? report.referees : report.clubs)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section aria-labelledby="check-sizes-head" data-testid="check-sizes">
              <h2 id="check-sizes-head" className="t-label m-0 mb-2 text-muted">{t('check.sizes')}</h2>
              <p className="t-note m-0 mb-2 text-muted" data-testid="check-sizes-note">{t('check.sizes-note')}</p>
              {wide ? (
                <div className="stats-scroll" data-testid="check-sizes-table">
                  <table className="stats-table">
                    <thead>
                      <tr>
                        <th scope="col">{t('check.size.head.size')}</th>
                        <th scope="col">{t('check.size.head.clubs')}</th>
                        <th scope="col">{t('check.size.head.gk')}</th>
                        <th scope="col">{t('check.size.head.df')}</th>
                        <th scope="col">{t('check.size.head.mf')}</th>
                        <th scope="col">{t('check.size.head.fw')}</th>
                        <th scope="col">{t('check.size.head.filled')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.sizes.map((size) => (
                        <tr key={`${size.leagues}-${size.secondDivision ? 'second' : 'first'}`}>
                          <th scope="row">{sizeName(size)}</th>
                          <td>{formatCount(size.clubs)}</td>
                          <td>{formatCount(size.need.goalkeeper)}</td>
                          <td>{formatCount(size.need.defender)}</td>
                          <td>{formatCount(size.need.midfielder)}</td>
                          <td>{formatCount(size.need.forward)}</td>
                          <td className="sizes-status">{sizeStatus(size, report)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="check-sizes-cards">
                  {report.sizes.map((size) => (
                    <li key={`${size.leagues}-${size.secondDivision ? 'second' : 'first'}`} className="panel flex flex-col gap-1">
                      <p className="m-0" data-testid={`check-size-${size.leagues}-${size.secondDivision ? 'second' : 'first'}`}>
                        <span className="font-semibold">{sizeName(size)}</span>
                        {' · '}
                        <span>{sizeSummary(size, report)}</span>
                      </p>
                      <details className="more-details">
                        <summary className="more-details-summary t-label text-muted">{t('check.size.numbers')}</summary>
                        <dl className="m-0 mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                          <div>
                            <dt className="t-label text-muted">{t('check.size.head.clubs')}</dt>
                            <dd className="t-data m-0">{formatCount(size.clubs)}</dd>
                          </div>
                          {ROLES.map((role) => (
                            <div key={role}>
                              <dt className="t-label text-muted">{t(`role.${role}` as Key)}</dt>
                              <dd className="t-data m-0">{formatCount(size.need[role])}</dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {report.areas && report.areas.length > 0 && (
              <section aria-labelledby="check-areas-head" data-testid="check-areas">
                <h2 id="check-areas-head" className="t-label m-0 mb-2 text-muted">{t('check.areas')}</h2>
                <ul className="rows m-0 list-none p-0">
                  {report.areas.map((area) => (
                    <li key={area.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="min-w-0 wrap-anywhere">{area.name || area.id}</span>
                      <span className="t-data text-muted">
                        {t(area.clubs === 1 ? 'check.areas.clubs.one' : 'check.areas.clubs.other', {
                          n: formatCount(area.clubs), count: area.clubs,
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </AlmanacFrame>
  )
}
