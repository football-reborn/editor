// NumberField: a labelled integer field that keeps the typed text; it gives an integer, undefined when empty, and nothing
// while the text is not an integer.
import { useEffect, useId, useState } from 'react'

import { FieldIssueNote, useFieldIssue } from './RecordIssues.tsx'

const INTEGER = /^[+-]?\d+$/

/** The integer the text names, or undefined when it is empty or not an integer. */
export function parseInteger(text: string): number | undefined {
  const s = text.trim()
  if (s === '') return undefined
  if (!INTEGER.test(s)) return undefined
  const n = Number(s)
  return Number.isInteger(n) ? n : undefined
}

export function NumberField({ label, value, onChange, id, placeholder, disabled, hint, error, pointer }: {
  label: string
  value: number | undefined
  onChange: (value: number | undefined) => void
  id?: string
  placeholder?: string
  disabled?: boolean
  hint?: string
  error?: string
  pointer?: string
}) {
  const auto = useId()
  const fieldId = id ?? auto
  const [text, setText] = useState(() => (value === undefined ? '' : String(value)))
  // keep the typed text while it names the value: only an outside change of the value rewrites the field
  useEffect(() => {
    if (parseInteger(text) !== value) setText(value === undefined ? '' : String(value))
  }, [value])
  const contextIssue = useFieldIssue(pointer)
  const issue = error ? null : contextIssue
  const danger = issue !== null && issue.code !== 'missing-field' && issue.code !== 'one-of'
  const noteId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const issueId = issue ? `${fieldId}-issue` : undefined
  const describedBy = [noteId, errorId, issueId].filter(Boolean).join(' ') || undefined
  const change = (raw: string) => {
    setText(raw)
    const s = raw.trim()
    if (s === '') {
      onChange(undefined)
      return
    }
    if (!INTEGER.test(s)) return
    const n = Number(s)
    if (Number.isInteger(n)) onChange(n)
  }
  return (
    <div className={`flex flex-col gap-1${error ? ' fields-span' : ''}`}>
      <label htmlFor={fieldId} className="t-label text-muted">{label}</label>
      <input
        id={fieldId} className="field t-data" type="text" inputMode="numeric" value={text} placeholder={placeholder}
        disabled={disabled} aria-describedby={describedBy} aria-invalid={error || danger ? true : undefined} data-pointer={pointer} data-testid={fieldId}
        onChange={(e) => change(e.currentTarget.value)}
      />
      {hint && <p id={noteId} className="t-note m-0 text-muted">{hint}</p>}
      {error && <p id={errorId} role="alert" className="t-note m-0 text-danger">{error}</p>}
      {issue && <FieldIssueNote issue={issue} id={issueId} />}
    </div>
  )
}
