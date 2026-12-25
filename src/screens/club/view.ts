// The clubs screen's view state: the filters, sort and list scroll stay while moving between records, and a notice carries the
// result of a change id back to the list.
import { create } from 'zustand'

import { EMPTY_CLUB_FILTERS, type ClubFilterState } from '../../app/club-filters.ts'

interface ClubsViewState {
  filters: ClubFilterState
  scroll: number
  notice: string | null
  setFilters: (patch: Partial<ClubFilterState>) => void
  resetFilters: () => void
  setScroll: (scroll: number) => void
  setNotice: (notice: string | null) => void
}

export const useClubsView = create<ClubsViewState>((set) => ({
  filters: EMPTY_CLUB_FILTERS,
  scroll: 0,
  notice: null,
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  resetFilters: () => set((s) => ({
    filters: { ...s.filters, query: '', country: '', area: '', playable: 'all' },
  })),
  setScroll: (scroll) => set({ scroll }),
  setNotice: (notice) => set({ notice }),
}))
