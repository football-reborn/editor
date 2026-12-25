// SliderControl: one of the coach's sliders as its steps, the ends named; the step chosen is the button pressed. A slider may
// also be left unset.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'

const LEVELS: readonly number[] = [1, 2, 3, 4, 5]

/** The band of a step: below neutral, neutral, above. */
export const bandOf = (level: number): 'low' | 'mid' | 'high' => (level < 3 ? 'low' : level > 3 ? 'high' : 'mid')

export function SliderControl({ id, value, onChange, levels = LEVELS, label, low, high, allowUnset = false, unsetLabel, stepLabel, pointer }: {
  id: string
  value: number | null
  onChange: (level: number | null) => void
  levels?: readonly number[]
  label?: string
  low?: string
  high?: string
  allowUnset?: boolean
  unsetLabel?: string
  stepLabel?: (level: number) => string
  pointer?: string
}) {
  const name = label ?? t(`tactics.slider.${id}` as Key)
  const lowText = low ?? t(`tactics.low.${id}` as Key)
  const highText = high ?? t(`tactics.high.${id}` as Key)
  const ariaFor = (level: number): string => (stepLabel ? stepLabel(level) : t('tactics.slider-step', { slider: name, level }))
  return (
    <div className="flex flex-col gap-1 fields-span" data-testid={`slider-${id}`} data-value={value ?? ''}>
      <span className="t-label text-muted" id={`slider-${id}-name`}>{name}</span>
      <div className="slider" role="group" aria-labelledby={`slider-${id}-name`}>
        {allowUnset && (
          <button
            type="button" className="btn chip slider-step slider-unset" data-testid={`btn-slider-${id}-unset`}
            data-pointer={pointer} aria-pressed={value === null} aria-label={t('slider.unset', { slider: name })}
            onClick={() => { if (value !== null) onChange(null) }}
          >{unsetLabel ?? t('appearance.unset')}</button>
        )}
        {levels.map((l) => (
          <button
            key={l} type="button" className="btn chip slider-step" data-testid={`btn-slider-${id}-${l}`}
            data-pointer={pointer} aria-pressed={value === l} aria-label={ariaFor(l)}
            onClick={() => { if (l !== value) onChange(l) }}
          >{l}</button>
        ))}
      </div>
      <span className="flex justify-between t-label text-muted slider-end" aria-hidden="true">
        <span>{lowText}</span><span>{highText}</span>
      </span>
    </div>
  )
}
