// The Career section of a person's record: the club seasons and the national-team spans. One club or national-team field
// chooses from the bank or keeps a typed name outside it; a new club row proposes the next season with an empty club.
import { nextCareerRow, setTeamChoice } from '../../app/person-edit.ts'
import { careerSummary, nationalCareerSummary } from '../../app/row-summaries.ts'
import type { ClubHead, Doc } from '../../core/types.ts'
import { docs, int, isDoc, text } from '../../core/values.ts'
import { CheckField } from '../../components/CheckField.tsx'
import { ClubField } from '../../components/ClubField.tsx'
import { CountryField } from '../../components/CountryField.tsx'
import { NumberField } from '../../components/NumberField.tsx'
import { RowsEditor } from '../../components/RowsEditor.tsx'
import { TextField } from '../../components/TextField.tsx'
import { t } from '../../i18n/t.ts'


function CareerRow({ row, index, clubs, goalkeeper, set, replace }: {
  row: Doc
  index: number
  clubs: readonly ClubHead[]
  goalkeeper: boolean
  set: (key: string, value: unknown) => void
  replace: (row: Doc) => void
}) {
  const base = `/player/career/${index}`
  const club = text(row.club) ?? ''
  const clubName = text(row.clubName) ?? ''
  const pointer = club === '' && clubName !== '' ? `${base}/clubName` : `${base}/club`
  const showConceded = goalkeeper || int(row.conceded) !== null
  return (
    <>
      <TextField
        label={t('person.career.season')} value={text(row.season) ?? ''} pointer={`${base}/season`}
        placeholder="1998/99" onChange={(value) => set('season', value === '' ? undefined : value)}
      />
      <ClubField
        label={t('person.career.club-field')} value={club} freeValue={clubName} clubs={clubs} pointer={pointer}
        onChange={(value) => replace(setTeamChoice(row, 'club', value))}
        onFree={(name) => replace(setTeamChoice(row, 'clubName', name))}
      />
      <div className="fields-pair">
        <NumberField
          label={t('person.career.apps')} value={int(row.apps) ?? undefined} pointer={`${base}/apps`}
          onChange={(value) => set('apps', value)}
        />
        <NumberField
          label={t('person.career.goals')} value={int(row.goals) ?? undefined} pointer={`${base}/goals`}
          onChange={(value) => set('goals', value)}
        />
      </div>
      {showConceded && (
        <NumberField
          label={t('person.career.conceded')} value={int(row.conceded) ?? undefined} pointer={`${base}/conceded`}
          onChange={(value) => set('conceded', value)}
        />
      )}
      <CheckField
        label={t('person.career.loan')} checked={row.loan === true} pointer={`${base}/loan`}
        onChange={(checked) => set('loan', checked ? true : undefined)}
      />
      <CheckField
        label={t('person.career.comeback')} checked={row.comeback === true} pointer={`${base}/comeback`}
        onChange={(checked) => set('comeback', checked ? true : undefined)}
      />
    </>
  )
}

function NationalRow({ row, index, goalkeeper, set, replace }: {
  row: Doc
  index: number
  goalkeeper: boolean
  set: (key: string, value: unknown) => void
  replace: (row: Doc) => void
}) {
  const base = `/player/nationalTeam/${index}`
  const team = text(row.team) ?? ''
  const teamName = text(row.teamName) ?? ''
  const pointer = team === '' && teamName !== '' ? `${base}/teamName` : `${base}/team`
  const showConceded = goalkeeper || int(row.conceded) !== null
  return (
    <>
      <CountryField
        label={t('person.career.nation')} value={team} freeValue={teamName} pointer={pointer}
        onChange={(value) => replace(setTeamChoice(row, 'team', value))}
        onFree={(name) => replace(setTeamChoice(row, 'teamName', name))}
      />
      <TextField
        label={t('person.career.squad')} value={text(row.squad) ?? ''} pointer={`${base}/squad`}
        hint={t('person.career.squad-hint')}
        onChange={(value) => set('squad', value === '' ? undefined : value)}
      />
      <div className="fields-pair">
        <NumberField
          label={t('person.career.from')} value={int(row.from) ?? undefined} pointer={`${base}/from`}
          onChange={(value) => set('from', value)}
        />
        <NumberField
          label={t('person.career.to')} value={int(row.to) ?? undefined} pointer={`${base}/to`}
          onChange={(value) => set('to', value)}
        />
      </div>
      <div className="fields-pair">
        <NumberField
          label={t('person.career.caps')} value={int(row.caps) ?? undefined} pointer={`${base}/caps`}
          onChange={(value) => set('caps', value)}
        />
        <NumberField
          label={t('person.career.goals')} value={int(row.goals) ?? undefined} pointer={`${base}/goals`}
          onChange={(value) => set('goals', value)}
        />
      </div>
      {showConceded && (
        <NumberField
          label={t('person.career.conceded')} value={int(row.conceded) ?? undefined} pointer={`${base}/conceded`}
          onChange={(value) => set('conceded', value)}
        />
      )}
    </>
  )
}

export function CareerSection({ doc, change, clubs, almanacYear }: {
  doc: Doc
  change: (path: readonly (string | number)[], value: unknown) => void
  clubs: readonly ClubHead[]
  almanacYear: number
}) {
  const player = isDoc(doc.player) ? doc.player : null
  if (!player) return null
  const goalkeeper = text(player.role) === 'goalkeeper'
  const career = docs(player.career)
  const national = docs(player.nationalTeam)
  const newNational = (): Doc => {
    const last = national.length > 0 ? national[national.length - 1]! : null
    const row: Doc = {}
    const nationality = text(doc.nationality)
    if (nationality !== null && nationality !== '') row.team = nationality
    row.from = last ? int(last.to) ?? int(last.from) ?? almanacYear : almanacYear
    return row
  }
  return (
    <div className="flex flex-col gap-4">
      <RowsEditor
        label={t('person.career.club')} rows={career} pointer="/player/career"
        addLabel={t('person.career.add-club')} emptyText={t('person.career.empty')}
        summary={(row) => careerSummary(row, clubs)}
        newRow={() => nextCareerRow(career, text(player.mainClub) ?? '', String(almanacYear))}
        onChange={(next) => change(['player', 'career'], next.length === 0 ? undefined : next)}
        renderRow={(row, set, index, replace) => (
          <CareerRow row={row} index={index} clubs={clubs} goalkeeper={goalkeeper} set={set} replace={replace} />
        )}
      />
      <RowsEditor
        label={t('person.career.national')} rows={national} pointer="/player/nationalTeam"
        addLabel={t('person.career.add-national')} emptyText={t('person.career.national-empty')}
        summary={(row) => nationalCareerSummary(row)}
        newRow={newNational}
        onChange={(next) => change(['player', 'nationalTeam'], next.length === 0 ? undefined : next)}
        renderRow={(row, set, index, replace) => (
          <NationalRow row={row} index={index} goalkeeper={goalkeeper} set={set} replace={replace} />
        )}
      />
    </div>
  )
}
