// A club's record: the head with its actions (a sheet on the phone), the issues, the section tabs and the Club section for now.
// Changes save through the draft store; the issues are read from the validator 500 ms after a change.
import { useEffect, useMemo, useState } from 'react'

import { flushDrafts, useRecord } from '../../stores/draft.ts'
import { useAlmanacs, getStore } from '../../stores/almanacs.ts'
import { useNav } from '../../app/screens.ts'
import { loadIssueContent, recordIssues } from '../../app/record-issues.ts'
import { clubIdProblem, foundedYear, unknownFieldsOfClub } from '../../app/club-edit.ts'
import { manifestAreas, type AreaRow } from '../../app/manifest-edit.ts'
import type { IdProblem } from '../../app/new-person.ts'
import { requestRowOpen } from '../../app/row-summaries.ts'
import type { Refusal } from '../../core/format.ts'
import type { Doc } from '../../core/types.ts'
import { int, text } from '../../core/values.ts'
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx'
import { Icon } from '../../components/Icon.tsx'
import { RefList, type RefPerson } from '../../components/RefList.tsx'
import { Sheet } from '../../components/Sheet.tsx'
import { Spinner } from '../../components/Spinner.tsx'
import { TextField } from '../../components/TextField.tsx'
import type { Key } from '../../i18n/en.ts'
import { formatCount, t } from '../../i18n/t.ts'
import { ClubSection } from './ClubSection.tsx'
import { KitsSection } from './KitsSection.tsx'
import { PlayersSection } from './PlayersSection.tsx'
import { SourcesSection } from './SourcesSection.tsx'
import { TrophiesSection } from './TrophiesSection.tsx'
import { availableSection, CLUB_SECTIONS, sectionForPointer, type ClubSectionId } from './sections.ts'
import { useClubsView } from './view.ts'

const ISSUE_DELAY_MS = 500

const idErrorKey = (problem: IdProblem, year: number | null): string | null => {
  if (problem === null) return null
  if (problem === 'required') return t('new-club.id.required')
  if (problem === 'rule') return t('new-club.id.rule')
  if (problem === 'year') return t('new-club.id.year', { year: year ?? '' })
  return t('new-club.id.taken')
}

/** Focuses the field at `pointer`: a closed row shows its fields a frame later, so the nearest parent serves only at the last try. */
function focusPointer(pointer: string, tries = 4): void {
  if (pointer === '') {
    document.querySelector<HTMLElement>('[data-club-head]')?.focus()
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
  document.querySelector<HTMLElement>('[data-club-head]')?.focus()
}

export function ClubRecord({ almanacKey, id, at, wide, onBack }: {
  almanacKey: string
  id: string
  at?: string
  wide: boolean
  onBack: () => void
}) {
  const reset = useNav((n) => n.reset)
  const { doc, change, state, missing } = useRecord(almanacKey, 'clubs', id)
  const heads = useAlmanacs((s) => (s.openKey === almanacKey ? s.openHeads : null))
  const clubs = heads?.clubs ?? []
  const people = heads?.people ?? []
  const setNotice = useClubsView((s) => s.setNotice)
  const taken = (candidate: string): boolean => clubs.some((club) => club.id === candidate && candidate !== id)
  const [issues, setIssues] = useState<Refusal[]>([])
  const [section, setSection] = useState<ClubSectionId>('club')
  const [areas, setAreas] = useState<AreaRow[]>([])
  const [almanacYear, setAlmanacYear] = useState(() => new Date().getFullYear())
  const [actionsOpen, setActionsOpen] = useState(false)
  const [changeIdOpen, setChangeIdOpen] = useState(false)
  const [newId, setNewId] = useState(id)
  const [idBusy, setIdBusy] = useState(false)
  const [idError, setIdError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteRefs, setDeleteRefs] = useState<RefPerson[] | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const displayName = doc ? text(doc.name) ?? id : id
  const founded = doc ? text(doc.founded) ?? '' : ''
  const hasDoc = doc !== null
  const referCount = useMemo(() => people.filter((person) => person.teams.includes(id)).length, [people, id])

  useEffect(() => {
    let live = true
    void getStore().then((store) => store.manifest(almanacKey)).then((manifest) => {
      if (!live || !manifest) return
      setAreas(manifestAreas(manifest))
      const year = int(manifest.year)
      if (year !== null) setAlmanacYear(year)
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
      void loadIssueContent(almanacKey, 'clubs', id, doc).then((content) => {
        if (!live) return
        const year = int(content.manifest.year)
        if (year !== null) setAlmanacYear(year)
        setIssues(recordIssues('clubs', id, doc, content))
      }).catch(() => { if (live) setIssues([]) })
    }, ISSUE_DELAY_MS)
    return () => { live = false; clearTimeout(timer) }
  }, [almanacKey, id, doc])

  useEffect(() => {
    if (at === undefined || !hasDoc) return undefined
    setSection(availableSection(sectionForPointer(at), doc ?? undefined))
    const timer = setTimeout(() => focusPointer(at), 0)
    return () => clearTimeout(timer)
    // the pointer is focused once, when the record or the route opens, not on every later edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, hasDoc])

  useEffect(() => {
    if (!changeIdOpen) return
    setNewId(id)
    setIdError(null)
  }, [changeIdOpen, id])

  const openIssue = (refusal: Refusal) => {
    setSection(availableSection(sectionForPointer(refusal.pointer), doc ?? undefined))
    setTimeout(() => focusPointer(refusal.pointer), 0)
  }

  const foundedYearValue = foundedYear(founded)
  const problem = changeIdOpen ? clubIdProblem(newId, founded, taken) : null
  const problemText = idError ?? idErrorKey(problem, foundedYearValue)

  const changeId = async () => {
    if (problem !== null || doc === null) return
    setIdBusy(true)
    setIdError(null)
    try {
      await flushDrafts()
      const count = await useAlmanacs.getState().renameDoc(almanacKey, 'clubs', id, newId.trim())
      setNotice(t(`club.renamed.${count === 1 ? 'one' : 'other'}` as Key, { n: formatCount(count), count }))
      setChangeIdOpen(false)
      reset({ name: 'record', key: almanacKey, tab: 'clubs', id: newId.trim() })
    } catch {
      setIdError(t('person.rename-failed'))
    } finally {
      setIdBusy(false)
    }
  }

  const openDelete = () => {
    setDeleteError(null)
    setDeleteRefs(null)
    setDeleteOpen(true)
    void (async () => {
      try {
        const refs = await (await getStore()).whoRefers(almanacKey, id)
        setDeleteRefs(refs)
      } catch {
        setDeleteError(t('refs.failed'))
      }
    })()
  }

  const remove = async () => {
    if (doc === null) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await flushDrafts()
      await useAlmanacs.getState().removeDoc(almanacKey, 'clubs', id)
      setDeleteOpen(false)
      reset({ name: 'almanac', key: almanacKey, tab: 'clubs' })
    } catch {
      setDeleteError(t('club.delete-failed'))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (missing) {
    return (
      <div className="flex flex-col gap-3">
        {!wide && (
          <button type="button" className="btn btn-back self-start" data-testid="btn-back-clubs" onClick={onBack}>
            <Icon name="back" />{t('clubs.back')}
          </button>
        )}
        <p role="alert" className="panel panel-need m-0 text-danger" data-testid="club-missing">{t('club.missing')}</p>
      </div>
    )
  }
  if (!doc) {
    return (
      <div className="flex items-center gap-3" role="status" data-testid="club-loading">
        <Spinner label={t('almanac.loading')} />
        <p className="m-0">{t('almanac.loading')}</p>
      </div>
    )
  }

  const deleteText = deleteRefs && deleteRefs.length > 0
    ? `${t('club.delete-text', { name: displayName })} ${t(`club.delete-refs.${deleteRefs.length === 1 ? 'one' : 'other'}` as Key, { n: formatCount(deleteRefs.length), count: deleteRefs.length })}`
    : t('club.delete-text', { name: displayName })

  return (
    <div className="flex flex-col gap-4" data-testid="club-record" data-id={id}>
      <section className="person-head panel" data-testid="club-head" data-club-head="" tabIndex={-1} aria-labelledby="club-head-name">
        <div className="person-head-top">
          {!wide && (
            <button type="button" className="btn btn-back person-head-back" data-testid="btn-back-clubs" onClick={onBack}>
              <Icon name="back" />{t('clubs.back')}
            </button>
          )}
          <h2 id="club-head-name" className="person-head-name" data-testid="club-name">{displayName}</h2>
          {wide ? (
            <div className="person-head-keys">
              <button type="button" className="btn" data-testid="btn-club-change-id" onClick={() => setChangeIdOpen(true)}>
                {t('person.change-id')}
              </button>
              <button
                type="button" className="btn text-danger" data-testid="btn-club-delete"
                onClick={openDelete}
              >{t('person.delete')}</button>
            </div>
          ) : (
            <button
              type="button" className="btn person-head-actions" data-testid="btn-club-actions"
              onClick={() => setActionsOpen(true)}
            >{t('person.actions')}</button>
          )}
        </div>
        <div className="person-head-meta">
          <p className="t-data m-0 text-muted" data-testid="club-id">{id}</p>
          <p
            role="status" aria-live="polite" data-testid="club-state" data-state={state}
            className={`t-label m-0 ${state === 'error' ? 'text-danger' : 'text-muted'}`}
          >{state === 'saved' ? t('person.saved') : state === 'saving' ? t('person.saving') : t('person.save-error')}</p>
        </div>
      </section>

      {issues.length > 0 && (
        <section aria-labelledby="club-issues-title" data-testid="club-issues">
          <h3 id="club-issues-title" className="t-label m-0 mb-1 text-muted">{t('person.issues')}</h3>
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

      <div role="tablist" className="person-tabs" aria-label={t('club.sections')} data-testid="club-sections">
        {CLUB_SECTIONS.map((s) => {
          const here = s.id === section
          return (
            <button
              key={s.id} type="button" role="tab" className={`btn btn-back ${here ? 'btn-primary' : ''}`}
              aria-selected={here} aria-current={here ? 'page' : undefined} data-testid={`section-${s.id}`}
              onClick={() => setSection(s.id)}
            >{t(`club.section.${s.id}` as Key)}</button>
          )
        })}
      </div>

      {section === 'club' && (
        <ClubSection key={id} doc={doc} change={change} id={id} areas={areas} almanacYear={almanacYear} />
      )}
      {section === 'kits' && <KitsSection key={id} doc={doc} change={change} clubName={displayName} />}
      {section === 'trophies' && (
        <TrophiesSection key={id} almanacKey={almanacKey} team={id} doc={doc} change={change} />
      )}
      {section === 'players' && <PlayersSection almanacKey={almanacKey} id={id} people={people} />}
      {section === 'sources' && <SourcesSection key={id} doc={doc} change={change} other={unknownFieldsOfClub(doc)} />}

      {actionsOpen && (
        <Sheet id="club-actions" title={t('person.actions')} onClose={() => setActionsOpen(false)}>
          <div className="record-actions">
            <button
              type="button" className="btn record-action" data-testid="btn-club-change-id"
              onClick={() => { setActionsOpen(false); setChangeIdOpen(true) }}
            >{t('person.change-id')}</button>
            <button
              type="button" className="btn record-action record-action-danger text-danger" data-testid="btn-club-delete"
              onClick={() => { setActionsOpen(false); openDelete() }}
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
          <p className="m-0 mb-2" data-testid="change-id-note">{t('club.change-id-note')}</p>
          <p className="t-note m-0 mb-3 text-muted" data-testid="change-id-count">
            {t(`club.change-id-count.${referCount === 1 ? 'one' : 'other'}` as Key, { n: formatCount(referCount), count: referCount })}
          </p>
          <TextField
            label={t('person.change-id-label')} value={newId} id="change-id-input"
            onChange={(value) => { setNewId(value); setIdError(null) }}
            error={problemText ?? undefined} hint={t('new-club.id-hint')}
          />
        </Sheet>
      )}

      {deleteOpen && (
        <ConfirmDialog
          id="delete-club" title={t('club.delete-title')} text={deleteText}
          confirm={t('person.delete')} busy={deleteBusy || deleteRefs === null} error={deleteError}
          onConfirm={() => { void remove() }} onCancel={() => setDeleteOpen(false)}
        >
          {deleteRefs === null && deleteError === null && <p className="t-note m-0 mb-2 text-muted" data-testid="delete-refs-loading">{t('refs.loading')}</p>}
          {deleteRefs !== null && <RefList almanacKey={almanacKey} refs={deleteRefs} />}
        </ConfirmDialog>
      )}
    </div>
  )
}
