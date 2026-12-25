// The Career section of a person's record: the club seasons and the national-team spans. A row switches between the almanac's
// club or country and a free name by replacing one key with the other; a new club row proposes the next season and same club.
import { nextCareerRow } from '../../app/person-edit.ts'
import { careerSummary, nationalCareerSummary } from '../../app/row-summaries.ts'
import type { ClubHead, Doc } from '../../core/types.ts'
import { docs, int, isDoc, text } from '../../core/values.ts'
import { CheckField } from '../../components/CheckField.tsx'
import { ClubField } from '../../components/ClubField.tsx'
import { CountryField } from '../../components/CountryField.tsx'
import { NumberField } from '../../components/NumberField.tsx'
import { RowsEditor } from '../../components/RowsEditor.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { TextField } from '../../components/TextField.tsx'
import { t } from '../../i18n/t.ts'


function CareerRow({ row, index, clubs, set, replace }: {
  row: Doc
  index: number
  clubs: readonly ClubHead[]
  set: (key: string, value: unknown) => void
  replace: (row: Doc) => void
}) {
  const base = `/player/career/${index}`
  const free = !Object.hasOwn(row, 'club')
  const switchKind = (kind: string) => {
    const next: Doc = { ...row }
    if (kind === 'free') {
      delete next.club
      if (!Object.hasOwn(next, 'clubName')) next.clubName = ''
    } else {
      delete next.clubName
      if (!Object.hasOwn(next, 'club')) next.club = ''
    }
    replace(next)
  }
  return (
    <>
      <TextField
        label={t('person.career.season')} value={text(row.season) ?? ''} pointer={`${base}/season`}
        placeholder="1998/99" onChange={(value) => set('season', value === '' ? undefined : value)}
      />
      <SelectField
        label={t('person.career.club-kind')} value={free ? 'free' : 'club'} pointer={base}
        options={[
          { value: 'club', label: t('person.career.club-in-almanac') },
          { value: 'free', label: t('person.career.club-free') },
        ]}
        onChange={switchKind}
      />
      {free ? (
        <TextField
          label={t('person.career.club-name')} value={text(row.clubName) ?? ''} pointer={`${base}/clubName`}
          onChange={(value) => set('clubName', value === '' ? undefined : value)}
        />
      ) : (
        <ClubField
          label={t('person.career.club-in-almanac')} value={text(row.club) ?? ''} clubs={clubs}
          pointer={`${base}/club`} onChange={(value) => set('club', value)}
        />
      )}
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
      <NumberField
        label={t('person.career.conceded')} value={int(row.conceded) ?? undefined} pointer={`${base}/conceded`}
        onChange={(value) => set('conceded', value)}
      />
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

function NationalRow({ row, index, set, replace }: {
  row: Doc
  index: number
  set: (key: string, value: unknown) => void
  replace: (row: Doc) => void
}) {
  const base = `/player/nationalTeam/${index}`
  const free = !Object.hasOwn(row, 'team')
  const switchKind = (kind: string) => {
    const next: Doc = { ...row }
    if (kind === 'free') {
      delete next.team
      if (!Object.hasOwn(next, 'teamName')) next.teamName = ''
    } else {
      delete next.teamName
      if (!Object.hasOwn(next, 'team')) next.team = ''
    }
    replace(next)
  }
  return (
    <>
      <SelectField
        label={t('person.career.nation-kind')} value={free ? 'free' : 'nation'} pointer={base}
        options={[
          { value: 'nation', label: t('person.career.nation') },
          { value: 'free', label: t('person.career.nation-free') },
        ]}
        onChange={switchKind}
      />
      {free ? (
        <TextField
          label={t('person.career.team-name')} value={text(row.teamName) ?? ''} pointer={`${base}/teamName`}
          onChange={(value) => set('teamName', value === '' ? undefined : value)}
        />
      ) : (
        <CountryField
          label={t('person.career.nation')} value={text(row.team) ?? ''} pointer={`${base}/team`}
          onChange={(value) => set('team', value)}
        />
      )}
      <TextField
        label={t('person.career.squad')} value={text(row.squad) ?? ''} pointer={`${base}/squad`}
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
      <NumberField
        label={t('person.career.conceded')} value={int(row.conceded) ?? undefined} pointer={`${base}/conceded`}
        onChange={(value) => set('conceded', value)}
      />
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
        addLabel={t('person.career.add-club')}
        summary={(row) => careerSummary(row, clubs)}
        newRow={() => nextCareerRow(career, text(player.mainClub) ?? '', String(almanacYear))}
        onChange={(next) => change(['player', 'career'], next.length === 0 ? undefined : next)}
        renderRow={(row, set, index, replace) => (
          <CareerRow row={row} index={index} clubs={clubs} set={set} replace={replace} />
        )}
      />
      <RowsEditor
        label={t('person.career.national')} rows={national} pointer="/player/nationalTeam"
        addLabel={t('person.career.add-national')} summary={(row) => nationalCareerSummary(row)}
        newRow={newNational}
        onChange={(next) => change(['player', 'nationalTeam'], next.length === 0 ? undefined : next)}
        renderRow={(row, set, index, replace) => (
          <NationalRow row={row} index={index} set={set} replace={replace} />
        )}
      />
    </div>
  )
}
