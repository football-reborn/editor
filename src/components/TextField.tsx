// TextField: a labelled single-line text input on the game's field style.
import { useId } from 'react'

import { FieldIssueNote, useFieldIssue } from './RecordIssues.tsx'

export function TextField({ label, value, onChange, id, type = 'text', placeholder, maxLength, disabled, hint, error, pointer, list }: {
  label: string
  value: string
  onChange: (value: string) => void
  id?: string
  type?: 'text' | 'search' | 'url'
  placeholder?: string
  maxLength?: number
  disabled?: boolean
  hint?: string
  error?: string
  pointer?: string
  list?: string
}) {
  const auto = useId()
  const fieldId = id ?? auto
  const contextIssue = useFieldIssue(pointer)
  const issue = error ? null : contextIssue
  const danger = issue !== null && issue.code !== 'missing-field' && issue.code !== 'one-of'
  const noteId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const issueId = issue ? `${fieldId}-issue` : undefined
  const describedBy = [noteId, errorId, issueId].filter(Boolean).join(' ') || undefined
  return (
    <div className={`flex flex-col gap-1${error ? ' fields-span' : ''}`}>
      <label htmlFor={fieldId} className="t-label text-muted">{label}</label>
      <input
        id={fieldId} className="field" type={type} value={value} placeholder={placeholder} maxLength={maxLength} disabled={disabled}
        list={list}
        aria-describedby={describedBy} aria-invalid={error || danger ? true : undefined} data-pointer={pointer} data-testid={fieldId}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
      {hint && <p id={noteId} className="t-note m-0 text-muted">{hint}</p>}
      {error && <p id={errorId} role="alert" className="t-note m-0 text-danger">{error}</p>}
      {issue && <FieldIssueNote issue={issue} id={issueId} />}
    </div>
  )
}
