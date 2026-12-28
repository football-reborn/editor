// The Honours section of a person's record: the team honours the player won and the individual awards.
import type { ClubHead, Doc } from '../../core/types.ts'
import { docs, isDoc, text } from '../../core/values.ts'
import { awardSummary } from '../../app/row-summaries.ts'
import { RowsEditor } from '../../components/RowsEditor.tsx'
import { TextField } from '../../components/TextField.tsx'
import { t } from '../../i18n/t.ts'
import { HonoursRows } from './HonoursRows.tsx'

export function HonoursSection({ doc, change, almanacKey, clubs }: {
  doc: Doc
  change: (path: readonly (string | number)[], value: unknown) => void
  almanacKey: string
  clubs: readonly ClubHead[]
}) {
  const player = isDoc(doc.player) ? doc.player : null
  if (!player) return null
  const honours = docs(player.honours)
  const awards = docs(player.awards)
  return (
    <div className="flex flex-col gap-4">
      <HonoursRows
        almanacKey={almanacKey} clubs={clubs} rows={honours} pointer="/player/honours"
        label={t('person.panel.honours')} addLabel={t('person.honours.add')}
        onChange={(next) => change(['player', 'honours'], next.length === 0 ? undefined : next)}
      />
      <RowsEditor<Doc>
        label={t('person.panel.awards')} rows={awards} pointer="/player/awards" addLabel={t('person.awards.add')}
        emptyText={t('person.awards.empty')}
        summary={(row) => awardSummary(row)}
        newRow={() => ({})}
        onChange={(next) => change(['player', 'awards'], next.length === 0 ? undefined : next)}
        renderRow={(row, set, index) => (
          <>
            <TextField
              label={t('person.awards.name')} value={text(row.name) ?? ''} pointer={`/player/awards/${index}/name`}
              onChange={(value) => set('name', value === '' ? undefined : value)}
            />
            <TextField
              label={t('person.honours.season')} value={text(row.season) ?? ''} pointer={`/player/awards/${index}/season`}
              placeholder="2009/10" onChange={(value) => set('season', value === '' ? undefined : value)}
            />
          </>
        )}
      />
    </div>
  )
}
