// Nations: the list of national teams held in the open almanac, the New nation dialog and the open record with its trophies,
// sources and other data beside it from 900 px or alone on the phone.
import { useEffect, useState } from 'react'

import { currentScreen, useNav } from '../app/screens.ts'
import { newNationDoc, unknownFieldsOfNation } from '../app/nation-edit.ts'
import { loadIssueContent, recordIssues } from '../app/record-issues.ts'
import { requestRowOpen } from '../app/row-summaries.ts'
import type { Refusal } from '../core/format.ts'
import type { NationHead } from '../core/types.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { CountryField } from '../components/CountryField.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { Icon } from '../components/Icon.tsx'
import { RefList, type RefPerson } from '../components/RefList.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { useWide } from '../components/useWide.ts'
import { countryName } from '../i18n/countries.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, t } from '../i18n/t.ts'
import { flushDrafts, useRecord } from '../stores/draft.ts'
import { getStore, useAlmanacs } from '../stores/almanacs.ts'
import { AlmanacFrame } from './AlmanacFrame.tsx'
import { SourcesSection } from './club/SourcesSection.tsx'
import { TrophiesSection } from './club/TrophiesSection.tsx'

const ISSUE_DELAY_MS = 500

type NationSectionId = 'trophies' | 'sources'

const NATION_SECTIONS: readonly NationSectionId[] = ['trophies', 'sources']

const sectionForPointer = (pointer: string): NationSectionId => (pointer.split('/')[1] === 'sources' ? 'sources' : 'trophies')

function focusPointer(pointer: string, tries = 2): void {
  if (pointer === '') {
    document.querySelector<HTMLElement>('[data-nation-head]')?.focus()
    return
  }
  requestRowOpen(pointer)
  const segments = pointer.split('/').filter((s) => s !== '')
  for (let i = segments.length; i > 0; i--) {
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
  document.querySelector<HTMLElement>('[data-nation-head]')?.focus()
}

function NewNationDialog({ almanacKey, takenIds, onClose }: {
  almanacKey: string
  takenIds: readonly string[]
  onClose: () => void
}) {
  const push = useNav((n) => n.push)
  const [country, setCountry] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const taken = country !== '' && takenIds.includes(country)
  const missing = country === ''
  const valid = !missing && !taken
  const error = tried
    ? missing ? t('new-nation.country-required') : taken ? t('new-nation.taken') : undefined
    : undefined
  const create = async () => {
    if (busy) return
    setTried(true)
    if (!valid) {
      document.getElementById('new-nation-country')?.focus()
      return
    }
    setBusy(true)
    setFailed(false)
    try {
      await flushDrafts()
      await useAlmanacs.getState().addDoc(almanacKey, 'nations', country, newNationDoc())
      onClose()
      push({ name: 'record', key: almanacKey, tab: 'nations', id: country })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      id="new-nation" title={t('new-nation.title')} onClose={onClose}
      foot={(
        <>
          <button type="button" className="btn btn-back" data-testid="btn-new-nation-cancel" onClick={onClose}>
            {t('app.cancel')}
          </button>
          <button
            type="button" className="btn btn-primary" data-testid="btn-new-nation-create"
            disabled={busy} onClick={() => { void create() }}
          >{t('new-nation.create')}</button>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <CountryField
          label={t('new-nation.country')} value={country} onChange={setCountry} id="new-nation-country"
          error={error}
        />
        {failed && <p role="alert" className="m-0 text-danger" data-testid="new-nation-error">{t('new-nation.failed')}</p>}
      </div>
    </Sheet>
  )
}

function NationRecord({ almanacKey, id, at, wide, onBack }: {
  almanacKey: string
  id: string
  at?: string
  wide: boolean
  onBack: () => void
}) {
  const reset = useNav((n) => n.reset)
  const { doc, change, state, missing } = useRecord(almanacKey, 'nations', id)
  const [issues, setIssues] = useState<Refusal[]>([])
  const [section, setSection] = useState<NationSectionId>('trophies')
  const [actionsOpen, setActionsOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteRefs, setDeleteRefs] = useState<RefPerson[] | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const hasDoc = doc !== null
  const displayName = countryName(id)

  useEffect(() => {
    if (!doc) {
      setIssues([])
      return undefined
    }
    let live = true
    const timer = setTimeout(() => {
      void loadIssueContent(almanacKey, 'nations', id, doc).then((content) => {
        if (!live) return
        setIssues(recordIssues('nations', id, doc, content))
      }).catch(() => { if (live) setIssues([]) })
    }, ISSUE_DELAY_MS)
    return () => { live = false; clearTimeout(timer) }
  }, [almanacKey, id, doc])

  useEffect(() => {
    if (at === undefined || !hasDoc) return undefined
    setSection(sectionForPointer(at))
    const timer = setTimeout(() => focusPointer(at), 0)
    return () => clearTimeout(timer)
    // the pointer is focused once, when the record or the route opens, not on every later edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, hasDoc])

  const openIssue = (refusal: Refusal) => {
    setSection(sectionForPointer(refusal.pointer))
    setTimeout(() => focusPointer(refusal.pointer), 0)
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
      await useAlmanacs.getState().removeDoc(almanacKey, 'nations', id)
      setDeleteOpen(false)
      reset({ name: 'almanac', key: almanacKey, tab: 'nations' })
    } catch {
      setDeleteError(t('nations.delete-failed'))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (missing) {
    return (
      <div className="flex flex-col gap-3">
        {!wide && (
          <button type="button" className="btn btn-back self-start" data-testid="btn-back-nations" onClick={onBack}>
            <Icon name="back" />{t('nations.back')}
          </button>
        )}
        <p role="alert" className="panel panel-need m-0 text-danger" data-testid="nation-missing">{t('nations.missing')}</p>
      </div>
    )
  }
  if (!doc) {
    return (
      <div className="flex items-center gap-3" role="status" data-testid="nation-loading">
        <Spinner label={t('almanac.loading')} />
        <p className="m-0">{t('almanac.loading')}</p>
      </div>
    )
  }

  const deleteText = deleteRefs && deleteRefs.length > 0
    ? `${t('nations.delete-text', { name: displayName })} ${t(`nations.delete-refs.${deleteRefs.length === 1 ? 'one' : 'other'}` as Key, { n: formatCount(deleteRefs.length), count: deleteRefs.length })}`
    : t('nations.delete-text', { name: displayName })

  return (
    <div className="flex flex-col gap-4" data-testid="nation-record" data-id={id}>
      <section className="person-head panel" data-testid="nation-head" data-nation-head="" tabIndex={-1} aria-labelledby="nation-head-name">
        <div className="person-head-top">
          {!wide && (
            <button type="button" className="btn btn-back person-head-back" data-testid="btn-back-nations" onClick={onBack}>
              <Icon name="back" />{t('nations.back')}
            </button>
          )}
          <h2 id="nation-head-name" className="person-head-name" data-testid="nation-name">{displayName}</h2>
          {wide ? (
            <div className="person-head-keys">
              <button type="button" className="btn text-danger" data-testid="btn-nation-delete" onClick={openDelete}>
                {t('person.delete')}
              </button>
            </div>
          ) : (
            <button
              type="button" className="btn person-head-actions" data-testid="btn-nation-actions"
              onClick={() => setActionsOpen(true)}
            >{t('person.actions')}</button>
          )}
        </div>
        <div className="person-head-meta">
          <p className="t-data m-0 text-muted" data-testid="nation-id">{id}</p>
          <p
            role="status" aria-live="polite" data-testid="nation-state" data-state={state}
            className={`t-label m-0 ${state === 'error' ? 'text-danger' : 'text-muted'}`}
          >{state === 'saved' ? t('person.saved') : state === 'saving' ? t('person.saving') : t('person.save-error')}</p>
        </div>
      </section>

      {issues.length > 0 && (
        <section aria-labelledby="nation-issues-title" data-testid="nation-issues">
          <h3 id="nation-issues-title" className="t-label m-0 mb-1 text-muted">{t('person.issues')}</h3>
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

      <div role="tablist" className="person-tabs" aria-label={t('nations.sections')} data-testid="nation-sections">
        {NATION_SECTIONS.map((idOfSection) => {
          const here = idOfSection === section
          return (
            <button
              key={idOfSection} type="button" role="tab" className={`btn btn-back ${here ? 'btn-primary' : ''}`}
              aria-selected={here} aria-current={here ? 'page' : undefined} data-testid={`section-${idOfSection}`}
              onClick={() => setSection(idOfSection)}
            >{t(`nations.section.${idOfSection}` as Key)}</button>
          )
        })}
      </div>

      {section === 'trophies' && (
        <TrophiesSection key={id} almanacKey={almanacKey} team={id} doc={doc} change={change} />
      )}
      {section === 'sources' && <SourcesSection key={id} doc={doc} change={change} other={unknownFieldsOfNation(doc)} />}

      {actionsOpen && (
        <Sheet id="nation-actions" title={t('person.actions')} onClose={() => setActionsOpen(false)}>
          <div className="record-actions">
            <button
              type="button" className="btn record-action record-action-danger text-danger" data-testid="btn-nation-delete"
              onClick={() => { setActionsOpen(false); openDelete() }}
            >{t('person.delete')}</button>
          </div>
        </Sheet>
      )}

      {deleteOpen && (
        <ConfirmDialog
          id="delete-nation" title={t('nations.delete-title')} text={deleteText}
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

function NationRow({ head, current, onOpen }: { head: NationHead; current: boolean; onOpen: () => void }) {
  const label = t(`nations.trophies.${head.trophies === 1 ? 'one' : 'other'}` as Key, { n: formatCount(head.trophies), count: head.trophies })
  return (
    <li className="box-border" style={{ height: 64 }}>
      <button
        type="button" className="row-btn people-row h-full" data-testid={`nation-row-${head.id}`}
        aria-current={current ? 'true' : undefined} data-id={head.id} onClick={onOpen}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold" data-testid="nation-row-name">{countryName(head.id)}</span>
          <span className="t-label people-row-sub text-muted" data-testid="nation-row-sub">{head.id}</span>
        </span>
        <span className="t-label row-count text-muted" data-testid={`nation-row-trophies-${head.id}`}>{label}</span>
      </button>
    </li>
  )
}

export function Nations() {
  const screen = useNav(currentScreen)
  const push = useNav((n) => n.push)
  const back = useNav((n) => n.back)
  const reset = useNav((n) => n.reset)
  const key = screen.name === 'almanac' || screen.name === 'record' ? screen.key : ''
  const recordId = screen.name === 'record' && screen.tab === 'nations' ? screen.id : null
  const at = screen.name === 'record' ? screen.at : undefined
  const wide = useWide()
  const heads = useAlmanacs((s) => (s.openKey === key ? s.openHeads : null))
  const nations = heads?.nations ?? []
  const [newOpen, setNewOpen] = useState(false)

  const backToList = () => {
    const stack = useNav.getState().stack
    const prev = stack[stack.length - 2]
    if (prev && prev.name === 'almanac' && prev.key === key && prev.tab === 'nations') back()
    else reset({ name: 'almanac', key, tab: 'nations' })
  }

  const listPane = (
    <div className="people-list-pane" data-testid="nations-list-pane">
      <div className="people-list-head">
        <div className="flex flex-wrap items-end gap-2">
          <button type="button" className="btn btn-primary" data-testid="btn-new-nation" onClick={() => setNewOpen(true)}>
            {t('nations.new')}
          </button>
        </div>
      </div>
      {nations.length === 0 && (
        <EmptyState text={t('nations.empty')} testId="nations-empty" />
      )}
      {nations.length > 0 && (
        <ul className="rows m-0 list-none p-0" aria-label={t('nations.list')} data-testid="nations-list" data-count={nations.length}>
          {[...nations].sort((a, b) => countryName(a.id).localeCompare(countryName(b.id))).map((head) => (
            <NationRow
              key={head.id} head={head} current={recordId === head.id}
              onOpen={() => push({ name: 'record', key, tab: 'nations', id: head.id })}
            />
          ))}
        </ul>
      )}
    </div>
  )

  return (
    <AlmanacFrame tab="nations">
      <div className="people-board" data-testid="nations-board" data-record={recordId ?? undefined}>
        {(!recordId || wide) && listPane}
        {recordId && (
          <div className="people-record-pane" data-testid="nations-record-pane">
            <NationRecord almanacKey={key} id={recordId} at={at} wide={wide} onBack={backToList} />
          </div>
        )}
        {wide && !recordId && nations.length > 0 && <p className="people-choose m-0 text-muted" data-testid="nations-choose">{t('nations.choose')}</p>}
      </div>
      {newOpen && (
        <NewNationDialog almanacKey={key} takenIds={nations.map((nation) => nation.id)} onClose={() => setNewOpen(false)} />
      )}
    </AlmanacFrame>
  )
}
