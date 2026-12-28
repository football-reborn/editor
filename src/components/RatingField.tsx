// RatingField: a range slider and a number from 0 to 255, with the half-star value beside it: 0–13 is 0.5, then +0.5 every 19
// from 14, so 242–255 is 7.
import { useEffect, useId, useState } from 'react'

import { clampRating, starsOfRating } from '../app/ratings.ts'
import { t } from '../i18n/t.ts'
import { parseInteger } from './NumberField.tsx'
import { CatValue } from './Stars.tsx'

const clamp = clampRating

export function RatingField({ label, value, onChange, id, disabled, pointer, hint }: {
  label: string
  value: number
  onChange: (value: number) => void
  id?: string
  disabled?: boolean
  pointer?: string
  hint?: string
}) {
  const auto = useId()
  const fieldId = id ?? auto
  const [text, setText] = useState(() => String(value))
  useEffect(() => {
    if (parseInteger(text) !== value) setText(String(value))
  }, [value])
  const typed = (raw: string) => {
    setText(raw)
    const n = parseInteger(raw)
    if (n !== undefined) onChange(clamp(n))
  }
  return (
    <div className="flex flex-col gap-1" data-testid={`rating-${fieldId}`}>
      <span className="t-label text-muted" id={`${fieldId}-label`}>{label}</span>
      <div className="rating-field">
        <input
          className="rating-range" type="range" min={0} max={255} step={1} value={value} disabled={disabled}
          aria-label={t('rating.range-label', { label })} data-pointer={pointer} data-testid={`${fieldId}-range`}
          onChange={(e) => onChange(clamp(Number(e.currentTarget.value)))}
        />
        <input
          id={fieldId} className="field rating-number t-data" type="text" inputMode="numeric" value={text} disabled={disabled}
          aria-label={t('rating.number-label', { label })} data-pointer={pointer} data-testid={fieldId}
          onChange={(e) => typed(e.currentTarget.value)}
        />
        <CatValue stars={starsOfRating(value)} testId={`${fieldId}-stars`} />
      </div>
      {hint && <p className="t-note m-0 text-muted">{hint}</p>}
    </div>
  )
}
