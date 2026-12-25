// The Players section of a club's record: the people who refer to the club, main club first, with links to their records.
import type { PersonHead } from '../../core/types.ts'
import { PersonLink } from '../../components/PersonLink.tsx'
import { t } from '../../i18n/t.ts'
import { Panel } from '../almanac-parts.tsx'

export function PlayersSection({ almanacKey, id, people }: {
  almanacKey: string
  id: string
  people: readonly PersonHead[]
}) {
  const rows = people
    .filter((head) => head.mainClub === id || head.teams.includes(id))
    .sort((a, b) => {
      const am = a.mainClub === id ? 0 : 1
      const bm = b.mainClub === id ? 0 : 1
      return am - bm || a.name.localeCompare(b.name)
    })
  return (
    <Panel title={t('club.section.players')} id="club-players">
      {rows.length === 0 && <p className="t-note fields-span m-0 text-muted" data-testid="club-players-empty">{t('club.players.empty')}</p>}
      {rows.length > 0 && (
        <ul className="rows fields-span m-0 list-none p-0" aria-label={t('club.players.list')} data-testid="club-players-list" data-count={rows.length}>
          {rows.map((head) => (
            <li key={head.id} className="flex flex-wrap items-center gap-2 py-1" data-testid={`club-player-${head.id}`}>
              <PersonLink almanacKey={almanacKey} id={head.id} name={head.name} className="link-key" />
              {head.mainClub === id && <span className="tag tag-quiet">{t('club.players.main')}</span>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
