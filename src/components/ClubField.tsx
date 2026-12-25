// ClubField: a labelled combobox over the almanac's clubs by name, showing country and id, at most 50 results. A stored id
// with no club shows the id and says it is not in the almanac.
import { useId, useMemo, useRef, useState } from 'react'

import type { ClubHead } from '../core/types.ts'
import { fold } from '../app/filters.ts'
import { countryName } from '../i18n/countries.ts'
import { t } from '../i18n/t.ts'

export const CLUB_RESULTS = 50

export function ClubField({ label, value, clubs, onChange, id, disabled, placeholder, hint, error, pointer }: {
  label: string
  value: string
  clubs: readonly ClubHead[]
  onChange: (id: string) => void
  id?: string
  disabled?: boolean
  placeholder?: string
  hint?: string
  error?: string
  pointer?: string
}) {
  const auto = useId()
  const listId = useId()
  const fieldId = id ?? auto
  const input = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [query, setQuery] = useState('')
  const [typed, setTyped] = useState(false)
  const [active, setActive] = useState(0)
  const sorted = useMemo(() => [...clubs].sort((a, b) => a.name.localeCompare(b.name)), [clubs])
  const byId = useMemo(() => new Map(sorted.map((club) => [club.id, club])), [sorted])
  const matches = useMemo(() => {
    const q = fold(query.trim())
    const found = q === ''
      ? sorted
      : sorted.filter((club) => fold(club.name).includes(q) || fold(club.id).includes(q))
    return found.slice(0, CLUB_RESULTS)
  }, [query, sorted])
  const stored = value === '' ? null : byId.get(value) ?? null
  const labelOf = (clubId: string): string => {
    if (clubId === '') return ''
    const club = byId.get(clubId)
    return club ? club.name : `${clubId} (${t('picker.not-in-almanac')})`
  }
  const shown = focused ? query : labelOf(value)
  const activeClub = matches[Math.min(active, Math.max(0, matches.length - 1))] ?? null
  const noteId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const describedBy = [noteId, errorId].filter(Boolean).join(' ') || undefined
  const choose = (club: ClubHead) => {
    onChange(club.id)
    setQuery(club.name)
    setTyped(false)
    setFocused(false)
    input.current?.blur()
  }
  const commit = () => {
    setFocused(false)
    if (!typed) return
    const raw = query.trim()
    if (raw === '') {
      onChange('')
      return
    }
    const q = fold(raw)
    const exact = sorted.find((club) => fold(club.name) === q || fold(club.id) === q)
    if (exact) onChange(exact.id)
    setTyped(false)
  }
  return (
    <div className={`flex flex-col gap-1 combobox${error ? ' fields-span' : ''}`}>
      <label htmlFor={fieldId} className="t-label text-muted">{label}</label>
      <input
        ref={input} id={fieldId} className="field" type="text" role="combobox" autoComplete="off"
        aria-autocomplete="list" aria-expanded={focused} aria-controls={listId}
        aria-activedescendant={focused && activeClub ? `${listId}-${activeClub.id}` : undefined}
        aria-describedby={describedBy} aria-invalid={error ? true : undefined}
        value={shown} placeholder={placeholder ?? t('picker.club-placeholder')} disabled={disabled} data-pointer={pointer}
        data-testid={fieldId} data-club={value || undefined} data-stored={stored === null ? undefined : value}
        onFocus={() => { setFocused(true); setQuery(''); setTyped(false); setActive(0) }}
        onBlur={commit}
        onChange={(e) => {
          const raw = e.currentTarget.value
          setQuery(raw)
          setTyped(true)
          setActive(0)
          if (raw.trim() === '') onChange('')
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setFocused(true)
            setActive((i) => Math.min(matches.length - 1, i + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((i) => Math.max(0, i - 1))
          } else if (e.key === 'Enter') {
            if (focused && activeClub) {
              e.preventDefault()
              choose(activeClub)
            }
          } else if (e.key === 'Escape') {
            setFocused(false)
          }
        }}
      />
      {focused && (
        <ul className="combobox-list" id={listId} role="listbox" aria-label={label} data-testid={`${fieldId}-list`}>
          {matches.length === 0 && <li className="combobox-empty">{t('picker.no-results')}</li>}
          {matches.map((club) => (
            <li
              key={club.id} id={`${listId}-${club.id}`} role="option" aria-selected={club.id === value}
              className={`combobox-option${club.id === activeClub?.id ? ' combobox-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault() }} onClick={() => choose(club)}
            >
              <span className="combobox-main">
                <span>{club.name}</span>
                <span className="t-note text-muted">{countryName(club.country)} · <span className="t-data">{club.id}</span></span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {hint && <p id={noteId} className="t-note m-0 text-muted">{hint}</p>}
      {error && <p id={errorId} role="alert" className="t-note m-0 text-danger">{error}</p>}
    </div>
  )
}
