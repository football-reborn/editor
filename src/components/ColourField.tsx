// ColourField: a native colour input beside a hex text field; a valid value is stored as #rrggbb in lower case, and an empty
// text clears an optional colour. An unset colour shows an empty swatch with a diagonal line and the placeholder Not set.
import { useEffect, useId, useState } from 'react'

import { normaliseColour } from '../app/colour.ts'
import { t } from '../i18n/t.ts'

export function ColourField({ label, value, onChange, id, disabled, hint, error, pointer }: {
  label: string
  value: string
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  hint?: string
  error?: string
  pointer?: string
}) {
  const auto = useId()
  const fieldId = id ?? auto
  const pickId = `${fieldId}-pick`
  const [text, setText] = useState(value)
  useEffect(() => {
    if (normaliseColour(text) !== normaliseColour(value)) setText(value)
    // keep the typed text while it names the value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const colour = normaliseColour(value)
  const swatch = colour ?? '#ffffff'
  const noteId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const describedBy = [noteId, errorId].filter(Boolean).join(' ') || undefined
  return (
    <div className={`flex flex-col gap-1${error ? ' fields-span' : ''}`}>
      <label htmlFor={fieldId} className="t-label text-muted">{label}</label>
      <div className="colour-field">
        <span className={`colour-swatch-box${colour === null ? ' colour-swatch-unset' : ''}`}>
          <input
            id={pickId} className="colour-swatch" type="color" value={swatch} disabled={disabled}
            aria-label={t('colour.pick', { label })} data-pointer={pointer} data-testid={pickId}
            onChange={(e) => {
              const next = normaliseColour(e.currentTarget.value)
              if (next !== null) {
                setText(next)
                onChange(next)
              }
            }}
          />
        </span>
        <input
          id={fieldId} className="field colour-hex t-data" type="text" value={text} maxLength={7} disabled={disabled}
          placeholder={t('colour.not-set')}
          autoComplete="off" spellCheck={false} aria-describedby={describedBy} aria-invalid={error ? true : undefined}
          data-pointer={pointer} data-testid={fieldId}
          onChange={(e) => {
            const raw = e.currentTarget.value
            setText(raw)
            if (raw.trim() === '') {
              onChange('')
              return
            }
            const next = normaliseColour(raw)
            if (next !== null) onChange(next)
          }}
          onBlur={() => {
            if (text.trim() === '') {
              setText('')
              return
            }
            const next = normaliseColour(text)
            if (next === null) setText(value)
            else if (next !== text) setText(next)
          }}
        />
      </div>
      {hint && <p id={noteId} className="t-note m-0 text-muted">{hint}</p>}
      {error && <p id={errorId} role="alert" className="t-note m-0 text-danger">{error}</p>}
    </div>
  )
}
