// SelectField: a labelled select on the game's field style, showing the record issue at its pointer below it.
import { useId } from 'react'

import { FieldIssueNote, useFieldIssue } from './RecordIssues.tsx'

export interface SelectOption {
  value: string
  label: string
}

export function SelectField({ label, value, options, onChange, id, disabled, pointer, hint, error }: {
  label: string
  value: string
  options: readonly SelectOption[]
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  pointer?: string
  hint?: string
  error?: string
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
    <div className={`flex flex-col gap-1${error || danger ? ' fields-span' : ''}`}>
      <label htmlFor={fieldId} className="t-label text-muted">{label}</label>
      <select
        id={fieldId} className="field" value={value} disabled={disabled} data-pointer={pointer} data-testid={fieldId}
        aria-describedby={describedBy} aria-invalid={error || danger ? true : undefined}
        onChange={(e) => onChange(e.currentTarget.value)}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {hint && <p id={noteId} className="t-note m-0 text-muted">{hint}</p>}
      {error && <p id={errorId} role="alert" className="t-note m-0 text-danger">{error}</p>}
      {issue && <FieldIssueNote issue={issue} id={issueId} />}
    </div>
  )
}
