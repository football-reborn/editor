// CheckField: a labelled checkbox on the game's field style, with a full touch target.
import { useId } from 'react'

export function CheckField({ label, checked, onChange, id, disabled, pointer }: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  id?: string
  disabled?: boolean
  pointer?: string
}) {
  const auto = useId()
  const fieldId = id ?? auto
  return (
    <label htmlFor={fieldId} className="check-field">
      <input
        id={fieldId} type="checkbox" className="check-box" checked={checked} disabled={disabled}
        data-pointer={pointer} data-testid={fieldId}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      <span>{label}</span>
    </label>
  )
}
