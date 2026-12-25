// AlmanacFrame: the frame of an open almanac, with Back to the list, the name, the export warning as a key to Export, and the six
// tabs at the foot on every size.
import { useEffect, type ReactNode } from 'react'

import { START, currentScreen, useNav, type Tab } from '../app/screens.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { TabBar } from '../components/TabBar.tsx'
import { t } from '../i18n/t.ts'
import { exportState, useAlmanacs } from '../stores/almanacs.ts'

export function AlmanacFrame({ tab, children }: { tab: Tab; children?: ReactNode }) {
  const screen = useNav(currentScreen)
  const key = screen.name === 'almanac' || screen.name === 'record' ? screen.key : ''
  const reset = useNav((n) => n.reset)
  const open = useAlmanacs((s) => s.open)
  const openKey = useAlmanacs((s) => s.openKey)
  const info = useAlmanacs((s) => (s.openKey === key ? s.openInfo : null))
  const error = useAlmanacs((s) => (s.openKey === key ? s.openError : null))
  const loading = openKey !== key || (info === null && error === null)
  useEffect(() => { if (key !== '') void open(key) }, [key, open])
  const state = info ? exportState(info) : 'clean'
  const warning = state === 'none' ? t('start.not-exported') : state === 'changed' ? t('start.changed') : null
  const toList = () => reset(START)
  return (
    <ScreenFrame
      name="almanac" title={info?.name ?? t('almanac.loading')} onBack={toList} backLabel={t('almanac.back')}
      wide="full" tabs={<TabBar almanacKey={key} current={tab} />}
    >
      {info && warning && tab !== 'export' && (
        <button
          type="button" className="btn-text text-warning mb-2" data-testid="btn-export-warning"
          onClick={() => reset({ name: 'almanac', key, tab: 'export' })}
        >{warning}</button>
      )}
      {loading && (
        <div className="flex items-center gap-3" role="status" data-testid="almanac-loading">
          <Spinner label={t('almanac.loading')} />
          <p className="m-0">{t('almanac.loading')}</p>
        </div>
      )}
      {error && !loading && (
        <p role="alert" className="panel panel-need text-danger" data-testid="almanac-error">{t('almanac.gone')}</p>
      )}
      {info && children}
    </ScreenFrame>
  )
}
