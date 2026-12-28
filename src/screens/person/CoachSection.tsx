// The Coach section of a person's record: stature, formation and other formations, the ten characteristics as segmented
// choices, the teams coached and the honours won as coach.
import { useEffect, useState } from 'react'

import {
  addOtherFormation, otherFormationsOf, removeOtherFormation, setTeamChoice,
} from '../../app/person-edit.ts'
import { spellSummary } from '../../app/row-summaries.ts'
import { COACH_SLIDERS, COACH_TRAITS, FORMATIONS } from '../../app/schema-values.ts'
import type { ClubHead, Doc } from '../../core/types.ts'
import { docs, int, isDoc, text } from '../../core/values.ts'
import { CheckField } from '../../components/CheckField.tsx'
import { ClubField } from '../../components/ClubField.tsx'
import { CountryField } from '../../components/CountryField.tsx'
import { NumberField } from '../../components/NumberField.tsx'
import { RatingField } from '../../components/RatingField.tsx'
import { RowsEditor } from '../../components/RowsEditor.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { SliderControl } from '../../components/SliderControl.tsx'
import type { Key } from '../../i18n/en.ts'
import { t } from '../../i18n/t.ts'
import { Panel } from '../almanac-parts.tsx'
import { HonoursRows } from './HonoursRows.tsx'

const TRAIT_LEVELS: readonly number[] = [-2, -1, 0, 1, 2]
const NATION = /^[A-Z]{3}$/

function SpellRow({ row, index, clubs, set, replace }: {
  row: Doc
  index: number
  clubs: readonly ClubHead[]
  set: (key: string, value: unknown) => void
  replace: (row: Doc) => void
}) {
  const base = `/coach/spells/${index}`
  const team = text(row.team) ?? ''
  const teamName = text(row.teamName) ?? ''
  const [kind, setKind] = useState<'club' | 'nation'>(() => (NATION.test(team) ? 'nation' : 'club'))
  useEffect(() => {
    if (team !== '') setKind(NATION.test(team) ? 'nation' : 'club')
  }, [team])
  const pointer = teamName !== '' && team === '' ? `${base}/teamName` : `${base}/team`
  const switchKind = (next: 'club' | 'nation') => {
    if (next === kind) return
    setKind(next)
    if (team !== '' && ((next === 'nation') !== NATION.test(team))) {
      const nextRow: Doc = { ...row }
      delete nextRow.team
      replace(nextRow)
    }
  }
  return (
    <>
      <div className="chips fields-span" role="group">
        <button
          type="button" className="btn chip" aria-pressed={kind === 'club'}
          onClick={() => switchKind('club')}
        >{t('picker.team.club')}</button>
        <button
          type="button" className="btn chip" aria-pressed={kind === 'nation'}
          onClick={() => switchKind('nation')}
        >{t('picker.team.nation')}</button>
      </div>
      {kind === 'nation' ? (
        <CountryField
          label={t('person.coach.spell-team')} value={team} freeValue={teamName} pointer={pointer}
          onChange={(value) => replace(setTeamChoice(row, 'team', value))}
          onFree={(name) => replace(setTeamChoice(row, 'teamName', name))}
        />
      ) : (
        <ClubField
          label={t('person.coach.spell-team')} value={team} clubs={clubs} freeValue={teamName} pointer={pointer}
          onChange={(value) => replace(setTeamChoice(row, 'team', value))}
          onFree={(name) => replace(setTeamChoice(row, 'teamName', name))}
        />
      )}
      <div className="fields-pair">
        <NumberField
          label={t('person.coach.from')} value={int(row.from) ?? undefined} pointer={`${base}/from`}
          onChange={(value) => set('from', value)}
        />
        <NumberField
          label={t('person.coach.to')} value={int(row.to) ?? undefined} pointer={`${base}/to`}
          onChange={(value) => set('to', value)}
        />
      </div>
      <CheckField
        label={t('person.coach.caretaker')} checked={row.caretaker === true} pointer={`${base}/caretaker`}
        onChange={(checked) => set('caretaker', checked ? true : undefined)}
      />
    </>
  )
}

export function CoachSection({ doc, change, almanacKey, clubs }: {
  doc: Doc
  change: (path: readonly (string | number)[], value: unknown) => void
  almanacKey: string
  clubs: readonly ClubHead[]
}) {
  const coach = isDoc(doc.coach) ? doc.coach : null
  if (!coach) return null
  const formation = text(coach.formation) ?? ''
  const others = otherFormationsOf(coach)
  const characteristics = isDoc(coach.characteristics) ? coach.characteristics : null
  const spells = docs(coach.spells)
  const honours = docs(coach.honours)
  const setFormation = (value: string) => {
    const next: Doc = { ...coach }
    if (value === '') delete next.formation
    else {
      next.formation = value
      const rest = others.filter((f) => f !== value)
      if (rest.length === 0) delete next.otherFormations
      else next.otherFormations = rest
    }
    change(['coach'], next)
  }
  const setCharacteristic = (id: string, level: number | null) => {
    const current = isDoc(coach.characteristics) ? { ...coach.characteristics } : {}
    if (level === null) delete current[id]
    else current[id] = level
    const next: Doc = { ...coach }
    if (Object.keys(current).length === 0) delete next.characteristics
    else next.characteristics = current
    change(['coach'], next)
  }
  const addable = FORMATIONS.filter((f) => f !== formation && !others.includes(f))
  return (
    <div className="flex flex-col gap-4">
      <Panel title={t('person.panel.coach')} id="coach-general">
        <RatingField
          label={t('person.stature')} value={int(coach.stature) ?? 0} pointer="/coach/stature"
          hint={t('person.coach.stature-hint')}
          onChange={(value) => change(['coach', 'stature'], value)}
        />
        <SelectField
          label={t('person.coach.formation')} value={formation} pointer="/coach/formation"
          options={[
            { value: '', label: t('appearance.unset') },
            ...FORMATIONS.map((f) => ({ value: f, label: t(`formation.${f}` as Key) })),
          ]}
          onChange={setFormation}
        />
      </Panel>
      <Panel title={t('person.panel.formations')} id="coach-formations">
        {others.length > 0 && (
          <ul className="chips fields-span m-0 list-none p-0" data-testid="coach-other-formations">
            {others.map((value, index) => (
              <li key={value} className="person-chip tag tag-quiet flex items-center gap-2">
                <span>{t(`formation.${value}` as Key)}</span>
                <button
                  type="button" className="btn-text person-chip-remove" data-pointer={`/coach/otherFormations/${index}`}
                  aria-label={t('person.coach.remove-formation', { formation: t(`formation.${value}` as Key) })}
                  onClick={() => change(['coach'], removeOtherFormation(coach, index))}
                >{t('person.remove')}</button>
              </li>
            ))}
          </ul>
        )}
        <SelectField
          key={others.length} label={t('person.coach.add-formation')} value="" pointer="/coach/otherFormations"
          options={[
            { value: '', label: t('person.coach.choose-formation') },
            ...addable.map((f) => ({ value: f, label: t(`formation.${f}` as Key) })),
          ]}
          onChange={(value) => { if (value !== '') change(['coach'], addOtherFormation(coach, value)) }}
        />
      </Panel>
      <Panel title={t('person.panel.characteristics')} id="coach-characteristics">
        <p className="t-note m-0 text-muted fields-span">{t('person.coach.sliders-hint')}</p>
        {COACH_SLIDERS.map((id) => (
          <SliderControl
            key={id} id={id} value={int(characteristics?.[id]) ?? null}
            pointer={`/coach/characteristics/${id}`}
            onChange={(level) => setCharacteristic(id, level)}
          />
        ))}
        {COACH_TRAITS.map((id) => {
          const label = t(`coach.char.${id}` as Key)
          return (
            <SliderControl
              key={id} id={id} value={int(characteristics?.[id]) ?? null} levels={TRAIT_LEVELS} label={label}
              low={t(`coach.char.${id}.low` as Key)} high={t(`coach.char.${id}.high` as Key)}
              stepLabel={(level) => t('coach.step', { slider: label, level })}
              pointer={`/coach/characteristics/${id}`}
              onChange={(level) => setCharacteristic(id, level)}
            />
          )
        })}
      </Panel>
      <RowsEditor<Doc>
        label={t('person.coach.spells')} rows={spells} pointer="/coach/spells" addLabel={t('person.coach.add-spell')}
        emptyText={t('person.coach.spells-empty')}
        summary={(row) => spellSummary(row, clubs)}
        newRow={() => ({})}
        onChange={(next) => change(['coach', 'spells'], next.length === 0 ? undefined : next)}
        renderRow={(row, set, index, replace) => (
          <SpellRow row={row} index={index} clubs={clubs} set={set} replace={replace} />
        )}
      />
      <HonoursRows
        almanacKey={almanacKey} clubs={clubs} rows={honours} pointer="/coach/honours"
        label={t('person.panel.honours')} addLabel={t('person.honours.add')}
        onChange={(next) => change(['coach', 'honours'], next.length === 0 ? undefined : next)}
      />
    </div>
  )
}
