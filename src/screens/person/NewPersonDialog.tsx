// NewPersonDialog: known name, born and nationality; the id is proposed by personId, editable, and checked for its rule and
// uniqueness. It opens the new record, where the person takes one or more profiles.
import { useMemo, useRef, useState } from 'react'

import { bornProblem, bornYear, idRuleProblem, newPersonDoc, proposePersonId, type IdProblem } from '../../app/new-person.ts'
import { flushDrafts } from '../../stores/draft.ts'
import { useAlmanacs } from '../../stores/almanacs.ts'
import { useNav } from '../../app/screens.ts'
import { CountryField } from '../../components/CountryField.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { TextField } from '../../components/TextField.tsx'
import { t } from '../../i18n/t.ts'

const idErrorKey = (problem: IdProblem, year: number | null): string | null => {
  if (problem === null) return null
  if (problem === 'required') return t('person.id.required')
  if (problem === 'rule') return t('person.id.rule')
  if (problem === 'year') return t('person.id.year', { year: year ?? '' })
  return t('person.id.taken')
}

export function NewPersonDialog({ almanacKey, takenIds, onClose }: {
  almanacKey: string
  takenIds: readonly string[]
  onClose: () => void
}) {
  const push = useNav((n) => n.push)
  const takenSet = useMemo(() => new Set(takenIds), [takenIds])
  const taken = (id: string): boolean => takenSet.has(id)
  const [known, setKnown] = useState('')
  const [born, setBorn] = useState('')
  const [nationality, setNationality] = useState('')
  const [id, setId] = useState('')
  const [idTouched, setIdTouched] = useState(false)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const detailsRef = useRef<HTMLDetailsElement>(null)

  const proposed = proposePersonId(known, born, taken)
  const shownId = idTouched ? id : proposed
  const idProblem = idRuleProblem(shownId, born, taken)
  const bornIssue = bornProblem(born)
  const birthYear = bornYear(born)
  const nameMissing = known.trim() === ''
  const nationalityMissing = nationality === ''
  const valid = !nameMissing && bornIssue === null && !nationalityMissing && idProblem === null

  const nameError = tried && nameMissing ? t('new-person.name-required') : undefined
  const bornError = tried
    ? bornIssue === 'required'
      ? t('new-person.born-required')
      : bornIssue === 'format' ? t('new-person.born-format') : undefined
    : undefined
  const nationalityError = tried && nationalityMissing ? t('new-person.nationality-required') : undefined
  const idError = tried && idProblem !== null ? idErrorKey(idProblem, birthYear) ?? undefined : undefined

  const focusFirstWrong = () => {
    const wrong: [string, boolean][] = [
      ['new-person-name', nameMissing],
      ['new-person-born', bornIssue !== null],
      ['new-person-nationality', nationalityMissing],
      ['new-person-id', idProblem !== null],
    ]
    const first = wrong.find(([, isWrong]) => isWrong)
    if (!first) return
    if (first[0] === 'new-person-id' && detailsRef.current) detailsRef.current.open = true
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
      const doc = newPersonDoc({ known, born, nationality })
      await flushDrafts()
      await useAlmanacs.getState().addDoc(almanacKey, 'people', shownId, doc)
      onClose()
      push({ name: 'record', key: almanacKey, tab: 'people', id: shownId })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      id="new-person" title={t('new-person.title')} onClose={onClose}
      foot={(
        <>
          <button type="button" className="btn btn-back" data-testid="btn-new-person-cancel" onClick={onClose}>
            {t('app.cancel')}
          </button>
          <button
            type="button" className="btn btn-primary" data-testid="btn-new-person-create"
            disabled={busy} onClick={() => { void create() }}
          >{t('new-person.create')}</button>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <TextField
          label={t('new-person.name')} value={known} onChange={setKnown} id="new-person-name" maxLength={120}
          error={nameError}
        />
        <TextField
          label={t('new-person.born')} value={born} onChange={setBorn} id="new-person-born"
          hint={t('new-person.born-hint')}
          error={bornError}
        />
        <CountryField
          label={t('new-person.nationality')} value={nationality} onChange={setNationality} id="new-person-nationality"
          error={nationalityError}
        />
        <details ref={detailsRef} className="more-details">
          <summary className="more-details-summary t-label text-muted">{t('start.more-details')}</summary>
          <div className="mt-3 flex flex-col gap-3">
            <TextField
              label={t('new-person.id')} value={shownId} id="new-person-id"
              hint={t('new-person.id-hint')} error={idError}
              onChange={(value) => { setIdTouched(true); setId(value) }}
            />
          </div>
        </details>
        {failed && <p role="alert" className="m-0 text-danger" data-testid="new-person-error">{t('new-person.failed')}</p>}
      </div>
    </Sheet>
  )
}
