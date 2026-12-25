// TabBar: the editor's six tabs, the icon over the label; each opens its tab of the current almanac, and the current one is
// marked with aria-current. On a record's page the current tab goes back to its list.
import { useNav, type Tab } from '../app/screens.ts'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { useAlmanacs } from '../stores/almanacs.ts'
import { checkTabText, useChecks } from '../stores/checks.ts'

const TABS: readonly Tab[] = ['people', 'clubs', 'nations', 'almanac', 'check', 'export']

/** Each tab's icon: a left and a right half of flat polygons in a 24-unit box, parted by a stencil gap. */
const ICON: Record<Tab, [string, string]> = {
  people: ['2,20 4,13 8,11 11.2,13 11.2,20', '12.8,13 16,11 20,13 22,20 12.8,20'],
  clubs: ['3,11 11.2,4 11.2,20 5,20 5,12', '12.8,4 21,11 19,12 19,20 12.8,20'],
  nations: ['3,8 11.2,4 11.2,20 3,16', '12.8,4 21,8 21,16 12.8,20'],
  almanac: ['4,20 4,8 8,8 8,20', '12.8,20 12.8,4 16.8,4 16.8,20'],
  check: ['3,4 11.2,4 11.2,20 3,20', '12.8,4 21,4 21,20 12.8,20'],
  export: ['3,5 11.2,12 3,19', '12.8,5 21,12 12.8,19'],
}

const TabIcon = ({ halves }: { halves: [string, string] }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <polygon points={halves[0]} transform="translate(-0.8 0)" /><polygon points={halves[1]} transform="translate(0.8 0)" />
  </svg>
)

export function TabBar({ almanacKey, current }: { almanacKey: string; current?: Tab }) {
  const reset = useNav((n) => n.reset)
  const onRecord = useNav((n) => n.stack.at(-1)?.name === 'record')
  const info = useAlmanacs((s) => (s.openKey === almanacKey ? s.openInfo : null))
  const result = useChecks((s) => s.results[almanacKey] ?? null)
  const badge = info ? checkTabText(result, info.revision) : t('check.tab.unknown')
  return (
    <nav className="tabs foot-bar" aria-label={t('app.title')}>
      {TABS.map((tab) => {
        const here = tab === current
        return (
          <button
            key={tab} type="button" className="tab" data-testid={`tab-${tab}`} aria-current={here ? 'page' : undefined}
            onClick={here && !onRecord ? undefined : () => reset({ name: 'almanac', key: almanacKey, tab })}
          >
            <TabIcon halves={ICON[tab]} />
            <span className="t-label">{t(`tab.${tab}` as Key)}</span>
            {tab === 'check' && <span className="tab-badge t-data" data-testid="tab-check-badge">{badge}</span>}
          </button>
        )
      })}
    </nav>
  )
}
