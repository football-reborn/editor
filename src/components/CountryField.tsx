// CountryField: a labelled combobox that searches the format's country codes by name or code.
import { useId, useMemo, useRef, useState } from 'react'

import { COUNTRY_CODES, countryName } from '../i18n/countries.ts'
import { t } from '../i18n/t.ts'
import { fold } from '../app/filters.ts'

const SORTED = [...COUNTRY_CODES].sort((a, b) => countryName(a).localeCompare(countryName(b)))
const labelOf = (code: string): string => (code === '' ? '' : `${countryName(code)} (${code})`)

export function CountryField({ label, value, onChange, id, disabled, placeholder, hint, error, pointer }: {
  label: string
  value: string
  onChange: (code: string) => void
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
  const matches = useMemo(() => {
    const q = fold(query.trim())
    if (q === '') return SORTED
    return SORTED.filter((code) => fold(countryName(code)).includes(q) || fold(code).includes(q))
  }, [query])
  const shown = focused ? query : labelOf(value)
  const open = focused && matches.length >= 0
  const activeCode = matches[Math.min(active, Math.max(0, matches.length - 1))] ?? null
  const noteId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const describedBy = [noteId, errorId].filter(Boolean).join(' ') || undefined
  const choose = (code: string) => {
    onChange(code)
    setQuery(labelOf(code))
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
    const exact = SORTED.find((code) => fold(code) === q || fold(countryName(code)) === q)
    if (exact) onChange(exact)
    setTyped(false)
  }
  return (
    <div className={`flex flex-col gap-1 combobox${error ? ' fields-span' : ''}`}>
      <label htmlFor={fieldId} className="t-label text-muted">{label}</label>
      <input
        ref={input} id={fieldId} className="field" type="text" role="combobox" autoComplete="off"
        aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open && activeCode ? `${listId}-${activeCode}` : undefined}
        aria-describedby={describedBy} aria-invalid={error ? true : undefined}
        value={shown} placeholder={placeholder ?? t('picker.country-placeholder')} disabled={disabled} data-pointer={pointer}
        data-testid={fieldId}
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
            if (focused && activeCode) {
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
          {matches.length === 0 && <li className="combobox-empty">{t('picker.no-results')}</li>}
          {matches.map((code) => (
            <li
              key={code} id={`${listId}-${code}`} role="option" aria-selected={code === value}
              className={`combobox-option${code === activeCode ? ' combobox-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault() }} onClick={() => choose(code)}
            >
              <span>{countryName(code)}</span><span className="t-data text-muted">{code}</span>
            </li>
          ))}
        </ul>
      )}
      {hint && <p id={noteId} className="t-note m-0 text-muted">{hint}</p>}
      {error && <p id={errorId} role="alert" className="t-note m-0 text-danger">{error}</p>}
    </div>
  )
}
