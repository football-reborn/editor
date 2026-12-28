// The Club section of a club's record: names, country and founding, area, the playable switch, former names, colours and the
// crest drawn live with the game's Crest and crest.ts.
import {
  crestValues, foundedProblem, playableOf, setClubColour, setCrestField,
} from '../../app/club-edit.ts'
import type { AreaRow } from '../../app/manifest-edit.ts'
import { CLUB_CREST_CHARGES, CLUB_CREST_PARTITIONS } from '../../app/schema-values.ts'
import type { Doc } from '../../core/types.ts'
import { docs, int, isDoc, text, type Path } from '../../core/values.ts'
import { CheckField } from '../../components/CheckField.tsx'
import { ColourField } from '../../components/ColourField.tsx'
import { CountryField } from '../../components/CountryField.tsx'
import { Crest, crestClubOf } from '../../components/Crest.tsx'
import { NumberField } from '../../components/NumberField.tsx'
import { RowsEditor } from '../../components/RowsEditor.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { TextField } from '../../components/TextField.tsx'
import type { Key } from '../../i18n/en.ts'
import { t } from '../../i18n/t.ts'
import { Panel } from '../almanac-parts.tsx'

export function ClubSection({ doc, change, id, areas, almanacYear }: {
  doc: Doc
  change: (path: Path, value: unknown) => void
  id: string
  areas: readonly AreaRow[]
  almanacYear: number
}) {
  const name = text(doc.name) ?? ''
  const fullName = text(doc.fullName) ?? ''
  const shortName = text(doc.shortName) ?? ''
  const country = text(doc.country) ?? ''
  const founded = text(doc.founded) ?? ''
  const area = text(doc.area) ?? ''
  const playable = playableOf(doc)
  const formerNames = docs(doc.formerNames)
  const colours = isDoc(doc.colours) ? doc.colours : null
  const primary = text(colours?.primary) ?? ''
  const secondary = text(colours?.secondary) ?? ''
  const crestDoc = isDoc(doc.crest) ? doc.crest : null
  const crest = crestValues(doc, id)
  const partition = text(crestDoc?.partition) ?? ''
  const charge = text(crestDoc?.charge) ?? ''
  const chargeLabel = charge !== '' && CLUB_CREST_CHARGES.includes(charge)
    ? t(`crest.charge.${charge}` as Key)
    : t('club.crest.automatic')
  const foundedIssue = foundedProblem(founded, almanacYear)
  const areaKnown = area === '' || areas.some((row) => row.id === area)
  const areaOptions = [
    { value: '', label: t('club.area.none') },
    ...areas.map((row) => ({ value: row.id, label: row.name || row.id })),
    ...(area !== '' && !areaKnown ? [{ value: area, label: `${area} (${t('club.area.missing')})` }] : []),
  ]
  const setCrest = (key: string, value: string) => {
    const next = setCrestField(doc, key, value)
    change(['crest'], next.crest)
  }
  const setColour = (key: 'primary' | 'secondary', value: string) => {
    const next = setClubColour(doc, key, value)
    change(['colours'], next.colours)
  }
  return (
    <div className="flex flex-col gap-4">
      <Panel title={t('club.panel.names')} id="club-names">
        <TextField
          label={t('club.name')} value={name} pointer="/name"
          onChange={(value) => change(['name'], value)}
        />
        <TextField
          label={t('club.full-name')} value={fullName} pointer="/fullName"
          onChange={(value) => change(['fullName'], value === '' ? undefined : value)}
        />
        <TextField
          label={t('club.short-name')} value={shortName} pointer="/shortName" maxLength={4}
          hint={t('club.short-name-hint')}
          onChange={(value) => change(['shortName'], value === '' ? undefined : value)}
        />
      </Panel>
      <Panel title={t('club.panel.country')} id="club-country">
        <CountryField
          label={t('club.country')} value={country} pointer="/country"
          onChange={(code) => change(['country'], code === '' ? undefined : code)}
        />
        <TextField
          label={t('club.founded')} value={founded} pointer="/founded" hint={t('club.founded-hint')}
          error={foundedIssue === 'format'
            ? t('club.founded-format')
            : foundedIssue === 'after' ? t('club.founded-after', { year: almanacYear }) : undefined}
          onChange={(value) => change(['founded'], value === '' ? undefined : value)}
        />
        {(areas.length > 0 || area !== '') && (
          <SelectField
            label={t('club.area')} value={area} pointer="/area" options={areaOptions}
            onChange={(value) => change(['area'], value === '' ? undefined : value)}
          />
        )}
        <div className="flex flex-col gap-1 fields-span">
          <CheckField
            label={t('club.playable')} checked={playable} id="switch-club-playable" pointer="/playable"
            hint={t('club.playable-hint')}
            onChange={(on) => change(['playable'], on ? undefined : false)}
          />
        </div>
      </Panel>
      <RowsEditor<Doc>
        label={t('club.panel.former-names')} rows={formerNames} pointer="/formerNames" addLabel={t('club.former.add')}
        emptyText={t('club.former.empty')}
        newRow={() => ({})}
        onChange={(next) => change(['formerNames'], next.length === 0 ? undefined : next)}
        renderRow={(row, set, index) => (
          <>
            <TextField
              label={t('club.former.name')} value={text(row.name) ?? ''} pointer={`/formerNames/${index}/name`}
              onChange={(value) => set('name', value === '' ? undefined : value)}
            />
            <div className="fields-pair">
              <NumberField
                label={t('club.former.from')} value={int(row.from) ?? undefined} pointer={`/formerNames/${index}/from`}
                onChange={(value) => set('from', value)}
              />
              <NumberField
                label={t('club.former.to')} value={int(row.to) ?? undefined} pointer={`/formerNames/${index}/to`}
                onChange={(value) => set('to', value)}
              />
            </div>
          </>
        )}
      />
      <Panel title={t('club.panel.colours')} id="club-colours">
        <ColourField label={t('club.primary')} value={primary} pointer="/colours/primary" onChange={(value) => setColour('primary', value)} />
        <ColourField label={t('club.secondary')} value={secondary} pointer="/colours/secondary" onChange={(value) => setColour('secondary', value)} />
      </Panel>
      <Panel title={t('club.panel.crest')} id="club-crest">
        <div className="crest-preview fields-span" role="img" aria-label={t('club.crest.preview')} data-testid="crest-preview">
          <Crest club={crestClubOf(crest)} height={96} />
        </div>
        <SelectField
          label={t('club.crest.partition')} value={partition} pointer="/crest/partition"
          options={[
            { value: '', label: t('club.crest.automatic') },
            ...CLUB_CREST_PARTITIONS.map((p) => ({ value: p, label: t(`crest.partition.${p}` as Key) })),
          ]}
          onChange={(value) => setCrest('partition', value)}
        />
        <div className="fields-span">
          <details className="more-details">
            <summary className="more-details-summary t-label text-muted" data-pointer="/crest">
              {`${t('club.crest.charges')}: ${chargeLabel}`}
            </summary>
            <div className="crest-grid mt-2" role="group" aria-label={t('club.crest.charge')} data-testid="crest-charges">
              <button
                type="button" className="btn chip" aria-pressed={charge === ''} data-testid="crest-charge-auto"
                data-pointer="/crest/charge"
                onClick={() => setCrest('charge', '')}
              >{t('club.crest.automatic')}</button>
              {CLUB_CREST_CHARGES.map((c) => {
                const label = t(`crest.charge.${c}` as Key)
                return (
                  <button
                    key={c} type="button" className="crest-choice" aria-pressed={charge === c}
                    aria-label={label} data-testid={`crest-charge-${c}`}
                    onClick={() => setCrest('charge', c)}
                  >
                    <Crest club={crestClubOf({ ...crest, charge: c })} height={32} />
                    <span className="t-label">{label}</span>
                  </button>
                )
              })}
            </div>
          </details>
        </div>
      </Panel>
    </div>
  )
}
