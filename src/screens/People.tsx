// People: the list of people with its search, filters, sort and New person dialog, and the open record beside it from 900 px or
// alone with a back button in its head on the phone. The filters, sort and list scroll stay while moving between records.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { create } from 'zustand'

import { currentScreen, useNav } from '../app/screens.ts'
import {
  EMPTY_PEOPLE_FILTERS, filterPeople, peopleCount, peopleFilters,
  type PeopleFilterState, type PeopleSort,
} from '../app/filters.ts'
import { ROLES } from '../app/schema-values.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { FilterFold } from '../components/FilterFold.tsx'
import { Icon } from '../components/Icon.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { CatValue } from '../components/Stars.tsx'
import { starsOfRating } from '../app/ratings.ts'
import { useWide } from '../components/useWide.ts'
import { useWindow } from '../components/useWindow.ts'
import { COUNTRY_CODES, countryName } from '../i18n/countries.ts'
import type { Key } from '../i18n/en.ts'
import { positionCode, t } from '../i18n/t.ts'
import { getStore, useAlmanacs } from '../stores/almanacs.ts'
import { AlmanacFrame } from './AlmanacFrame.tsx'
import { NewPersonDialog } from './person/NewPersonDialog.tsx'
import { PersonRecord } from './person/PersonRecord.tsx'

/** A row's height in px (.people-row), two lines at every size. */
const ROW_PX = 64

interface PeopleViewState {
  filters: PeopleFilterState
  scroll: number
  setFilters: (patch: Partial<PeopleFilterState>) => void
  resetFilters: () => void
  setScroll: (scroll: number) => void
}

const usePeopleView = create<PeopleViewState>((set) => ({
  filters: EMPTY_PEOPLE_FILTERS,
  scroll: 0,
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  resetFilters: () => set((s) => ({
    filters: { ...s.filters, profile: 'all', role: '', country: '', club: '' },
  })),
  setScroll: (scroll) => set({ scroll }),
}))

const COUNTRIES = [...COUNTRY_CODES].sort((a, b) => countryName(a).localeCompare(countryName(b)))

export function People() {
  const screen = useNav(currentScreen)
  const push = useNav((n) => n.push)
  const back = useNav((n) => n.back)
  const reset = useNav((n) => n.reset)
  const key = screen.name === 'almanac' || screen.name === 'record' ? screen.key : ''
  const recordId = screen.name === 'record' && screen.tab === 'people' ? screen.id : null
  const at = screen.name === 'record' ? screen.at : undefined
  const wide = useWide()
  const heads = useAlmanacs((s) => (s.openKey === key ? s.openHeads : null))
  const people = heads?.people ?? []
  const clubs = heads?.clubs ?? []
  const filters = usePeopleView((s) => s.filters)
  const setFilters = usePeopleView((s) => s.setFilters)
  const resetFilters = usePeopleView((s) => s.resetFilters)
  const scroll = usePeopleView((s) => s.scroll)
  const setScroll = usePeopleView((s) => s.setScroll)
  const deferredQuery = useDeferredValue(filters.query)
  const [newOpen, setNewOpen] = useState(false)
  const [almanacYear, setAlmanacYear] = useState(() => new Date().getFullYear())
  const scrollerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let live = true
    void getStore().then((store) => store.manifest(key)).then((manifest) => {
      const year = manifest && typeof manifest.year === 'number' && Number.isInteger(manifest.year) ? manifest.year : null
      if (live && year !== null) setAlmanacYear(year)
    }).catch(() => {})
    return () => { live = false }
  }, [key])

  useEffect(() => {
    if (!wide) return
    const el = scrollerRef.current
    if (el) el.scrollTop = scroll
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide])

  const rows = useMemo(
    () => filterPeople(people, { ...filters, query: deferredQuery }),
    [people, filters, deferredQuery],
  )
  const [listRef, win] = useWindow(rows.length, ROW_PX, 10, wide ? scrollerRef : undefined)

  const clubLabel = (id: string): string => clubs.find((club) => club.id === id)?.name ?? id
  const summary = peopleFilters(filters, clubLabel)

  const backToList = () => {
    const stack = useNav.getState().stack
    const prev = stack[stack.length - 2]
    if (prev && prev.name === 'almanac' && prev.key === key && prev.tab === 'people') back()
    else reset({ name: 'almanac', key, tab: 'people' })
  }

  const resetAll = () => {
    setFilters({ query: '', profile: 'all', role: '', country: '', club: '' })
  }

  const listPane = (
    <div
      ref={scrollerRef} className={`people-list-pane${wide ? ' people-list-scroll' : ''}`} data-testid="people-list-pane"
      onScroll={(e) => { if (wide) setScroll(e.currentTarget.scrollTop) }}
    >
      <div className="people-list-head">
        <div className="flex flex-wrap items-end gap-2">
          <label className="search-field people-search">
            <Icon name="search" className="text-muted" />
            <input
              className="field" type="search" data-testid="input-people-search" aria-label={t('people.search')}
              placeholder={t('people.search')} maxLength={60} value={filters.query}
              onChange={(e) => setFilters({ query: e.currentTarget.value })}
            />
          </label>
          <button type="button" className="btn btn-primary" data-testid="btn-new-person" onClick={() => setNewOpen(true)}>
            {t('people.new')}
          </button>
        </div>
        <FilterFold
          id="people" filters={summary} onReset={resetFilters}
          tools={(
            <div className="people-tools">
              <div className="people-sort">
                <SelectField
                  label={t('people.sort')} value={filters.sort} id="people-sort"
                  options={[
                    { value: 'name', label: `${t('people.sort')}: ${t('people.sort.name')}` },
                    { value: 'stature', label: `${t('people.sort')}: ${t('people.sort.stature')}` },
                    { value: 'birth', label: `${t('people.sort')}: ${t('people.sort.birth')}` },
                  ]}
                  onChange={(value) => setFilters({ sort: value as PeopleSort })}
                />
              </div>
              <p className="t-label people-count m-0 text-muted" data-testid="people-count" data-total={people.length}>
                {peopleCount(rows.length, people.length)}
              </p>
            </div>
          )}
        >
          <SelectField
            label={t('people.filter.profile')} value={filters.profile} id="people-filter-profile"
            options={[
              { value: 'all', label: t('people.profile.all') },
              { value: 'player', label: t('people.profile.player') },
              { value: 'coach', label: t('people.profile.coach') },
              { value: 'referee', label: t('people.profile.referee') },
            ]}
            onChange={(value) => setFilters({ profile: value as PeopleFilterState['profile'] })}
          />
          <SelectField
            label={t('people.filter.role')} value={filters.role} id="people-filter-role"
            options={[
              { value: '', label: t('people.role.all') },
              ...ROLES.map((role) => ({ value: role, label: t(`role.${role}` as Key) })),
            ]}
            onChange={(value) => setFilters({ role: value })}
          />
          <SelectField
            label={t('people.filter.country')} value={filters.country} id="people-filter-country"
            options={[
              { value: '', label: t('people.country.all') },
              ...COUNTRIES.map((code) => ({ value: code, label: `${countryName(code)} (${code})` })),
            ]}
            onChange={(value) => setFilters({ country: value })}
          />
          <SelectField
            label={t('people.filter.club')} value={filters.club} id="people-filter-club"
            options={[
              { value: '', label: t('people.club.all') },
              ...[...clubs].sort((a, b) => a.name.localeCompare(b.name)).map((club) => ({ value: club.id, label: club.name })),
            ]}
            onChange={(value) => setFilters({ club: value })}
          />
        </FilterFold>
      </div>
      {people.length === 0 && (
        <EmptyState text={`${t('people.empty-all')} ${t('people.empty-add')}`} testId="people-empty" />
      )}
      {people.length > 0 && rows.length === 0 && (
        <EmptyState text={t('people.empty')} action={t('filters.reset')} onAction={resetAll} testId="people-empty" />
      )}
      {rows.length > 0 && (
        <ul
          ref={listRef} className="rows m-0 list-none p-0" aria-label={t('people.list')} data-testid="people-list" data-count={rows.length}
          style={{ paddingTop: win.padTop, paddingBottom: win.padBottom }}
        >
          {rows.slice(win.from, win.to).map((head) => {
            const sub = [
              head.position === null ? '' : positionCode(head.position),
              head.nationality === '' ? '' : countryName(head.nationality),
              head.born === null ? '' : String(head.born),
            ].filter((part) => part !== '').join(' · ')
            const here = recordId === head.id
            return (
              <li key={head.id} className="box-border" style={{ height: ROW_PX }}>
                <button
                  type="button" className="row-btn people-row h-full" data-testid={`person-row-${head.id}`}
                  aria-current={here ? 'true' : undefined} data-id={head.id}
                  onClick={() => push({ name: 'record', key, tab: 'people', id: head.id })}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold" data-testid="person-row-name">{head.name}</span>
                    <span className="t-label people-row-sub text-muted" data-testid="person-row-sub">{sub}</span>
                  </span>
                  {head.stature !== null && (
                    <CatValue stars={starsOfRating(head.stature)} testId={`person-row-stature-${head.id}`} />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  return (
    <AlmanacFrame tab="people">
      <div className="people-board" data-testid="people-board" data-record={recordId ?? undefined}>
        {(!recordId || wide) && listPane}
        {recordId && (
          <div className="people-record-pane" data-testid="people-record-pane">
            <PersonRecord almanacKey={key} id={recordId} at={at} wide={wide} onBack={backToList} />
          </div>
        )}
        {wide && !recordId && rows.length > 0 && <p className="people-choose m-0 text-muted" data-testid="people-choose">{t('people.choose')}</p>}
      </div>
      {newOpen && (
        <NewPersonDialog
          almanacKey={key} clubs={clubs} takenIds={people.map((p) => p.id)} almanacYear={almanacYear}
          onClose={() => setNewOpen(false)}
        />
      )}
    </AlmanacFrame>
  )
}
