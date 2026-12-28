// The Trophies section of a club's or a nation's record: competition and season rows, a datalist of competitions already used in
// the almanac, paging for long lists, and a check of the people whose honours refer to a trophy before it changes or leaves.
import { useEffect, useId, useMemo, useState } from 'react'

import type { Doc } from '../../core/types.ts'
import { docs, text, type Path } from '../../core/values.ts'
import { changeHonours, competitionsOf, seasonProblem, type Trophy } from '../../app/trophy-edit.ts'
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx'
import { RefList, type RefPerson } from '../../components/RefList.tsx'
import { TextField } from '../../components/TextField.tsx'
import { formatCount, t } from '../../i18n/t.ts'
import type { Key } from '../../i18n/en.ts'
import { flushDrafts } from '../../stores/draft.ts'
import { getStore, useAlmanacs } from '../../stores/almanacs.ts'
import { Panel } from '../almanac-parts.tsx'

const PAGE_SIZE = 50

function trophyLabel(trophy: Trophy): string {
  return `${trophy.competition} · ${trophy.season}`
}

function TrophyRow({ row, index, competitions, resetSignal, onCommit, onRemove }: {
  row: Doc
  index: number
  competitions: readonly string[]
  resetSignal: number
  onCommit: (index: number, old: Trophy, next: Trophy) => void
  onRemove: (index: number, trophy: Trophy) => void
}) {
  const storedCompetition = text(row.competition) ?? ''
  const storedSeason = text(row.season) ?? ''
  const [competition, setCompetition] = useState(storedCompetition)
  const [season, setSeason] = useState(storedSeason)
  const [competitionError, setCompetitionError] = useState<string | undefined>(undefined)
  const [seasonError, setSeasonError] = useState<string | undefined>(undefined)
  const listId = `trophy-competitions-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  useEffect(() => {
    setCompetition(storedCompetition)
    setSeason(storedSeason)
    setCompetitionError(undefined)
    setSeasonError(undefined)
  }, [storedCompetition, storedSeason, resetSignal])
  const commit = () => {
    if (competition === storedCompetition && season === storedSeason) return
    const comp = competition.trim()
    const problem = seasonProblem(season)
    const nextCompetitionError = comp === '' ? t('issue.fill') : undefined
    const nextSeasonError = problem === null ? undefined
      : problem === 'required' ? t('issue.fill') : t('issue.season')
    setCompetitionError(nextCompetitionError)
    setSeasonError(nextSeasonError)
    if (nextCompetitionError !== undefined || nextSeasonError !== undefined) return
    onCommit(index, { competition: storedCompetition, season: storedSeason }, { competition: comp, season: season.trim() })
  }
  return (
    <li className="panel rows-editor-item" data-testid={`trophy-row-${index}`}>
      <div
        className="flex flex-col gap-2"
        onBlur={(e) => {
          const next = e.relatedTarget
          if (next instanceof Node && e.currentTarget.contains(next)) return
          commit()
        }}
      >
        <div className="rows-editor-row fields-grid" role="group" aria-label={t('rows.row', { n: index + 1 })}>
          <TextField
            label={t('trophies.competition')} value={competition} error={competitionError}
            onChange={(value) => { setCompetition(value); setCompetitionError(undefined) }}
            pointer={`/trophies/${index}/competition`} list={listId}
          />
          <TextField
            label={t('trophies.season')} value={season} onChange={(value) => { setSeason(value); setSeasonError(undefined) }}
            placeholder="1998/99" hint={t('season.hint')} error={seasonError}
            pointer={`/trophies/${index}/season`}
          />
        </div>
        <div className="rows-editor-keys">
          <button
            type="button" className="btn btn-back" data-testid={`btn-remove-trophy-${index}`}
            onClick={() => onRemove(index, { competition: storedCompetition, season: storedSeason })}
          >{t('rows.remove')}</button>
        </div>
      </div>
      <datalist id={listId}>{competitions.map((name) => <option key={name} value={name} />)}</datalist>
    </li>
  )
}

export function TrophiesSection({ almanacKey, team, doc, change }: {
  almanacKey: string
  team: string
  doc: Doc
  change: (path: Path, value: unknown) => void
}) {
  const heads = useAlmanacs((s) => (s.openKey === almanacKey ? s.openHeads : null))
  const rows = docs(doc.trophies)
  const [allCompetitions, setAllCompetitions] = useState<string[]>([])
  const [page, setPage] = useState(0)
  const [resetSignal, setResetSignal] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingChange, setPendingChange] = useState<{ index: number; old: Trophy; next: Trophy; refs: RefPerson[] } | null>(null)
  const [pendingRemove, setPendingRemove] = useState<{ index: number; trophy: Trophy; refs: RefPerson[] } | null>(null)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const currentPage = Math.min(page, pages - 1)
  const start = currentPage * PAGE_SIZE
  const visible = rows.slice(start, start + PAGE_SIZE)
  const competitions = useMemo(() => {
    const set = new Set(allCompetitions)
    for (const trophy of rows) {
      const name = text(trophy.competition)
      if (name !== null && name !== '') set.add(name)
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [allCompetitions, rows])
  useEffect(() => {
    if (!heads) return undefined
    let live = true
    void (async () => {
      try {
        const store = await getStore()
        const clubDocs = await Promise.all(heads.clubs.map((club) => store.doc(almanacKey, 'clubs', club.id)))
        const nationDocs = await Promise.all(heads.nations.map((nation) => store.doc(almanacKey, 'nations', nation.id)))
        if (!live) return
        setAllCompetitions(competitionsOf([...clubDocs, ...nationDocs].filter((d): d is Doc => d !== null)))
      } catch {
        if (live) setAllCompetitions([])
      }
    })()
    return () => { live = false }
  }, [almanacKey, heads?.clubs.length, heads?.nations.length])
  const applyChange = (index: number, next: Trophy) => {
    const list = rows.slice()
    const row = list[index] ?? {}
    const changed: Doc = { ...row, competition: next.competition, season: next.season }
    if (next.competition === '') delete changed.competition
    if (next.season === '') delete changed.season
    list[index] = changed
    change(['trophies'], list)
  }
  const applyRemove = (index: number) => {
    const list = rows.filter((_, i) => i !== index)
    change(['trophies'], list.length === 0 ? undefined : list)
  }
  const requestRemove = async (index: number, trophy: Trophy) => {
    setError(null)
    if (trophy.competition === '' || trophy.season === '') {
      applyRemove(index)
      return
    }
    setBusy(true)
    try {
      const refs = await (await getStore()).whoRefers(almanacKey, team, trophy)
      if (refs.length > 0) {
        setPendingRemove({ index, trophy, refs })
        return
      }
      applyRemove(index)
    } catch {
      setError(t('trophies.remove-failed'))
    } finally {
      setBusy(false)
    }
  }
  const requestChange = async (index: number, old: Trophy, next: Trophy) => {
    setError(null)
    if (old.competition === next.competition && old.season === next.season) return
    if (old.competition === '' || old.season === '') {
      applyChange(index, next)
      return
    }
    setBusy(true)
    try {
      const refs = await (await getStore()).whoRefers(almanacKey, team, old)
      if (refs.length > 0) {
        setPendingChange({ index, old, next, refs })
        return
      }
      applyChange(index, next)
    } catch {
      setError(t('trophies.change-failed'))
    } finally {
      setBusy(false)
    }
  }
  const confirmChange = async () => {
    if (!pendingChange) return
    setBusy(true)
    setError(null)
    try {
      await flushDrafts()
      const store = await getStore()
      const updates: { folder: 'people'; id: string; doc: Doc }[] = []
      for (const ref of pendingChange.refs) {
        const person = await store.doc(almanacKey, 'people', ref.id)
        if (!person) continue
        const next = changeHonours(person, team, pendingChange.old, pendingChange.next)
        if (next !== person) updates.push({ folder: 'people', id: ref.id, doc: next })
      }
      if (updates.length > 0) await useAlmanacs.getState().putMany(almanacKey, updates)
      applyChange(pendingChange.index, pendingChange.next)
      setPendingChange(null)
    } catch {
      setError(t('trophies.change-failed'))
    } finally {
      setBusy(false)
    }
  }
  const addRow = () => {
    change(['trophies'], [...rows, {}])
    setPage(Math.max(0, Math.ceil((rows.length + 1) / PAGE_SIZE) - 1))
  }
  return (
    <Panel title={t('trophies.panel')} id="club-trophies">
      {rows.length === 0 && <p className="t-note m-0 text-muted">{t('trophies.empty')}</p>}
      {rows.length > 0 && (
        <ol className="rows-editor fields-span m-0 flex list-none flex-col gap-2 p-0" data-testid="trophy-rows" data-count={rows.length}>
          {visible.map((row, i) => (
            <TrophyRow
              key={start + i} row={row} index={start + i} competitions={competitions} resetSignal={resetSignal}
              onCommit={(index, old, next) => { void requestChange(index, old, next) }}
              onRemove={(index, trophy) => { void requestRemove(index, trophy) }}
            />
          ))}
        </ol>
      )}
      {rows.length > PAGE_SIZE && (
        <div className="trophy-page fields-span">
          <button
            type="button" className="btn btn-back" data-testid="btn-trophies-prev"
            disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}
          >{t('trophies.prev')}</button>
          <p className="t-data m-0 text-muted" data-testid="trophies-page">
            {t('trophies.page', { page: currentPage + 1, pages })}
          </p>
          <button
            type="button" className="btn btn-back" data-testid="btn-trophies-next"
            disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}
          >{t('trophies.next')}</button>
        </div>
      )}
      <div className="fields-span">
        <button type="button" className="btn" data-testid="btn-add-trophy" onClick={addRow}>{t('trophies.add')}</button>
      </div>
      {error && <p role="alert" className="t-note m-0 text-danger" data-testid="trophies-error">{error}</p>}
      {pendingChange && (
        <ConfirmDialog
          id="change-trophy" title={t('trophies.change-title')}
          text={t(`trophies.change-text.${pendingChange.refs.length === 1 ? 'one' : 'other'}` as Key, {
            trophy: trophyLabel(pendingChange.old), n: formatCount(pendingChange.refs.length), count: pendingChange.refs.length,
          })}
          confirm={t('trophies.change-confirm')} busy={busy} error={error}
          onConfirm={() => { void confirmChange() }}
          onCancel={() => { setPendingChange(null); setResetSignal((n) => n + 1) }}
        >
          <RefList almanacKey={almanacKey} refs={pendingChange.refs} heading={t('trophies.refs-heading')} />
        </ConfirmDialog>
      )}
      {pendingRemove && (
        <ConfirmDialog
          id="remove-trophy" title={t('trophies.remove-title')}
          text={t(`trophies.remove-text.${pendingRemove.refs.length === 1 ? 'one' : 'other'}` as Key, {
            trophy: trophyLabel(pendingRemove.trophy), n: formatCount(pendingRemove.refs.length), count: pendingRemove.refs.length,
          })}
          confirm={t('trophies.remove-confirm')} busy={busy} error={error}
          onConfirm={() => { applyRemove(pendingRemove.index); setPendingRemove(null) }}
          onCancel={() => { setPendingRemove(null); setResetSignal((n) => n + 1) }}
        >
          <RefList almanacKey={almanacKey} refs={pendingRemove.refs} heading={t('trophies.refs-heading')} />
        </ConfirmDialog>
      )}
    </Panel>
  )
}
