// The Sources section of a person's record: the source rows, then the read-only JSON of extensions and any field the editor
// does not know.
import { SOURCE_TYPES } from '../../app/schema-values.ts'
import { unknownFieldsOf } from '../../app/person-edit.ts'
import type { Doc } from '../../core/types.ts'
import { docs, text } from '../../core/values.ts'
import { RowsEditor } from '../../components/RowsEditor.tsx'
import { SelectField } from '../../components/SelectField.tsx'
import { TextField } from '../../components/TextField.tsx'
import type { Key } from '../../i18n/en.ts'
import { t } from '../../i18n/t.ts'
import { Panel } from '../almanac-parts.tsx'

export function SourcesSection({ doc, change }: {
  doc: Doc
  change: (path: readonly (string | number)[], value: unknown) => void
}) {
  const sources = docs(doc.sources)
  const other = unknownFieldsOf(doc)
  return (
    <div className="flex flex-col gap-4">
      <RowsEditor
        label={t('person.panel.sources')} rows={sources} pointer="/sources" addLabel={t('person.sources.add')}
        emptyText={t('person.sources.empty')}
        newRow={() => ({ type: SOURCE_TYPES[SOURCE_TYPES.length - 1] ?? '' })}
        onChange={(next) => change(['sources'], next.length === 0 ? undefined : next)}
        renderRow={(row, set, index) => (
          <>
            <SelectField
              label={t('person.sources.type')} value={text(row.type) ?? ''} pointer={`/sources/${index}/type`}
              options={SOURCE_TYPES.map((type) => ({ value: type, label: t(`source.${type}` as Key) }))}
              onChange={(value) => set('type', value)}
            />
            <TextField
              label={t('person.sources.reference')} value={text(row.reference) ?? ''} pointer={`/sources/${index}/reference`}
              onChange={(value) => set('reference', value === '' ? undefined : value)}
            />
            <TextField
              label={t('person.sources.note')} value={text(row.note) ?? ''} pointer={`/sources/${index}/note`}
              onChange={(value) => set('note', value === '' ? undefined : value)}
            />
          </>
        )}
      />
      {Object.keys(other).length > 0 && (
        <Panel title={t('person.panel.other')} id="sources-other">
          <pre className="json-pre" data-testid="sources-json">{JSON.stringify(other, null, 2)}</pre>
        </Panel>
      )}
    </div>
  )
}
