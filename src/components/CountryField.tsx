// CountryField: a labelled combobox that searches the format's country codes by name or code, with an optional free name for
// a team outside the bank and the record issue at its pointer below it.
import { useId, useMemo, useRef, useState } from 'react'

import { COUNTRY_CODES, countryName } from '../i18n/countries.ts'
import { t } from '../i18n/t.ts'
import { fold } from '../app/filters.ts'
import { rankMatches } from '../app/match-rank.ts'
import { FieldIssueNote, useFieldIssue } from './RecordIssues.tsx'

const SORTED = [...COUNTRY_CODES].sort((a, b) => countryName(a).localeCompare(countryName(b)))
const labelOf = (code: string): string => (code === '' ? '' : `${countryName(code)} (${code})`)

export function CountryField({ label, value, onChange, id, disabled, placeholder, hint, error, pointer, freeValue, onFree }: {
  label: string
  value: string
  onChange: (code: string) => void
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
  const matches = useMemo(() => {
    const q = fold(query.trim())
    if (q === '') return SORTED
    const found = SORTED.filter((code) => fold(countryName(code)).includes(q) || fold(code).includes(q))
    return rankMatches(query, found, (code) => ({ name: countryName(code), code }))
  }, [query])
  const raw = query.trim()
  const q = fold(raw)
  const exact = raw === '' ? null : SORTED.find((code) => fold(code) === q || fold(countryName(code)) === q) ?? null
  const freeName = onFree !== undefined && raw !== '' && exact === null ? raw : ''
  const optionCount = matches.length + (freeName !== '' ? 1 : 0)
  const activeIndex = Math.min(active, Math.max(0, optionCount - 1))
  const activeCode = activeIndex < matches.length ? matches[activeIndex] ?? null : null
  const activeFree = freeName !== '' && activeIndex === matches.length
  const shownError = error ?? localError ?? undefined
  const contextIssue = useFieldIssue(pointer)
  const issue = shownError ? null : contextIssue
  const danger = issue !== null && issue.code !== 'missing-field' && issue.code !== 'one-of'
  const shown = focused || localError !== null ? query : value !== '' ? labelOf(value) : freeValue ?? ''
  const open = focused
  const noteId = hint ? `${fieldId}-hint` : undefined
  const errorId = shownError ? `${fieldId}-error` : undefined
  const issueId = issue ? `${fieldId}-issue` : undefined
  const describedBy = [noteId, errorId, issueId].filter(Boolean).join(' ') || undefined
  const choose = (code: string) => {
    settled.current = true
    setLocalError(null)
    onChange(code)
    setQuery(labelOf(code))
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
    const match = SORTED.find((code) => fold(code) === folded || fold(countryName(code)) === folded)
    if (match) {
      setLocalError(null)
      onChange(match)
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
        aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open && activeFree ? `${listId}-free` : open && activeCode ? `${listId}-${activeCode}` : undefined}
        aria-describedby={describedBy} aria-invalid={shownError || danger ? true : undefined}
        value={shown} placeholder={placeholder ?? t('picker.country-placeholder')} disabled={disabled} data-pointer={pointer}
        data-testid={fieldId}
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
            } else if (focused && activeCode) {
              e.preventDefault()
              choose(activeCode)
            }
          } else if (e.key === 'Escape') {
            setFocused(false)
          }
        }}
      />
      {open && (
        <ul className="combobox-list" id={listId} role="listbox" aria-label={label}>
          {matches.length === 0 && freeName === '' && <li className="combobox-empty">{t('picker.no-results')}</li>}
          {matches.map((code) => (
            <li
              key={code} id={`${listId}-${code}`} role="option" aria-selected={code === value}
              className={`combobox-option${code === activeCode ? ' combobox-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault() }} onClick={() => choose(code)}
            >
              <span>{countryName(code)}</span><span className="t-data text-muted">{code}</span>
            </li>
          ))}
          {freeName !== '' && (
            <li
              id={`${listId}-free`} role="option" aria-selected={false}
              className={`combobox-option${activeFree ? ' combobox-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault() }} onClick={() => chooseFree(freeName)}
            >
              <span>{t('picker.use-free', { name: freeName })}</span>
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
