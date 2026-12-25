// A person's record: the head with its actions (a sheet on the phone), the issues, the section tabs and the Person section for
// now. Changes save through the draft store; the issues are read from the validator 500 ms after a change.
import { useEffect, useState } from 'react'

import { flushDrafts, useRecord } from '../../stores/draft.ts'
import { useAlmanacs, getStore } from '../../stores/almanacs.ts'
import { useNav } from '../../app/screens.ts'
import { loadIssueContent, recordIssues } from '../../app/record-issues.ts'
import { duplicatePersonId, idRuleProblem, type IdProblem } from '../../app/new-person.ts'
import { requestRowOpen } from '../../app/row-summaries.ts'
import type { Refusal } from '../../core/format.ts'
import type { Doc } from '../../core/types.ts'
import { int, isDoc, text, type Path } from '../../core/values.ts'
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { Spinner } from '../../components/Spinner.tsx'
import { TextField } from '../../components/TextField.tsx'
import type { Key } from '../../i18n/en.ts'
import { t } from '../../i18n/t.ts'
import { CareerSection } from './CareerSection.tsx'
import { CoachSection } from './CoachSection.tsx'
import { HonoursSection } from './HonoursSection.tsx'
import { PersonSection } from './PersonSection.tsx'
import { PlayerSection } from './PlayerSection.tsx'
import { RatingsSection } from './RatingsSection.tsx'
import { SourcesSection } from './SourcesSection.tsx'
import { availableSection, PERSON_SECTIONS, sectionForPointer, sectionPresent, type PersonSectionId } from './sections.ts'

const ISSUE_DELAY_MS = 500

const idErrorKey = (problem: IdProblem): string | null => {
  if (problem === null) return null
  if (problem === 'required') return t('person.id.required')
  if (problem === 'rule') return t('person.id.rule')
  if (problem === 'year') return t('person.id.year')
  return t('person.id.taken')
}

/** Focuses the field at `pointer`: a closed row shows its fields a frame later, so the nearest parent serves only at the last try. */
function focusPointer(pointer: string, tries = 4): void {
  if (pointer === '') {
    document.querySelector<HTMLElement>('[data-person-head]')?.focus()
    return
  }
  requestRowOpen(pointer)
  const segments = pointer.split('/').filter((s) => s !== '')
  for (let i = segments.length; i > (tries > 0 ? segments.length - 1 : 0); i--) {
    const path = '/' + segments.slice(0, i).join('/')
    const el = document.querySelector<HTMLElement>(`[data-pointer="${path.replace(/["\\]/g, '\\$&')}"]`)
    if (el) {
      el.focus()
      el.scrollIntoView?.({ block: 'center' })
      return
    }
  }
  if (tries > 0) {
    requestAnimationFrame(() => focusPointer(pointer, tries - 1))
    return
  }
  document.querySelector<HTMLElement>('[data-person-head]')?.focus()
}

export function PersonRecord({ almanacKey, id, at, wide, onBack }: {
  almanacKey: string
  id: string
  at?: string
  wide: boolean
  onBack: () => void
}) {
  const reset = useNav((n) => n.reset)
  const { doc, change, state, missing } = useRecord(almanacKey, 'people', id)
  const heads = useAlmanacs((s) => (s.openKey === almanacKey ? s.openHeads : null))
  const clubs = heads?.clubs ?? []
  const people = heads?.people ?? []
  const taken = (candidate: string): boolean => people.some((p) => p.id === candidate)
  const [issues, setIssues] = useState<Refusal[]>([])
  const [section, setSection] = useState<PersonSectionId>('person')
  const [focusAt, setFocusAt] = useState<string | undefined>(at)
  const [almanacYear, setAlmanacYear] = useState(() => new Date().getFullYear())
  const [actionsOpen, setActionsOpen] = useState(false)
  const [changeIdOpen, setChangeIdOpen] = useState(false)
  const [newId, setNewId] = useState(id)
  const [idBusy, setIdBusy] = useState(false)
  const [idError, setIdError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const name = doc && isDoc(doc.name) ? doc.name : null
  const displayName = text(name?.known) ?? id
  const born = doc ? text(doc.born) ?? '' : ''
  const hasDoc = doc !== null

  useEffect(() => {
    let live = true
    void getStore().then((store) => store.manifest(almanacKey)).then((manifest) => {
      const year = manifest ? int(manifest.year) : null
      if (live && year !== null) setAlmanacYear(year)
    }).catch(() => {})
    return () => { live = false }
  }, [almanacKey])

  useEffect(() => {
    if (!doc) {
      setIssues([])
      return undefined
    }
    let live = true
    const timer = setTimeout(() => {
      void loadIssueContent(almanacKey, 'people', id, doc).then((content) => {
        if (!live) return
        const year = int(content.manifest.year)
        if (year !== null) setAlmanacYear(year)
        setIssues(recordIssues('people', id, doc, content))
      }).catch(() => { if (live) setIssues([]) })
    }, ISSUE_DELAY_MS)
    return () => { live = false; clearTimeout(timer) }
  }, [almanacKey, id, doc])

  useEffect(() => { setFocusAt(at) }, [id, at])

  useEffect(() => {
    if (at === undefined || !hasDoc) return undefined
    setSection(availableSection(sectionForPointer(at), doc ?? undefined))
    const timer = setTimeout(() => focusPointer(at), 0)
    return () => clearTimeout(timer)
    // the pointer is focused once, when the record or the route opens, not on every later edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, hasDoc])

  useEffect(() => {
    if (doc && !sectionPresent(section, doc)) setSection('person')
  }, [doc, section])

  useEffect(() => {
    if (!changeIdOpen) return
    setNewId(id)
    setIdError(null)
  }, [changeIdOpen, id])

  const openIssue = (refusal: Refusal) => {
    setFocusAt(refusal.pointer)
    setSection(availableSection(sectionForPointer(refusal.pointer), doc ?? undefined))
    setTimeout(() => focusPointer(refusal.pointer), 0)
  }

  const problem = changeIdOpen ? idRuleProblem(newId, born, (candidate) => candidate !== id && taken(candidate)) : null
  const problemText = idError ?? idErrorKey(problem)

  const changeId = async () => {
    if (problem !== null || doc === null) return
    setIdBusy(true)
    setIdError(null)
    try {
      await flushDrafts()
      await useAlmanacs.getState().renameDoc(almanacKey, 'people', id, newId.trim())
      setChangeIdOpen(false)
      reset({ name: 'record', key: almanacKey, tab: 'people', id: newId.trim() })
    } catch {
      setIdError(t('person.rename-failed'))
    } finally {
      setIdBusy(false)
    }
  }

  const duplicate = async () => {
    if (doc === null) return
    setActionError(null)
    const nextId = duplicatePersonId(displayName, born, taken)
    if (nextId === '') {
      setActionError(t('person.duplicate-failed'))
      return
    }
    try {
      await flushDrafts()
      await useAlmanacs.getState().addDoc(almanacKey, 'people', nextId, doc)
      reset({ name: 'record', key: almanacKey, tab: 'people', id: nextId })
    } catch {
      setActionError(t('person.duplicate-failed'))
    }
  }

  const remove = async () => {
    if (doc === null) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await flushDrafts()
      await useAlmanacs.getState().removeDoc(almanacKey, 'people', id)
      setDeleteOpen(false)
      reset({ name: 'almanac', key: almanacKey, tab: 'people' })
    } catch {
      setDeleteError(t('person.delete-failed'))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (missing) {
    return (
      <div className="flex flex-col gap-3">
        {!wide && (
          <button type="button" className="btn btn-back self-start" data-testid="btn-back-people" onClick={onBack}>
            <Icon name="back" />{t('people.back')}
          </button>
        )}
        <p role="alert" className="panel panel-need m-0 text-danger" data-testid="person-missing">{t('person.missing')}</p>
      </div>
    )
  }
  if (!doc) {
    return (
      <div className="flex items-center gap-3" role="status" data-testid="person-loading">
        <Spinner label={t('almanac.loading')} />
        <p className="m-0">{t('almanac.loading')}</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="person-record" data-id={id}>
      <section className="person-head panel" data-testid="person-head" data-person-head="" tabIndex={-1} aria-labelledby="person-head-name">
        <div className="person-head-top">
          {!wide && (
            <button type="button" className="btn btn-back person-head-back" data-testid="btn-back-people" onClick={onBack}>
              <Icon name="back" />{t('people.back')}
            </button>
          )}
          <h2 id="person-head-name" className="person-head-name" data-testid="person-name">{displayName}</h2>
          {wide ? (
            <div className="person-head-keys">
              <button type="button" className="btn" data-testid="btn-person-duplicate" onClick={() => { void duplicate() }}>
                {t('person.duplicate')}
              </button>
              <button type="button" className="btn" data-testid="btn-person-change-id" onClick={() => setChangeIdOpen(true)}>
                {t('person.change-id')}
              </button>
              <button
                type="button" className="btn text-danger" data-testid="btn-person-delete"
                onClick={() => { setDeleteError(null); setDeleteOpen(true) }}
              >{t('person.delete')}</button>
            </div>
          ) : (
            <button
              type="button" className="btn person-head-actions" data-testid="btn-person-actions"
              onClick={() => setActionsOpen(true)}
            >{t('person.actions')}</button>
          )}
        </div>
        <div className="person-head-meta">
          <p className="t-data m-0 text-muted" data-testid="person-id">{id}</p>
          <p
            role="status" aria-live="polite" data-testid="person-state" data-state={state}
            className={`t-label m-0 ${state === 'error' ? 'text-danger' : 'text-muted'}`}
          >{state === 'saved' ? t('person.saved') : state === 'saving' ? t('person.saving') : t('person.save-error')}</p>
        </div>
        {actionError && <p role="alert" className="m-0 text-danger" data-testid="person-action-error">{actionError}</p>}
      </section>

      {issues.length > 0 && (
        <section aria-labelledby="person-issues-title" data-testid="person-issues">
          <h3 id="person-issues-title" className="t-label m-0 mb-1 text-muted">{t('person.issues')}</h3>
          <ul className="rows m-0 list-none p-0">
            {issues.map((refusal, i) => (
              <li key={`${refusal.code}-${refusal.pointer}-${i}`}>
                <button
                  type="button" className="row-btn issue-btn" data-testid={`issue-${i}`} data-issue-pointer={refusal.pointer}
                  onClick={() => openIssue(refusal)}
                >
                  <span className="min-w-0 flex-1">{t(`issue.${refusal.code}` as Key)}</span>
                  <span className="t-data text-muted">{refusal.pointer || '/'}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div role="tablist" className="person-tabs" aria-label={t('person.sections')} data-testid="person-sections">
        {PERSON_SECTIONS.filter((s) => sectionPresent(s.id, doc)).map((s) => {
          const here = s.id === section
          return (
            <button
              key={s.id} type="button" role="tab" className={`btn btn-back ${here ? 'btn-primary' : ''}`}
              aria-selected={here} aria-current={here ? 'page' : undefined} data-testid={`section-${s.id}`}
              onClick={() => { setFocusAt(undefined); setSection(s.id) }}
            >{t(`person.section.${s.id}` as Key)}</button>
          )
        })}
      </div>

      {section === 'person' && (
        <PersonSection key={id} doc={doc} change={change} almanacYear={almanacYear} clubs={clubs} displayName={displayName} />
      )}
      {section === 'player' && <PlayerSection key={id} doc={doc} change={change} clubs={clubs} />}
      {section === 'ratings' && <RatingsSection key={id} doc={doc} change={change} at={focusAt} />}
      {section === 'career' && <CareerSection key={id} doc={doc} change={change} clubs={clubs} almanacYear={almanacYear} />}
      {section === 'honours' && <HonoursSection key={id} doc={doc} change={change} almanacKey={almanacKey} clubs={clubs} />}
      {section === 'coach' && <CoachSection key={id} doc={doc} change={change} almanacKey={almanacKey} clubs={clubs} />}
      {section === 'sources' && <SourcesSection key={id} doc={doc} change={change} />}

      {actionsOpen && (
        <Sheet id="person-actions" title={t('person.actions')} onClose={() => setActionsOpen(false)}>
          <div className="record-actions">
            <button
              type="button" className="btn record-action" data-testid="btn-person-duplicate"
              onClick={() => { setActionsOpen(false); void duplicate() }}
            >{t('person.duplicate')}</button>
            <button
              type="button" className="btn record-action" data-testid="btn-person-change-id"
              onClick={() => { setActionsOpen(false); setChangeIdOpen(true) }}
            >{t('person.change-id')}</button>
            <button
              type="button" className="btn record-action record-action-danger text-danger" data-testid="btn-person-delete"
              onClick={() => { setActionsOpen(false); setDeleteError(null); setDeleteOpen(true) }}
            >{t('person.delete')}</button>
          </div>
        </Sheet>
      )}

      {changeIdOpen && (
        <Sheet
          id="change-id" title={t('person.change-id-title')} onClose={() => setChangeIdOpen(false)}
          foot={(
            <>
              <button type="button" className="btn btn-back" data-testid="btn-change-id-cancel" onClick={() => setChangeIdOpen(false)}>
                {t('app.cancel')}
              </button>
              <button
                type="button" className="btn btn-primary" data-testid="btn-change-id-confirm"
                disabled={idBusy || problem !== null} onClick={() => { void changeId() }}
              >{t('person.change-id')}</button>
            </>
          )}
        >
          <p className="m-0 mb-3" data-testid="change-id-note">{t('person.change-id-note')}</p>
          <TextField
            label={t('person.change-id-label')} value={newId} id="change-id-input"
            onChange={(value) => { setNewId(value); setIdError(null) }}
            error={problemText ?? undefined} hint={t('person.id.rule')}
          />
        </Sheet>
      )}

      {deleteOpen && (
        <ConfirmDialog
          id="delete-person" title={t('person.delete-title')} text={t('person.delete-text', { name: displayName })}
          confirm={t('person.delete')} busy={deleteBusy} error={deleteError}
          onConfirm={() => { void remove() }} onCancel={() => setDeleteOpen(false)}
        />
      )}
    </div>
  )
}
