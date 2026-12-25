// The Ratings section of a person's record: the radar of the five visible categories and the 60 sub-attributes in six
// collapsible groups, each with its mean, a set-all control and its own optional rating.
import { useEffect, useState } from 'react'

import {
  categoryMeanRating, categoryRatingOf, setAllAttributes, setAttribute, setCategoryRating,
} from '../../app/person-edit.ts'
import { ratingCategoryOfPointer, starsOfRating } from '../../app/ratings.ts'
import { ATTRIBUTES, ATTRIBUTE_CATEGORIES, RADAR_CATEGORIES } from '../../app/schema-values.ts'
import type { Doc } from '../../core/types.ts'
import { int, isDoc, text } from '../../core/values.ts'
import { CatValue } from '../../components/Stars.tsx'
import { Radar } from '../../components/Radar.tsx'
import { RatingField } from '../../components/RatingField.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { useWide } from '../../components/useWide.ts'
import { attrLabel, catLabel, t } from '../../i18n/t.ts'
import { Panel } from '../almanac-parts.tsx'

function RatingGroup({ player, category, change, wide, focus }: {
  player: Doc
  category: string
  change: (path: readonly (string | number)[], value: unknown) => void
  wide: boolean
  focus: boolean
}) {
  const [open, setOpen] = useState(() => wide || focus)
  useEffect(() => { if (wide || focus) setOpen(true) }, [wide, focus])
  const [bulk, setBulk] = useState(() => categoryMeanRating(player, category))
  const attributes = isDoc(player.attributes) && isDoc(player.attributes[category]) ? player.attributes[category] as Doc : null
  const mean = categoryMeanRating(player, category)
  const own = categoryRatingOf(player, category)
  const mode = own === undefined ? 'auto' : 'value'
  const bodyId = `rating-group-${category}-body`
  const label = catLabel(category)
  const setOwn = (value: number | undefined) => change(['player'], setCategoryRating(player, category, value))
  return (
    <section className="panel flex flex-col gap-2" data-testid={`rating-group-${category}`}>
      <button
        type="button" className="rating-group-head" aria-expanded={open} aria-controls={bodyId}
        data-pointer={`/player/attributes/${category}`} data-testid={`rating-toggle-${category}`}
        onClick={() => setOpen(!open)}
      >
        <span>{label}</span>
        <CatValue stars={starsOfRating(mean)} testId={`rating-mean-${category}`} />
      </button>
      {open && (
        <div id={bodyId} className="flex flex-col gap-3">
          <div className="rating-group-bulk">
            <RatingField
              label={t('ratings.set-all-label')} value={bulk} pointer={`/player/attributes/${category}`}
              onChange={setBulk}
            />
            <button
              type="button" className="btn btn-back" data-pointer={`/player/attributes/${category}`}
              data-testid={`rating-set-all-${category}`} onClick={() => change(['player'], setAllAttributes(player, category, bulk))}
            >{t('ratings.set-all')}</button>
          </div>
          <SelectField
            label={t('ratings.category-rating', { category: label })} value={mode} pointer={`/player/categories/${category}`}
            options={[
              { value: 'auto', label: t('ratings.automatic') },
              { value: 'value', label: t('ratings.value') },
            ]}
            onChange={(value) => setOwn(value === 'auto' ? undefined : mean)}
          />
          {mode === 'value' && (
            <RatingField
              label={t('ratings.category-value', { category: label })} value={own ?? 0}
              pointer={`/player/categories/${category}`} onChange={(value) => setOwn(value)}
            />
          )}
          <div className="rating-attrs">
            {(ATTRIBUTES[category] ?? []).map((attribute) => (
              <RatingField
                key={attribute} label={attrLabel(attribute)} value={int(attributes?.[attribute]) ?? 0}
                pointer={`/player/attributes/${category}/${attribute}`}
                onChange={(value) => change(['player'], setAttribute(player, category, attribute, value))}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

export function RatingsSection({ doc, change, at }: {
  doc: Doc
  change: (path: readonly (string | number)[], value: unknown) => void
  at?: string
}) {
  const wide = useWide()
  const target = at === undefined ? null : ratingCategoryOfPointer(at, ATTRIBUTE_CATEGORIES)
  const player = isDoc(doc.player) ? doc.player : null
  if (!player) return null
  const keeper = text(player.role) === 'goalkeeper'
  const categories = RADAR_CATEGORIES.map((category) => ({
    category,
    stars: starsOfRating(categoryRatingOf(player, category) ?? categoryMeanRating(player, category)),
  }))
  return (
    <div className="flex flex-col gap-4">
      <Panel title={t('person.panel.radar')} id="ratings-radar">
        <Radar categories={categories} keeper={keeper} />
      </Panel>
      <div className="ratings-grid">
        {ATTRIBUTE_CATEGORIES.map((category) => (
          <RatingGroup key={category} player={player} category={category} change={change} wide={wide} focus={target === category} />
        ))}
      </div>
    </div>
  )
}
