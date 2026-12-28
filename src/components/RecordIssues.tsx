// The issues of a record in plain words: a folded list under its title, each row naming the place in the form and what is
// wrong; a context shares the same text with the fields below.
import { createContext, useContext, useMemo, type ReactNode } from 'react'

import type { RefusalCode } from '../core/format.ts'
import { issueText, type IssueRecord } from '../app/issue-text.ts'
import type { Refusal } from '../core/format.ts'
import { formatCount, t } from '../i18n/t.ts'

export interface FieldIssue {
  code: RefusalCode
  text: string
}

export const NO_FIELD_ISSUES: ReadonlyMap<string, FieldIssue> = new Map()
export const RecordIssueContext = createContext<ReadonlyMap<string, FieldIssue>>(NO_FIELD_ISSUES)

/** The issues by pointer, with a one-of on a row also under the fields that row chooses between. */
export function issuesByPointer(issues: readonly Refusal[], kind: IssueRecord): ReadonlyMap<string, FieldIssue> {
  const map = new Map<string, FieldIssue>()
  for (const issue of issues) {
    const value: FieldIssue = { code: issue.code, text: issueText({ code: issue.code, pointer: issue.pointer, kind }).text }
    if (!map.has(issue.pointer)) map.set(issue.pointer, value)
    if (issue.code !== 'one-of') continue
    const fields = issue.pointer.startsWith('/player/career/') ? ['club', 'clubName']
      : issue.pointer.startsWith('/player/nationalTeam/') || issue.pointer.startsWith('/coach/spells/') ? ['team', 'teamName']
        : []
    for (const field of fields) {
      const pointer = `${issue.pointer}/${field}`
      if (!map.has(pointer)) map.set(pointer, value)
    }
  }
  return map
}

export function RecordIssuesProvider({ issues, kind, children }: {
  issues: readonly Refusal[]
  kind: IssueRecord
  children: ReactNode
}) {
  const value = useMemo(() => issuesByPointer(issues, kind), [issues, kind])
  return <RecordIssueContext.Provider value={value}>{children}</RecordIssueContext.Provider>
}

/** The issue a field at `pointer` shows below itself, or null. */
export function useFieldIssue(pointer?: string): FieldIssue | null {
  const issues = useContext(RecordIssueContext)
  return pointer === undefined ? null : issues.get(pointer) ?? null
}

/** The muted or danger note a field shows for its issue. */
export function FieldIssueNote({ issue, id }: { issue: FieldIssue; id?: string }) {
  const muted = issue.code === 'missing-field' || issue.code === 'one-of'
  return (
    <p id={id} role={muted ? undefined : 'alert'} className={`t-note m-0 ${muted ? 'text-muted' : 'text-danger'}`}>
      {issue.text}
    </p>
  )
}

export function RecordIssues({ issues, kind, onOpen, testId }: {
  issues: readonly Refusal[]
  kind: IssueRecord
  onOpen: (refusal: Refusal) => void
  testId: string
}) {
  if (issues.length === 0) return null
  return (
    <section data-testid={testId}>
      <details className="more-details">
        <summary className="t-label text-muted">
          {t(issues.length === 1 ? 'issues.title.one' : 'issues.title.other', { n: formatCount(issues.length) })}
        </summary>
        <ul className="rows m-0 list-none p-0">
          {issues.map((refusal, i) => {
            const { where, text } = issueText({ code: refusal.code, pointer: refusal.pointer, kind })
            return (
              <li key={`${refusal.code}-${refusal.pointer}-${i}`}>
                <button
                  type="button" className="row-btn issue-btn" data-testid={`issue-${i}`} data-issue-pointer={refusal.pointer}
                  onClick={() => onOpen(refusal)}
                >
                  <span className="issue-where">{where}</span>
                  <span className="issue-text">{text}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </details>
    </section>
  )
}
