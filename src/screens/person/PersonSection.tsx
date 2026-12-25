// The Person section of a person's record: the six names, born and died, nationality, other nationalities, the three profile
// switches and the appearance fields. Every control carries its JSON Pointer in data-pointer.
import { useState } from 'react'

import { APPEARANCE } from '../../app/schema-values.ts'
import {
  addOtherNationality, appearanceOf, bornOf, firstClubId, otherNationalitiesOf, removeOtherNationality,
  setAppearanceField, setProfile,
} from '../../app/person-edit.ts'
import { smallestProfile, type ProfileKind } from '../../app/new-person.ts'
import type { ClubHead, Doc } from '../../core/types.ts'
import { int, isDoc, text, type Path } from '../../core/values.ts'
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx'
import { CountryField } from '../../components/CountryField.tsx'
import { NumberField } from '../../components/NumberField.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { TextArea } from '../../components/TextArea.tsx'
import { TextField } from '../../components/TextField.tsx'
import { countryName } from '../../i18n/countries.ts'
import type { Key } from '../../i18n/en.ts'
import { t } from '../../i18n/t.ts'
import { Panel } from '../almanac-parts.tsx'

const PROFILES: readonly ProfileKind[] = ['player', 'coach', 'referee']

const appearanceLabel = (field: keyof typeof APPEARANCE, value: string): string =>
  field === 'hairColour' || field === 'beardColour'
    ? t(`appearance.colour.${value}` as Key)
    : t(`appearance.${field}.${value}` as Key)

export function PersonSection({ doc, change, almanacYear, clubs, displayName }: {
  doc: Doc
  change: (path: Path, value: unknown) => void
  almanacYear: number
  clubs: readonly ClubHead[]
  displayName: string
}) {
  const [removing, setRemoving] = useState<ProfileKind | null>(null)
  const name = isDoc(doc.name) ? doc.name : null
  const appearance = appearanceOf(doc)
  const nationalities = otherNationalitiesOf(doc)
  const nameField = (key: string, label: string, optional: boolean) => (
    <TextField
      key={key} label={label} value={text(name?.[key]) ?? ''} pointer={`/name/${key}`}
      onChange={(value) => change(['name', key], optional && value === '' ? undefined : value)}
    />
  )
  const setApp = (key: string, value: unknown) => {
    const next = setAppearanceField(doc, key, value)
    change(['appearance'], next.appearance)
  }
  const select = (field: keyof typeof APPEARANCE, label: string) => (
    <SelectField
      key={field} label={label} value={text(appearance?.[field]) ?? ''} pointer={`/appearance/${field}`}
      options={[
        { value: '', label: t('appearance.unset') },
        ...APPEARANCE[field].map((value) => ({ value, label: appearanceLabel(field, value) })),
      ]}
      onChange={(value) => setApp(field, value === '' ? undefined : value)}
    />
  )
  const addNationality = (code: string) => {
    if (code === '') return
    const next = addOtherNationality(doc, code)
    if (next !== doc) change(['otherNationalities'], next.otherNationalities)
  }
  const removeNationality = (index: number) => {
    const next = removeOtherNationality(doc, index)
    if (next !== doc) change(['otherNationalities'], next.otherNationalities)
  }
  const toggleProfile = (kind: ProfileKind) => {
    const on = isDoc(doc[kind])
    if (on) {
      setRemoving(kind)
      return
    }
    change([kind], smallestProfile(kind, { born: bornOf(doc), almanacYear, mainClub: firstClubId(clubs) }))
  }
  return (
    <div className="flex flex-col gap-4">
      <Panel title={t('person.panel.names')} id="person-names">
        {nameField('known', t('person.name.known'), false)}
        {nameField('given', t('person.name.given'), true)}
        {nameField('family', t('person.name.family'), true)}
        {nameField('full', t('person.name.full'), true)}
        {nameField('native', t('person.name.native'), true)}
        {nameField('nickname', t('person.name.nickname'), true)}
      </Panel>
      <Panel title={t('person.panel.birth')} id="person-birth">
        <TextField
          label={t('person.born')} value={text(doc.born) ?? ''} pointer="/born" hint={t('person.born-hint')}
          onChange={(value) => change(['born'], value === '' ? undefined : value)}
        />
        <TextField
          label={t('person.died')} value={text(doc.died) ?? ''} pointer="/died" hint={t('person.born-hint')}
          onChange={(value) => change(['died'], value === '' ? undefined : value)}
        />
      </Panel>
      <Panel title={t('person.panel.nationality')} id="person-nationality">
        <CountryField
          label={t('person.nationality')} value={text(doc.nationality) ?? ''} pointer="/nationality"
          onChange={(code) => change(['nationality'], code === '' ? undefined : code)}
        />
      </Panel>
      <Panel title={t('person.panel.other-nationalities')} id="person-other-nationalities">
        {nationalities.length > 0 && (
          <ul className="chips m-0 list-none p-0" data-testid="other-nationalities">
            {nationalities.map((code, index) => (
              <li key={code} className="person-chip tag tag-quiet flex items-center gap-2">
                <span>{countryName(code)} <span className="t-data text-muted">{code}</span></span>
                <button
                  type="button" className="btn-text person-chip-remove" data-pointer={`/otherNationalities/${index}`}
                  aria-label={t('person.remove-nationality', { country: countryName(code) })}
                  onClick={() => removeNationality(index)}
                >{t('person.remove')}</button>
              </li>
            ))}
          </ul>
        )}
        <CountryField
          key={nationalities.length} label={t('person.add-nationality')} value="" pointer="/otherNationalities"
          onChange={addNationality}
        />
      </Panel>
      <Panel title={t('person.panel.profiles')} id="person-profiles">
        <div className="chips" role="group" aria-labelledby="person-profiles-h">
          {PROFILES.map((kind) => {
            const on = isDoc(doc[kind])
            return (
              <button
                key={kind} type="button" role="switch" aria-checked={on} className="btn chip"
                data-pointer={`/${kind}`} data-testid={`switch-profile-${kind}`} onClick={() => toggleProfile(kind)}
              >{t(`profile.${kind}` as Key)}</button>
            )
          })}
        </div>
      </Panel>
      <Panel title={t('person.panel.appearance')} id="person-appearance">
        <NumberField
          label={t('appearance.height')} value={int(appearance?.height) ?? undefined} pointer="/appearance/height"
          onChange={(value) => setApp('height', value)}
        />
        {select('build', t('appearance.build'))}
        {select('hairStyle', t('appearance.hairStyle'))}
        {select('hairColour', t('appearance.hairColour'))}
        {select('beardStyle', t('appearance.beardStyle'))}
        {select('beardColour', t('appearance.beardColour'))}
        {select('skinTone', t('appearance.skinTone'))}
        <TextArea
          label={t('appearance.features')} value={text(appearance?.features) ?? ''} rows={2} maxLength={500}
          pointer="/appearance/features"
          onChange={(value) => setApp('features', value === '' ? undefined : value)}
        />
      </Panel>
      {removing && (
        <ConfirmDialog
          id="remove-profile" title={t('person.remove-profile-title', { profile: t(`profile.${removing}` as Key) })}
          text={t('person.remove-profile-text', { profile: t(`profile.${removing}` as Key), name: displayName })}
          confirm={t('person.remove')} busy={false} error={null}
          onConfirm={() => { change([removing], undefined); setRemoving(null) }} onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  )
}
