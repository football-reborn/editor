// NewPersonDialog: known name, born, nationality, profile and, for a player, role, main position and main club; the id is proposed
// by personId, editable, and checked for its rule and uniqueness. It creates the smallest valid document.
import { useMemo, useState } from 'react'

import { OUTFIELD_POSITIONS, ROLES } from '../../app/schema-values.ts'
import {
  bornProblem, DEFAULT_POSITION, DEFAULT_ROLE, idRuleProblem, newPersonDoc, positionAllowed, proposePersonId,
  type IdProblem, type ProfileKind,
} from '../../app/new-person.ts'
import type { ClubHead } from '../../core/types.ts'
import { flushDrafts } from '../../stores/draft.ts'
import { useAlmanacs } from '../../stores/almanacs.ts'
import { useNav } from '../../app/screens.ts'
import { ClubField } from '../../components/ClubField.tsx'
import { CountryField } from '../../components/CountryField.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { TextField } from '../../components/TextField.tsx'
import type { Key } from '../../i18n/en.ts'
import { positionCode, t } from '../../i18n/t.ts'

const PROFILES: readonly ProfileKind[] = ['player', 'coach', 'referee']

const idErrorKey = (problem: IdProblem): string | null => {
  if (problem === null) return null
  if (problem === 'required') return t('person.id.required')
  if (problem === 'rule') return t('person.id.rule')
  if (problem === 'year') return t('person.id.year')
  return t('person.id.taken')
}

export function NewPersonDialog({ almanacKey, clubs, takenIds, almanacYear, onClose }: {
  almanacKey: string
  clubs: readonly ClubHead[]
  takenIds: readonly string[]
  almanacYear: number
  onClose: () => void
}) {
  const push = useNav((n) => n.push)
  const takenSet = useMemo(() => new Set(takenIds), [takenIds])
  const taken = (id: string): boolean => takenSet.has(id)
  const [known, setKnown] = useState('')
  const [born, setBorn] = useState('')
  const [nationality, setNationality] = useState('')
  const [profile, setProfile] = useState<ProfileKind>('player')
  const [role, setRole] = useState(DEFAULT_ROLE)
  const [mainPosition, setMainPosition] = useState(DEFAULT_POSITION)
  const [mainClub, setMainClub] = useState('')
  const [id, setId] = useState('')
  const [idTouched, setIdTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const proposed = proposePersonId(known, born, taken)
  const shownId = idTouched ? id : proposed
  const idProblem = idRuleProblem(shownId, born, taken)
  const bornIssue = bornProblem(born)
  const positionOptions = role === 'goalkeeper' ? ['GK'] : OUTFIELD_POSITIONS
  const clubExists = clubs.some((club) => club.id === mainClub)
  const valid = known.trim() !== '' && bornIssue === null && nationality !== '' && idProblem === null
    && (profile !== 'player' || (positionAllowed(role, mainPosition) && clubExists))

  const create = async () => {
    if (!valid || busy) return
    setBusy(true)
    setFailed(false)
    try {
      const doc = newPersonDoc({
        known, born, nationality, profile, role: profile === 'player' ? role : undefined,
        mainPosition: profile === 'player' ? mainPosition : undefined,
        mainClub: profile === 'player' ? mainClub : undefined,
      }, almanacYear)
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
        <SelectField
          label={t('new-person.profile')} value={profile} id="new-person-profile"
          options={PROFILES.map((p) => ({ value: p, label: t(`profile.${p}` as Key) }))}
          onChange={(value) => setProfile(value as ProfileKind)}
        />
        {profile === 'player' && (
          <>
            <SelectField
              label={t('new-person.role')} value={role} id="new-person-role"
              options={ROLES.map((r) => ({ value: r, label: t(`role.${r}` as Key) }))}
              onChange={(value) => {
                setRole(value)
                if (value === 'goalkeeper') setMainPosition('GK')
                else if (mainPosition === 'GK' || !positionAllowed(value, mainPosition)) setMainPosition(DEFAULT_POSITION)
              }}
            />
            <SelectField
              label={t('new-person.position')} value={mainPosition} id="new-person-position"
              options={positionOptions.map((p) => ({ value: p, label: positionCode(p) }))}
              onChange={setMainPosition}
            />
            <ClubField
              label={t('new-person.club')} value={mainClub} clubs={clubs} onChange={setMainClub} id="new-person-club"
              error={profile === 'player' && !clubExists && (known.trim() !== '' || mainClub !== '')
                ? t('new-person.club-required') : undefined}
            />
          </>
        )}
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
