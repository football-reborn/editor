// The team honours rows of a player or a coach: the team, then its trophy chosen from the team's file, with a mark for a stored
// honour the team no longer lists, and a control that adds a trophy to the team's file and picks it.
import { useContext, useEffect, useId, useState } from 'react'

import { addTrophyToTeam, teamFolderOf, trophiesOfTeam, trophyId } from '../../app/person-edit.ts'
import { honourSummary } from '../../app/row-summaries.ts'
import { seasonProblem } from '../../app/trophy-edit.ts'
import type { ClubHead, Doc } from '../../core/types.ts'
import { text } from '../../core/values.ts'
import { NO_FIELD_ISSUES, RecordIssueContext } from '../../components/RecordIssues.tsx'
import { RowsEditor } from '../../components/RowsEditor.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { TeamField } from '../../components/TeamField.tsx'
import { TextField } from '../../components/TextField.tsx'
import { countryName } from '../../i18n/countries.ts'
import { t } from '../../i18n/t.ts'
import { getStore, useAlmanacs } from '../../stores/almanacs.ts'

const NATION = /^[A-Z]{3}$/
const ANOTHER = '__another__'

interface HonoursRowProps {
  row: Doc
  index: number
  base: string
  clubs: readonly ClubHead[]
  teamDoc: Doc | null
  teamLoaded: boolean
  otherCompetitions: readonly string[]
  loadTeam: (team: string) => Promise<Doc | null>
  addTrophy: (team: string, competition: string, season: string) => Promise<boolean>
  set: (key: string, value: unknown) => void
  replace: (row: Doc) => void
}

function HonoursRow({ row, index, base, clubs, teamDoc, teamLoaded, otherCompetitions, loadTeam, addTrophy, set, replace }: HonoursRowProps) {
  const issues = useContext(RecordIssueContext)
  const [competition, setCompetition] = useState('')
  const [season, setSeason] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [competitionError, setCompetitionError] = useState<string | undefined>(undefined)
  const [seasonError, setSeasonError] = useState<string | undefined>(undefined)
  const listId = `honours-competitions-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const team = text(row.team) ?? ''
  const current = { competition: text(row.competition) ?? '', season: text(row.season) ?? '' }
  const listed = trophiesOfTeam(teamDoc)
  const stored = current.competition !== '' && current.season !== ''
  const missing = stored && !listed.some((trophy) => trophyId(trophy) === trophyId(current))
  const combined = missing ? [...listed, current] : listed
  const currentId = stored ? trophyId(current) : ''
  const selected = combined.findIndex((trophy) => trophyId(trophy) === currentId)
  const suggestions = [...new Set([...listed.map((trophy) => trophy.competition), ...otherCompetitions])]
    .sort((a, b) => a.localeCompare(b))
  const teamLabel = clubs.find((club) => club.id === team)?.name ?? (NATION.test(team) ? countryName(team) : team)
  const hasTrophies = listed.length > 0
  const showForm = team !== '' && teamLoaded && (!hasTrophies || adding)
  const options = [
    { value: '', label: t('person.honours.choose') },
    ...combined.map((trophy, i) => ({
      value: String(i),
      label: trophyId(trophy) === currentId && missing
        ? t('person.honours.not-listed', { trophy: `${trophy.competition} · ${trophy.season}` })
        : `${trophy.competition} · ${trophy.season}`,
    })),
    { value: ANOTHER, label: t('person.honours.another-trophy') },
  ]
  useEffect(() => {
    setAdding(false)
    setCompetition('')
    setSeason('')
    setError(null)
    setCompetitionError(undefined)
    setSeasonError(undefined)
  }, [team])
  const chooseTrophy = (value: string) => {
    setError(null)
    if (value === ANOTHER) {
      setAdding(true)
      setCompetition('')
      setSeason('')
      setCompetitionError(undefined)
      setSeasonError(undefined)
      return
    }
    setAdding(false)
    if (value === '') {
      const next: Doc = { ...row }
      delete next.competition
      delete next.season
      replace(next)
      return
    }
    const trophy = combined[Number(value)]
    if (trophy) replace({ ...row, competition: trophy.competition, season: trophy.season })
  }
  const add = async () => {
    const comp = competition.trim()
    const problem = seasonProblem(season)
    const nextCompetitionError = comp === '' ? t('issue.fill') : undefined
    const nextSeasonError = problem === null ? undefined
      : problem === 'required' ? t('issue.fill') : t('issue.season')
    setCompetitionError(nextCompetitionError)
    setSeasonError(nextSeasonError)
    if (nextCompetitionError !== undefined || nextSeasonError !== undefined || busy || team === '') return
    setBusy(true)
    setError(null)
    try {
      const ok = await addTrophy(team, comp, season.trim())
      if (!ok) {
        setError(t('person.honours.add-failed'))
        return
      }
      replace({ ...row, team, competition: comp, season: season.trim() })
      setCompetition('')
      setSeason('')
      setAdding(false)
    } catch {
      setError(t('person.honours.add-failed'))
    } finally {
      setBusy(false)
    }
  }
  const teamField = (
    <TeamField
      label={t('person.honours.team')} value={team} clubs={clubs} pointer={`${base}/team`}
      onChange={(value) => {
        set('team', value === '' ? undefined : value)
        if (value !== '') void loadTeam(value)
      }}
    />
  )
  return (
    <>
      <RecordIssueContext.Provider value={showForm ? NO_FIELD_ISSUES : issues}>{teamField}</RecordIssueContext.Provider>
      {team !== '' && teamLoaded && hasTrophies && (
        <SelectField
          label={t('person.honours.trophy')}
          value={adding ? ANOTHER : selected >= 0 ? String(selected) : ''}
          pointer={`${base}/competition`} options={options} onChange={chooseTrophy}
        />
      )}
      {showForm && (
        <div id={`honours-add-${index}`} className="honours-add fields-span">
          {!hasTrophies && (
            <p className="t-note m-0 text-muted">
              {t('person.honours.no-trophies', { team: teamLabel })}
            </p>
          )}
          <div className="fields-grid">
            <TextField
              label={t('person.honours.competition')} value={competition} pointer={`${base}/competition`}
              list={listId} error={competitionError}
              onChange={(value) => { setCompetition(value); setCompetitionError(undefined) }}
            />
            <TextField
              label={t('person.honours.season')} value={season} pointer={`${base}/season`}
              placeholder="1998/99" hint={t('season.hint')} error={seasonError}
              onChange={(value) => { setSeason(value); setSeasonError(undefined) }}
            />
          </div>
          <datalist id={listId}>{suggestions.map((name) => <option key={name} value={name} />)}</datalist>
          <div>
            <button
              type="button" className="btn btn-back" data-pointer={`${base}/team`} data-testid={`btn-add-trophy-${index}`}
              disabled={busy}
              onClick={() => { void add() }}
            >{t('person.honours.add-trophy')}</button>
          </div>
          {error && <p role="alert" className="t-note m-0 text-danger">{error}</p>}
        </div>
      )}
    </>
  )
}

export function HonoursRows({ almanacKey, clubs, rows, onChange, pointer, label, addLabel }: {
  almanacKey: string
  clubs: readonly ClubHead[]
  rows: readonly Doc[]
  onChange: (rows: Doc[]) => void
  pointer: string
  label: string
  addLabel: string
}) {
  const [teamDocs, setTeamDocs] = useState<Record<string, Doc | null>>({})
  const loadTeam = async (team: string): Promise<Doc | null> => {
    if (team === '') return null
    if (Object.hasOwn(teamDocs, team)) return teamDocs[team] ?? null
    try {
      const store = await getStore()
      const doc = await store.doc(almanacKey, teamFolderOf(team), team)
      setTeamDocs((prev) => ({ ...prev, [team]: doc }))
      return doc
    } catch {
      setTeamDocs((prev) => ({ ...prev, [team]: null }))
      return null
    }
  }
  useEffect(() => {
    const teams = [...new Set(rows.map((row) => text(row.team)).filter((team): team is string => team !== null && team !== ''))]
    for (const team of teams) {
      if (!Object.hasOwn(teamDocs, team)) void loadTeam(team)
    }
  }, [rows, almanacKey, teamDocs])
  const addTrophy = async (team: string, competition: string, season: string): Promise<boolean> => {
    const folder = teamFolderOf(team)
    const existing = Object.hasOwn(teamDocs, team) ? teamDocs[team] ?? null : await loadTeam(team)
    const next = addTrophyToTeam(existing, competition, season)
    if (!next) return false
    if (next !== existing) {
      if (existing === null) {
        if (folder === 'clubs') return false
        await useAlmanacs.getState().addDoc(almanacKey, folder, team, next)
      } else {
        await useAlmanacs.getState().putDoc(almanacKey, folder, team, next)
      }
      setTeamDocs((prev) => ({ ...prev, [team]: next }))
    }
    return true
  }
  const otherCompetitions = (index: number): string[] => {
    const seen = new Set<string>()
    rows.forEach((row, i) => {
      if (i === index) return
      const name = text(row.competition)
      if (name !== null && name !== '') seen.add(name)
    })
    return [...seen].sort((a, b) => a.localeCompare(b))
  }
  return (
    <RowsEditor<Doc>
      label={label} rows={rows} pointer={pointer} addLabel={addLabel} emptyText={t('person.honours.empty')}
      summary={(row) => honourSummary(row, clubs)}
      newRow={() => ({})}
      onChange={onChange}
      renderRow={(row, set, index, replace) => {
        const team = text(row.team) ?? ''
        return (
          <HonoursRow
            row={row} index={index} base={`${pointer}/${index}`} clubs={clubs}
            teamDoc={teamDocs[team] ?? null} teamLoaded={team === '' || Object.hasOwn(teamDocs, team)}
            otherCompetitions={otherCompetitions(index)}
            loadTeam={loadTeam} addTrophy={addTrophy} set={set} replace={replace}
          />
        )
      }}
    />
  )
}
