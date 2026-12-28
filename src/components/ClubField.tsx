// ClubField: a labelled combobox over the almanac's clubs by name, showing country and id, at most 50 results. A stored id
// with no club shows the id and says it is not in the almanac; with onFree a typed name outside the bank is offered and kept.
import { useId, useMemo, useRef, useState } from 'react'

import type { ClubHead } from '../core/types.ts'
import { fold } from '../app/filters.ts'
import { rankMatches } from '../app/match-rank.ts'
import { countryName } from '../i18n/countries.ts'
import { t } from '../i18n/t.ts'
import { FieldIssueNote, useFieldIssue } from './RecordIssues.tsx'

export const CLUB_RESULTS = 50

export function ClubField({ label, value, clubs, onChange, id, disabled, placeholder, hint, error, pointer, freeValue, onFree }: {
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
  freeValue?: string
  onFree?: (name: string) => void
}) {
  const auto = useId()
  const listId = useId()
  const fieldId = id ?? auto
  const input = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [query, setQuery] = useState('')
  const [typed, setTyped] = useState(false)
  const [active, setActive] = useState(0)
  const [localError, setLocalError] = useState<string | null>(null)
  const settled = useRef(false)
  const sorted = useMemo(() => [...clubs].sort((a, b) => a.name.localeCompare(b.name)), [clubs])
  const byId = useMemo(() => new Map(sorted.map((club) => [club.id, club])), [sorted])
  const matches = useMemo(() => {
    const q = fold(query.trim())
    const found = q === ''
      ? sorted
      : sorted.filter((club) => fold(club.name).includes(q) || fold(club.id).includes(q))
    return rankMatches(query, found, (club) => ({ name: club.name, code: club.id })).slice(0, CLUB_RESULTS)
  }, [query, sorted])
  const stored = value === '' ? null : byId.get(value) ?? null
  const labelOf = (clubId: string): string => {
    if (clubId === '') return ''
    const club = byId.get(clubId)
    return club ? club.name : `${clubId} (${t('picker.not-in-almanac')})`
  }
  const raw = query.trim()
  const q = fold(raw)
  const exact = raw === '' ? null : sorted.find((club) => fold(club.name) === q || fold(club.id) === q) ?? null
  const freeName = onFree !== undefined && raw !== '' && exact === null ? raw : ''
  const optionCount = matches.length + (freeName !== '' ? 1 : 0)
  const activeIndex = Math.min(active, Math.max(0, optionCount - 1))
  const activeClub = activeIndex < matches.length ? matches[activeIndex] ?? null : null
  const activeFree = freeName !== '' && activeIndex === matches.length
  const shownError = error ?? localError ?? undefined
  const contextIssue = useFieldIssue(pointer)
  const issue = shownError ? null : contextIssue
  const danger = issue !== null && issue.code !== 'missing-field' && issue.code !== 'one-of'
  const shown = focused || localError !== null ? query : value !== '' ? labelOf(value) : freeValue ?? ''
  const noteId = hint ? `${fieldId}-hint` : undefined
  const errorId = shownError ? `${fieldId}-error` : undefined
  const issueId = issue ? `${fieldId}-issue` : undefined
  const describedBy = [noteId, errorId, issueId].filter(Boolean).join(' ') || undefined
  const choose = (club: ClubHead) => {
    settled.current = true
    setLocalError(null)
    onChange(club.id)
    setQuery(club.name)
    setTyped(false)
    setFocused(false)
    input.current?.blur()
  }
  const chooseFree = (name: string) => {
    settled.current = true
    setLocalError(null)
    onFree?.(name)
    setQuery(name)
    setTyped(false)
    setFocused(false)
    input.current?.blur()
  }
  const commit = () => {
    setFocused(false)
    if (settled.current || !typed) return
    const text = query.trim()
    if (text === '') {
      setLocalError(null)
      onChange('')
      setTyped(false)
      return
    }
    const folded = fold(text)
    const match = sorted.find((club) => fold(club.name) === folded || fold(club.id) === folded)
    if (match) {
      setLocalError(null)
      onChange(match.id)
    } else if (onFree) {
      setLocalError(null)
      onFree(text)
    } else {
      setLocalError(t('picker.choose-from-list'))
    }
    setTyped(false)
  }
  return (
    <div className={`flex flex-col gap-1 combobox${shownError || danger ? ' fields-span' : ''}`}>
      <label htmlFor={fieldId} className="t-label text-muted">{label}</label>
      <input
        ref={input} id={fieldId} className="field" type="text" role="combobox" autoComplete="off"
        aria-autocomplete="list" aria-expanded={focused} aria-controls={listId}
        aria-activedescendant={focused && activeFree ? `${listId}-free` : focused && activeClub ? `${listId}-${activeClub.id}` : undefined}
        aria-describedby={describedBy} aria-invalid={shownError || danger ? true : undefined}
        value={shown} placeholder={placeholder ?? t('picker.club-placeholder')} disabled={disabled} data-pointer={pointer}
        data-testid={fieldId} data-club={value || undefined} data-stored={stored === null ? undefined : value}
        onFocus={() => {
          setFocused(true)
          if (localError === null) setQuery('')
          setTyped(false)
          setActive(0)
        }}
        onBlur={commit}
        onChange={(e) => {
          const next = e.currentTarget.value
          settled.current = false
          setQuery(next)
          setTyped(true)
          setLocalError(null)
          setActive(0)
          if (next.trim() === '') onChange('')
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setFocused(true)
            setActive((i) => Math.min(Math.max(0, optionCount - 1), i + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((i) => Math.max(0, i - 1))
          } else if (e.key === 'Enter') {
            if (focused && activeFree) {
              e.preventDefault()
              chooseFree(freeName)
            } else if (focused && activeClub) {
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
          {matches.length === 0 && freeName === '' && <li className="combobox-empty">{t('picker.no-results')}</li>}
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
          {freeName !== '' && (
            <li
              id={`${listId}-free`} role="option" aria-selected={false}
              className={`combobox-option${activeFree ? ' combobox-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault() }} onClick={() => chooseFree(freeName)}
            >
              <span className="combobox-main"><span>{t('picker.use-free', { name: freeName })}</span></span>
            </li>
          )}
        </ul>
      )}
      {hint && <p id={noteId} className="t-note m-0 text-muted">{hint}</p>}
      {shownError && <p id={errorId} role="alert" className="t-note m-0 text-danger">{shownError}</p>}
      {issue && <FieldIssueNote issue={issue} id={issueId} />}
    </div>
  )
}
