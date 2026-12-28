// NewClubDialog: name, country, founding date, colours and, when the manifest has areas, an area; the id is proposed by clubId,
// editable, and checked for its rule and uniqueness. It creates the smallest valid club document.
import { useMemo, useRef, useState } from 'react'

import { normaliseColour } from '../../app/colour.ts'
import { clubIdHasYear, clubIdProblem, foundedProblem, newClubDoc, proposeClubId } from '../../app/club-edit.ts'
import type { AreaRow } from '../../app/manifest-edit.ts'
import type { IdProblem } from '../../app/new-person.ts'
import { useNav } from '../../app/screens.ts'
import { ColourField } from '../../components/ColourField.tsx'
import { CountryField } from '../../components/CountryField.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { TextField } from '../../components/TextField.tsx'
import { flushDrafts } from '../../stores/draft.ts'
import { useAlmanacs } from '../../stores/almanacs.ts'
import { t } from '../../i18n/t.ts'

const idErrorKey = (problem: IdProblem, year: number | null): string | null => {
  if (problem === null) return null
  if (problem === 'required') return t('new-club.id.required')
  if (problem === 'rule') return t('new-club.id.rule')
  if (problem === 'year') return t('new-club.id.year', { year: year ?? '' })
  return t('new-club.id.taken')
}

export function NewClubDialog({ almanacKey, takenIds, areas, almanacYear, onClose }: {
  almanacKey: string
  takenIds: readonly string[]
  areas: readonly AreaRow[]
  almanacYear: number
  onClose: () => void
}) {
  const push = useNav((n) => n.push)
  const takenSet = useMemo(() => new Set(takenIds), [takenIds])
  const taken = (id: string): boolean => takenSet.has(id)
  const [name, setName] = useState('')
  const [country, setCountry] = useState('')
  const [founded, setFounded] = useState('')
  const [primary, setPrimary] = useState('#ffffff')
  const [secondary, setSecondary] = useState('')
  const [area, setArea] = useState('')
  const [id, setId] = useState('')
  const [idTouched, setIdTouched] = useState(false)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const detailsRef = useRef<HTMLDetailsElement>(null)

  const proposed = proposeClubId(name, founded, taken)
  const shownId = idTouched ? id : proposed
  const idProblem = clubIdProblem(shownId, founded, taken)
  const foundedIssue = foundedProblem(founded, almanacYear)
  const foundedYear = /^(\d{4})/.exec(founded.trim())?.[1] ?? null
  const idNeedsYear = founded.trim() === '' && clubIdHasYear(shownId)
  const nameMissing = name.trim() === ''
  const countryMissing = country === ''
  const primaryMissing = normaliseColour(primary) === null
  const valid = !nameMissing && !countryMissing && foundedIssue === null && !idNeedsYear && idProblem === null && !primaryMissing

  const nameError = tried && nameMissing ? t('new-club.name-required') : undefined
  const countryError = tried && countryMissing ? t('new-club.country-required') : undefined
  const foundedError = tried
    ? foundedIssue === 'format'
      ? t('new-club.founded-format')
      : foundedIssue === 'after'
        ? t('new-club.founded-after', { year: almanacYear })
        : idNeedsYear ? t('new-club.founded-required') : undefined
    : undefined
  const primaryError = tried && primaryMissing ? t('new-club.primary-required') : undefined
  const idError = tried && !idNeedsYear && idProblem !== null
    ? idErrorKey(idProblem, foundedYear === null ? null : Number(foundedYear)) ?? undefined
    : undefined

  const focusFirstWrong = () => {
    const wrong: [string, boolean][] = [
      ['new-club-name', nameMissing],
      ['new-club-country', countryMissing],
      ['new-club-founded', foundedIssue !== null || idNeedsYear],
      ['new-club-primary', primaryMissing],
      ['new-club-id', idProblem !== null],
    ]
    const first = wrong.find(([, isWrong]) => isWrong)
    if (!first) return
    if (first[0] === 'new-club-id' && detailsRef.current) detailsRef.current.open = true
    document.getElementById(first[0])?.focus()
  }

  const create = async () => {
    if (busy) return
    setTried(true)
    if (!valid) {
      focusFirstWrong()
      return
    }
    setBusy(true)
    setFailed(false)
    try {
      const doc = newClubDoc({ name, country, founded, primary, secondary, area })
      await flushDrafts()
      await useAlmanacs.getState().addDoc(almanacKey, 'clubs', shownId, doc)
      onClose()
      push({ name: 'record', key: almanacKey, tab: 'clubs', id: shownId })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      id="new-club" title={t('new-club.title')} onClose={onClose}
      foot={(
        <>
          <button type="button" className="btn btn-back" data-testid="btn-new-club-cancel" onClick={onClose}>
            {t('app.cancel')}
          </button>
          <button
            type="button" className="btn btn-primary" data-testid="btn-new-club-create"
            disabled={busy} onClick={() => { void create() }}
          >{t('new-club.create')}</button>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <TextField
          label={t('new-club.name')} value={name} onChange={setName} id="new-club-name" maxLength={120}
          error={nameError}
        />
        <CountryField
          label={t('new-club.country')} value={country} onChange={setCountry} id="new-club-country"
          error={countryError}
        />
        <TextField
          label={t('new-club.founded')} value={founded} onChange={setFounded} id="new-club-founded"
          hint={t('new-club.founded-hint')} error={foundedError}
        />
        <ColourField
          label={t('new-club.primary')} value={primary} onChange={setPrimary} id="new-club-primary"
          error={primaryError}
        />
        <ColourField label={t('new-club.secondary')} value={secondary} onChange={setSecondary} id="new-club-secondary" />
        {areas.length > 0 && (
          <SelectField
            label={t('new-club.area')} value={area} id="new-club-area"
            options={[{ value: '', label: t('club.area.none') }, ...areas.map((a) => ({ value: a.id, label: a.name || a.id }))]}
            onChange={setArea}
          />
        )}
        <details ref={detailsRef} className="more-details">
          <summary className="more-details-summary t-label text-muted">{t('start.more-details')}</summary>
          <div className="mt-3 flex flex-col gap-3">
            <TextField
              label={t('new-club.id')} value={shownId} id="new-club-id"
              hint={t('new-club.id-hint')} error={idError}
              onChange={(value) => { setIdTouched(true); setId(value) }}
            />
          </div>
        </details>
        {failed && <p role="alert" className="m-0 text-danger" data-testid="new-club-error">{t('new-club.failed')}</p>}
      </div>
    </Sheet>
  )
}
