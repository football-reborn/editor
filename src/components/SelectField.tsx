// SelectField: a labelled select on the game's field style.
import { useId } from 'react'

export interface SelectOption {
  value: string
  label: string
}

export function SelectField({ label, value, options, onChange, id, disabled, pointer }: {
  label: string
  value: string
  options: readonly SelectOption[]
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  pointer?: string
}) {
  const auto = useId()
  const fieldId = id ?? auto
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={fieldId} className="t-label text-muted">{label}</label>
      <select
        id={fieldId} className="field" value={value} disabled={disabled} data-pointer={pointer} data-testid={fieldId}
        onChange={(e) => onChange(e.currentTarget.value)}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}
