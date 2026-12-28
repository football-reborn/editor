// CheckField: a labelled checkbox on the game's field style, with a full touch target and an optional hint under it.
import { useId } from 'react'

export function CheckField({ label, checked, onChange, id, disabled, pointer, hint }: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  id?: string
  disabled?: boolean
  pointer?: string
  hint?: string
}) {
  const auto = useId()
  const fieldId = id ?? auto
  const noteId = hint ? `${fieldId}-hint` : undefined
  const field = (
    <label htmlFor={fieldId} className="check-field">
      <input
        id={fieldId} type="checkbox" className="check-box" checked={checked} disabled={disabled}
        aria-describedby={noteId} data-pointer={pointer} data-testid={fieldId}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      <span>{label}</span>
    </label>
  )
  if (!hint) return field
  return (
    <div className="flex flex-col gap-1">
      {field}
      <p id={noteId} className="t-note m-0 text-muted">{hint}</p>
    </div>
  )
}
