// TextArea: a labelled multi-line text input on the game's field style.
import { useId } from 'react'

export function TextArea({ label, value, onChange, id, rows = 4, placeholder, maxLength, disabled, hint, error, pointer }: {
  label: string
  value: string
  onChange: (value: string) => void
  id?: string
  rows?: number
  placeholder?: string
  maxLength?: number
  disabled?: boolean
  hint?: string
  error?: string
  pointer?: string
}) {
  const auto = useId()
  const fieldId = id ?? auto
  const noteId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const describedBy = [noteId, errorId].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex flex-col gap-1 fields-span">
      <label htmlFor={fieldId} className="t-label text-muted">{label}</label>
      <textarea
        id={fieldId} className="field field-area" rows={rows} value={value} placeholder={placeholder} maxLength={maxLength}
        disabled={disabled} aria-describedby={describedBy} aria-invalid={error ? true : undefined} data-pointer={pointer} data-testid={fieldId}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
      {hint && <p id={noteId} className="t-note m-0 text-muted">{hint}</p>}
      {error && <p id={errorId} role="alert" className="t-note m-0 text-danger">{error}</p>}
    </div>
  )
}
