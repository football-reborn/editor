// NewPersonDialog: known name, born and nationality; the id is proposed by personId, editable, and checked for its rule and
// uniqueness. It opens the new record, where the person takes one or more profiles.
import { useMemo, useState } from 'react'

import { bornProblem, idRuleProblem, newPersonDoc, proposePersonId, type IdProblem } from '../../app/new-person.ts'
import { flushDrafts } from '../../stores/draft.ts'
import { useAlmanacs } from '../../stores/almanacs.ts'
import { useNav } from '../../app/screens.ts'
import { CountryField } from '../../components/CountryField.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { TextField } from '../../components/TextField.tsx'
import { t } from '../../i18n/t.ts'

const idErrorKey = (problem: IdProblem): string | null => {
  if (problem === null) return null
  if (problem === 'required') return t('person.id.required')
  if (problem === 'rule') return t('person.id.rule')
  if (problem === 'year') return t('person.id.year')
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
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const proposed = proposePersonId(known, born, taken)
  const shownId = idTouched ? id : proposed
  const idProblem = idRuleProblem(shownId, born, taken)
  const bornIssue = bornProblem(born)
  const valid = known.trim() !== '' && bornIssue === null && nationality !== '' && idProblem === null

  const create = async () => {
    if (!valid || busy) return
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
            disabled={busy || !valid} onClick={() => { void create() }}
          >{t('new-person.create')}</button>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <TextField label={t('new-person.name')} value={known} onChange={setKnown} id="new-person-name" maxLength={120} />
        <TextField
          label={t('new-person.born')} value={born} onChange={setBorn} id="new-person-born"
          hint={t('new-person.born-hint')}
          error={bornIssue === 'format' && born.trim() !== ''
            ? t('new-person.born-format')
            : bornIssue === 'required' && known.trim() !== '' ? t('new-person.born-required') : undefined}
        />
        <CountryField
          label={t('new-person.nationality')} value={nationality} onChange={setNationality} id="new-person-nationality"
          error={known.trim() !== '' && nationality === '' ? t('new-person.nationality-required') : undefined}
        />
        <TextField
          label={t('new-person.id')} value={shownId} id="new-person-id"
          hint={t('new-person.id-hint')}
          error={(known.trim() !== '' || idTouched) && idProblem !== null ? idErrorKey(idProblem) ?? undefined : undefined}
          onChange={(value) => { setIdTouched(true); setId(value) }}
        />
        {failed && <p role="alert" className="m-0 text-danger" data-testid="new-person-error">{t('new-person.failed')}</p>}
      </div>
    </Sheet>
  )
}
