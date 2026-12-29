// Clubs: the list of clubs with its search, filters, sort and New club dialog, and the open record beside it from 900 px or
// alone with a back button in its head on the phone. The filters, sort and list scroll stay while moving between records.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'

import { currentScreen, useNav } from '../app/screens.ts'
import {
  clubSubtitle, clubsCount, clubsFilters, filterClubs, mainClubCounts,
  type ClubPlayableFilter, type ClubSort,
} from '../app/club-filters.ts'
import { crestValuesOfHead } from '../app/club-edit.ts'
import { manifestAreas, type AreaRow } from '../app/manifest-edit.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { FilterFold } from '../components/FilterFold.tsx'
import { Icon } from '../components/Icon.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { Toast } from '../components/Toast.tsx'
import { Crest, crestClubOf } from '../components/Crest.tsx'
import { useWide } from '../components/useWide.ts'
import { useWindow } from '../components/useWindow.ts'
import { COUNTRY_CODES, countryName } from '../i18n/countries.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, t } from '../i18n/t.ts'
import { getStore, useAlmanacs } from '../stores/almanacs.ts'
import { AlmanacFrame } from './AlmanacFrame.tsx'
import { NewClubDialog } from './club/NewClubDialog.tsx'
import { ClubRecord } from './club/ClubRecord.tsx'
import { useClubsView } from './club/view.ts'

/** A row's height in px (.people-row), two lines at every size. */
const ROW_PX = 64

const COUNTRIES = [...COUNTRY_CODES].sort((a, b) => countryName(a).localeCompare(countryName(b)))

export function Clubs() {
  const screen = useNav(currentScreen)
  const push = useNav((n) => n.push)
  const back = useNav((n) => n.back)
  const reset = useNav((n) => n.reset)
  const key = screen.name === 'almanac' || screen.name === 'record' ? screen.key : ''
  const recordId = screen.name === 'record' && screen.tab === 'clubs' ? screen.id : null
  const at = screen.name === 'record' ? screen.at : undefined
  const wide = useWide()
  const heads = useAlmanacs((s) => (s.openKey === key ? s.openHeads : null))
  const clubs = heads?.clubs ?? []
  const people = heads?.people ?? []
  const filters = useClubsView((s) => s.filters)
  const setFilters = useClubsView((s) => s.setFilters)
  const resetFilters = useClubsView((s) => s.resetFilters)
  const scroll = useClubsView((s) => s.scroll)
  const setScroll = useClubsView((s) => s.setScroll)
  const notice = useClubsView((s) => s.notice)
  const setNotice = useClubsView((s) => s.setNotice)
  const deferredQuery = useDeferredValue(filters.query)
  const [newOpen, setNewOpen] = useState(false)
  const [areas, setAreas] = useState<AreaRow[]>([])
  const [almanacYear, setAlmanacYear] = useState(() => new Date().getFullYear())
  const scrollerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let live = true
    void getStore().then((store) => store.manifest(key)).then((manifest) => {
      if (!live || !manifest) return
      setAreas(manifestAreas(manifest))
      const year = typeof manifest.year === 'number' && Number.isInteger(manifest.year) ? manifest.year : null
      if (year !== null) setAlmanacYear(year)
    }).catch(() => {})
    return () => { live = false }
  }, [key])

  useEffect(() => {
    if (!wide) return
    const el = scrollerRef.current
    if (el) el.scrollTop = scroll
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide])

  const counts = useMemo(() => mainClubCounts(people), [people])
  const rows = useMemo(
    () => filterClubs(clubs, people, { ...filters, query: deferredQuery }),
    [clubs, people, filters, deferredQuery],
  )
  const [listRef, win] = useWindow(rows.length, ROW_PX, 10, wide ? scrollerRef : undefined)

  const areaLabel = (id: string): string => areas.find((area) => area.id === id)?.name || id
  const summary = clubsFilters(filters, areaLabel)

  const backToList = () => {
    const stack = useNav.getState().stack
    const prev = stack[stack.length - 2]
    if (prev && prev.name === 'almanac' && prev.key === key && prev.tab === 'clubs') back()
    else reset({ name: 'almanac', key, tab: 'clubs' })
  }

  const resetAll = () => {
    setFilters({ query: '', country: '', area: '', playable: 'all' })
  }

  const listPane = (
    <div
      ref={scrollerRef} className={`people-list-pane${wide ? ' people-list-scroll' : ''}`} data-testid="clubs-list-pane"
      onScroll={(e) => { if (wide) setScroll(e.currentTarget.scrollTop) }}
    >
      <div className="people-list-head">
        <div className="flex flex-wrap items-end gap-2">
          <label className="search-field people-search">
            <Icon name="search" className="text-muted" />
            <input
              className="field" type="search" data-testid="input-clubs-search" aria-label={t('clubs.search')}
              placeholder={t('clubs.search')} maxLength={60} value={filters.query}
              onChange={(e) => setFilters({ query: e.currentTarget.value })}
            />
          </label>
          <button type="button" className="btn btn-primary" data-testid="btn-new-club" onClick={() => setNewOpen(true)}>
            {t('clubs.new')}
          </button>
        </div>
        <FilterFold
          id="clubs" filters={summary} onReset={resetFilters}
          tools={(
            <div className="people-tools">
              <div className="people-sort">
                <SelectField
                  label={t('clubs.sort')} value={filters.sort} id="clubs-sort"
                  options={[
                    { value: 'name', label: `${t('clubs.sort')}: ${t('clubs.sort.name')}` },
                    { value: 'players', label: `${t('clubs.sort')}: ${t('clubs.sort.players')}` },
                    { value: 'founded', label: `${t('clubs.sort')}: ${t('clubs.sort.founded')}` },
                  ]}
                  onChange={(value) => setFilters({ sort: value as ClubSort })}
                />
              </div>
              <p className="t-label people-count m-0 text-muted" data-testid="clubs-count" data-total={clubs.length}>
                {clubsCount(rows.length, clubs.length)}
              </p>
            </div>
          )}
        >
          <SelectField
            label={t('clubs.filter.country')} value={filters.country} id="clubs-filter-country"
            options={[
              { value: '', label: t('clubs.country.all') },
              ...COUNTRIES.map((code) => ({ value: code, label: `${countryName(code)} (${code})` })),
            ]}
            onChange={(value) => setFilters({ country: value })}
          />
          {areas.length > 0 && (
            <SelectField
              label={t('clubs.filter.area')} value={filters.area} id="clubs-filter-area"
              options={[
                { value: '', label: t('clubs.area.all') },
                ...areas.map((area) => ({ value: area.id, label: area.name || area.id })),
              ]}
              onChange={(value) => setFilters({ area: value })}
            />
          )}
          <SelectField
            label={t('clubs.filter.playable')} value={filters.playable} id="clubs-filter-playable"
            options={[
              { value: 'all', label: t('clubs.game.all') },
              { value: 'in', label: t('club.playable') },
              { value: 'out', label: t('club.kept-out') },
            ]}
            onChange={(value) => setFilters({ playable: value as ClubPlayableFilter })}
          />
        </FilterFold>
      </div>
      {notice && <Toast text={notice} />}
      {clubs.length === 0 && (
        <EmptyState text={`${t('clubs.empty-all')} ${t('clubs.empty-add')}`} testId="clubs-empty" />
      )}
      {clubs.length > 0 && rows.length === 0 && (
        <EmptyState text={t('clubs.empty')} action={t('filters.reset')} onAction={resetAll} testId="clubs-empty" />
      )}
      {rows.length > 0 && (
        <ul
          ref={listRef} className="rows m-0 list-none p-0" aria-label={t('clubs.list')} data-testid="clubs-list" data-count={rows.length}
          style={{ paddingTop: win.padTop, paddingBottom: win.padBottom }}
        >
          {rows.slice(win.from, win.to).map((head) => {
            const here = recordId === head.id
            const count = counts.get(head.id) ?? 0
            const countLabel = t(`clubs.main-players.${count === 1 ? 'one' : 'other'}` as Key, { n: formatCount(count), count })
            return (
              <li key={head.id} className="box-border" style={{ height: ROW_PX }}>
                <button
                  type="button" className="row-btn people-row h-full" data-testid={`club-row-${head.id}`}
                  aria-current={here ? 'true' : undefined} data-id={head.id} data-row-id={head.id}
                  onClick={() => { setNotice(null); push({ name: 'record', key, tab: 'clubs', id: head.id }) }}
                >
                  <span className="club-crest" aria-hidden="true">
                    <Crest club={crestClubOf(crestValuesOfHead(head))} height={28} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold" data-testid="club-row-name">{head.name}</span>
                    <span className="t-label people-row-sub text-muted" data-testid="club-row-sub">{clubSubtitle(head)}</span>
                  </span>
                  <span className="t-label row-count club-row-players text-muted" aria-label={countLabel} data-testid={`club-row-players-${head.id}`}>
                    {t(`clubs.players.${count === 1 ? 'one' : 'other'}` as Key, { n: formatCount(count), count })}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  return (
    <AlmanacFrame tab="clubs">
      <div className="people-board" data-testid="clubs-board" data-record={recordId ?? undefined}>
        {(!recordId || wide) && listPane}
        {recordId && (
          <div className="people-record-pane" data-testid="clubs-record-pane">
            {!wide && notice && <Toast text={notice} />}
            <ClubRecord almanacKey={key} id={recordId} at={at} wide={wide} onBack={backToList} />
          </div>
        )}
        {wide && !recordId && rows.length > 0 && <p className="people-choose m-0 text-muted" data-testid="clubs-choose">{t('clubs.choose')}</p>}
      </div>
      {newOpen && (
        <NewClubDialog
          almanacKey={key} takenIds={clubs.map((club) => club.id)} areas={areas} almanacYear={almanacYear}
          onClose={() => setNewOpen(false)}
        />
      )}
    </AlmanacFrame>
  )
}
