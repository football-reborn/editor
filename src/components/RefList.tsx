// RefList: the people whose records refer to a team or a trophy, the first 50 as links to their records.
import type { Ref } from '../core/heads.ts'
import { t } from '../i18n/t.ts'
import { PersonLink } from './PersonLink.tsx'

export interface RefPerson { id: string; name: string; refs: Ref[] }

export function RefList({ almanacKey, refs, heading }: {
  almanacKey: string
  refs: readonly RefPerson[]
  heading?: string
}) {
  if (refs.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      <p className="t-label m-0 text-muted">{heading ?? t('refs.heading')}</p>
      <ul className="ref-list m-0 list-none p-0" data-testid="refs-list" data-count={refs.length}>
        {refs.slice(0, 50).map((ref) => (
          <li key={ref.id}>
            <PersonLink almanacKey={almanacKey} id={ref.id} name={ref.name} className="link-key" />
          </li>
        ))}
      </ul>
    </div>
  )
}
