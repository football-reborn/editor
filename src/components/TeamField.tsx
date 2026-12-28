// TeamField: a club or a national team, with a pair of toggle buttons for the kind and a picker for each.
import { useEffect, useState } from 'react'

import type { ClubHead } from '../core/types.ts'
import { t } from '../i18n/t.ts'
import { ClubField } from './ClubField.tsx'
import { CountryField } from './CountryField.tsx'

const isNation = (value: string): boolean => /^[A-Z]{3}$/.test(value)

export function TeamField({ label, value, clubs, onChange, id, disabled, hint, error, pointer }: {
  label: string
  value: string
  clubs: readonly ClubHead[]
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  hint?: string
  error?: string
  pointer?: string
}) {
  const [kind, setKind] = useState<'club' | 'nation'>(() => (isNation(value) ? 'nation' : 'club'))
  useEffect(() => {
    if (value !== '') setKind(isNation(value) ? 'nation' : 'club')
  }, [value])
  const chooseKind = (next: 'club' | 'nation') => {
    setKind(next)
    if ((next === 'nation') !== isNation(value)) onChange('')
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="chips" role="group">
        <button
          type="button" className="btn chip" aria-pressed={kind === 'club'} disabled={disabled}
          onClick={() => chooseKind('club')}
        >{t('picker.team.club')}</button>
        <button
          type="button" className="btn chip" aria-pressed={kind === 'nation'} disabled={disabled}
          onClick={() => chooseKind('nation')}
        >{t('picker.team.nation')}</button>
      </div>
      {kind === 'nation' ? (
        <CountryField label={label} id={id} value={value} onChange={onChange} disabled={disabled} hint={hint} error={error} pointer={pointer} />
      ) : (
        <ClubField label={label} id={id} value={value} clubs={clubs} onChange={onChange} disabled={disabled} hint={hint} error={error} pointer={pointer} />
      )}
    </div>
  )
}
