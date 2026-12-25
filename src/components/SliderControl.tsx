// SliderControl: one of the coach's sliders as its steps, the ends named; the step chosen is the button pressed.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'

const LEVELS: readonly number[] = [1, 2, 3, 4, 5]

/** The band of a step: below neutral, neutral, above. */
export const bandOf = (level: number): 'low' | 'mid' | 'high' => (level < 3 ? 'low' : level > 3 ? 'high' : 'mid')

export function SliderControl({ id, value, onChange, levels = LEVELS, label, low, high }: {
  id: string
  value: number
  onChange: (level: number) => void
  levels?: readonly number[]
  label?: string
  low?: string
  high?: string
}) {
  const name = label ?? t(`tactics.slider.${id}` as Key)
  const lowText = low ?? t(`tactics.low.${id}` as Key)
  const highText = high ?? t(`tactics.high.${id}` as Key)
  return (
    <div className="flex flex-col gap-1" data-testid={`slider-${id}`} data-value={value}>
      <span className="t-label text-muted" id={`slider-${id}-name`}>{name}</span>
      <div className="slider" role="group" aria-labelledby={`slider-${id}-name`}>
        {levels.map((l) => (
          <button
            key={l} type="button" className="btn chip slider-step" data-testid={`btn-slider-${id}-${l}`} aria-pressed={value === l}
            aria-label={t('tactics.slider-step', { slider: name, level: l })} onClick={() => { if (l !== value) onChange(l) }}
          >{l}</button>
        ))}
      </div>
      <span className="flex justify-between t-label text-muted slider-end" aria-hidden="true">
        <span>{lowText}</span><span>{highText}</span>
      </span>
    </div>
  )
}
