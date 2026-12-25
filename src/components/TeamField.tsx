// TeamField: a club or a national team, with a picker for each kind.
import { useEffect, useState } from 'react'

import type { ClubHead } from '../core/types.ts'
import { t } from '../i18n/t.ts'
import { ClubField } from './ClubField.tsx'
import { CountryField } from './CountryField.tsx'
import { SelectField } from './SelectField.tsx'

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
  return (
    <div className="flex flex-col gap-2">
      <SelectField
        label={t('picker.team-kind')} id={id ? `${id}-kind` : undefined} disabled={disabled} pointer={pointer}
        value={kind} options={[
          { value: 'club', label: t('picker.team.club') },
          { value: 'nation', label: t('picker.team.nation') },
        ]}
        onChange={(next) => {
          const chosen = next === 'nation' ? 'nation' : 'club'
          setKind(chosen)
          if ((chosen === 'nation') !== isNation(value)) onChange('')
        }}
      />
      {kind === 'nation' ? (
        <CountryField label={label} id={id} value={value} onChange={onChange} disabled={disabled} hint={hint} error={error} pointer={pointer} />
      ) : (
        <ClubField label={label} id={id} value={value} clubs={clubs} onChange={onChange} disabled={disabled} hint={hint} error={error} pointer={pointer} />
      )}
    </div>
  )
}
