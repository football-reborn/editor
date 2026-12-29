// Start: the editor's first screen, with the wordmark, the DNA banks kept in this browser, New DNA bank and Open a DNA bank, and
// the footer. Each row opens, renames, duplicates or deletes its DNA bank; New DNA bank opens a sheet with the name and, folded
// under More details, the rest of the manifest's first fields.
import { useEffect, useRef, useState } from 'react'

import wordmark from '../assets/marks/game-wordmark.svg'
import { ONLINE, useConsent } from '../app/consent.ts'
import { GAME_BUILD, GAME_VERSION, LICENCES_URL } from '../app/publisher.ts'
import { useNav } from '../app/screens.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { NumberField } from '../components/NumberField.tsx'
import { OutLink } from '../components/OutLink.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { TextArea } from '../components/TextArea.tsx'
import { TextField } from '../components/TextField.tsx'
import type { AlmanacInfo } from '../core/types.ts'
import { formatCount, formatDate, t } from '../i18n/t.ts'
import { exportState, isAlmanacYear, useAlmanacs } from '../stores/almanacs.ts'
import type { Progress } from '../worker/client.ts'

const WEBSITE_URL = 'https://www.footballreborn.com'
const FORMAT_URL = 'https://github.com/football-reborn/open-football-almanac'

/** the version and build, the build's commit and date as Vite wrote them in. */
export const versionText = (): string =>
  GAME_BUILD.commit
    ? t('start.version', { version: GAME_VERSION, commit: GAME_BUILD.commit, date: GAME_BUILD.date })
    : t('start.version-only', { version: GAME_VERSION })

const peopleText = (n: number): string =>
  n === 1 ? t('start.people.one', { n: formatCount(n) }) : t('start.people.other', { n: formatCount(n) })

const clubsText = (n: number): string =>
  n === 1 ? t('start.clubs.one', { n: formatCount(n) }) : t('start.clubs.other', { n: formatCount(n) })

/** the links that leave the editor, the line about the browser and the version, the last thing on the page. */
function StartFooter() {
  const openSettings = useConsent((s) => s.openSettings)
  return (
    <footer className="start-footer" data-testid="start-footer">
      <nav aria-label={t('start.footer-links')} className="flex min-w-0 flex-1 flex-wrap">
        <OutLink href={WEBSITE_URL} id="link-website">{t('start.website')}</OutLink>
        <OutLink href={FORMAT_URL} id="link-format">{t('start.format')}</OutLink>
        <OutLink href={LICENCES_URL} id="link-licences">{t('start.licences')}</OutLink>
        {ONLINE && (
          <button type="button" className="link-key" data-testid="btn-privacy-settings" onClick={openSettings}>
            {t('start.privacy')}
          </button>
        )}
      </nav>
      <p className="t-note m-0 text-muted" data-testid="start-stay">{t('start.stay')}</p>
      <p className="t-note m-0 text-muted" data-testid="start-version">{versionText()}</p>
    </footer>
  )
}

function AlmanacRow({ a, duplicating, duplicateProgress, onDelete, onDuplicate, onRename, onOpen }: {
  a: AlmanacInfo
  duplicating: boolean
  duplicateProgress: Progress | null
  onDelete: (a: AlmanacInfo) => void
  onDuplicate: (a: AlmanacInfo) => void
  onRename: (a: AlmanacInfo) => void
  onOpen: (a: AlmanacInfo) => void
}) {
  const state = exportState(a)
  const copyText = duplicateProgress && duplicateProgress.total !== null
    ? t('start.copying', { done: formatCount(duplicateProgress.done), total: formatCount(duplicateProgress.total) })
    : t('start.copying-wait')
  return (
    <li className="career-row" data-testid={`almanac-row-${a.key}`}>
      <div className="career-text flex min-w-0 flex-col gap-0.5 py-1" data-testid={`almanac-text-${a.key}`}>
        <span className="font-semibold wrap-anywhere" data-testid="almanac-name">{a.name}</span>
        <span className="text-muted" data-testid="almanac-counts">{peopleText(a.people)} · {clubsText(a.clubs)}</span>
        <span className="text-muted" data-testid="almanac-changed">{t('start.changed-at', { date: formatDate(a.changedAt) })}</span>
        {state !== 'clean' && (
          <span className="text-warning" data-testid="almanac-export-state">{t('export.warning')}</span>
        )}
        {duplicating && (
          <span className="text-muted" role="status" data-testid="duplicate-progress">{copyText}</span>
        )}
      </div>
      <button
        type="button" className="btn btn-primary" data-testid={`btn-open-${a.key}`} aria-label={t('start.open-label', { name: a.name })}
        onClick={() => onOpen(a)}
      >{t('start.open-row')}</button>
      <div className="career-keys">
        <button
          type="button" className="btn" data-testid={`btn-delete-${a.key}`} aria-label={t('start.delete-label', { name: a.name })}
          disabled={duplicating} onClick={() => onDelete(a)}
        >{t('start.delete')}</button>
        <button
          type="button" className="btn" data-testid={`btn-duplicate-${a.key}`} aria-label={t('start.duplicate-label', { name: a.name })}
          disabled={duplicating} onClick={() => onDuplicate(a)}
        >{t('start.duplicate')}</button>
        <button
          type="button" className="btn" data-testid={`btn-rename-${a.key}`} aria-label={t('start.rename-label', { name: a.name })}
          disabled={duplicating} onClick={() => onRename(a)}
        >{t('start.rename')}</button>
      </div>
    </li>
  )
}

export function Start() {
  const push = useNav((n) => n.push)
  const reset = useNav((n) => n.reset)
  const list = useAlmanacs((s) => s.list)
  const listError = useAlmanacs((s) => s.listError)
  const supported = useAlmanacs((s) => s.supported)
  const [confirmKey, setConfirmKey] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<AlmanacInfo | null>(null)
  const [duplicating, setDuplicating] = useState<Record<string, Progress | null>>({})
  const [renameName, setRenameName] = useState('')
  const [renameBusy, setRenameBusy] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [year, setYear] = useState<number | undefined>(() => new Date().getFullYear())
  const [licence, setLicence] = useState('CC0-1.0')
  const [licenceOther, setLicenceOther] = useState('')
  const [authors, setAuthors] = useState('')
  const [language, setLanguage] = useState('en')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const yearInvalid = !isAlmanacYear(year)

  useEffect(() => { void useAlmanacs.getState().load() }, [])

  useEffect(() => {
    if (newOpen && yearInvalid && detailsRef.current) detailsRef.current.open = true
  }, [newOpen, yearInvalid])

  const doomed = list?.find((a) => a.key === confirmKey) ?? null

  const openNew = () => {
    setName('')
    setDescription('')
    setYear(new Date().getFullYear())
    setLicence('CC0-1.0')
    setLicenceOther('')
    setAuthors('')
    setLanguage('en')
    setCreateError(null)
    setNewOpen(true)
  }

  const create = async () => {
    if (name.trim() === '' || !isAlmanacYear(year)) return
    setCreating(true)
    setCreateError(null)
    try {
      const info = await useAlmanacs.getState().createNew({
        name, description, year, licence: licence === 'other' ? licenceOther : licence, authors, language,
      })
      setNewOpen(false)
      reset({ name: 'almanac', key: info.key, tab: 'people' })
    } catch {
      setCreateError(t('start.failed'))
    } finally {
      setCreating(false)
    }
  }

  const remove = async () => {
    if (!confirmKey) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await useAlmanacs.getState().remove(confirmKey)
      setConfirmKey(null)
    } catch {
      setDeleteError(t('start.failed'))
    } finally {
      setDeleting(false)
    }
  }

  const duplicate = async (a: AlmanacInfo) => {
    setActionError(null)
    setDuplicating((current) => ({ ...current, [a.key]: null }))
    try {
      await useAlmanacs.getState().duplicate(a.key, t('start.copy-name', { name: a.name }), (progress) => {
        setDuplicating((current) => (Object.hasOwn(current, a.key) ? { ...current, [a.key]: progress } : current))
      })
    } catch {
      setActionError(t('start.failed'))
    } finally {
      setDuplicating((current) => {
        if (!Object.hasOwn(current, a.key)) return current
        const next = { ...current }
        delete next[a.key]
        return next
      })
    }
  }

  const askRename = (a: AlmanacInfo) => {
    setRenaming(a)
    setRenameName(a.name)
    setRenameError(null)
  }

  const rename = async () => {
    if (!renaming || renameName.trim() === '') return
    setRenameBusy(true)
    setRenameError(null)
    try {
      await useAlmanacs.getState().rename(renaming.key, renameName.trim())
      setRenaming(null)
    } catch {
      setRenameError(t('start.failed'))
    } finally {
      setRenameBusy(false)
    }
  }

  const open = (a: AlmanacInfo) => reset({ name: 'almanac', key: a.key, tab: 'people' })

  return (
    <ScreenFrame name="start" fill below={<StartFooter />}>
      <div className="flex flex-1 flex-col justify-center gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0"><img src={wordmark} alt={t('app.title')} className="block h-auto w-full max-w-[360px]" /></h1>
          <p className="m-0 text-muted" data-testid="start-editor">{t('start.editor')}</p>
          <p className="m-0" data-testid="start-about">{t('start.about')}</p>
        </div>
        {!supported && (
          <p role="alert" className="panel panel-need m-0 text-danger" data-testid="start-no-storage">{t('start.no-storage')}</p>
        )}
        {supported && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" data-testid="btn-new-almanac" onClick={openNew}>
                {t('start.new')}
              </button>
              <button type="button" className="btn" data-testid="btn-open-almanac" onClick={() => push({ name: 'open' })}>
                {t('start.open')}
              </button>
            </div>
            {listError && (
              <p role="alert" className="panel panel-need m-0 text-danger" data-testid="start-list-error">{t('start.load-failed')}</p>
            )}
            {actionError && <p role="alert" className="m-0 text-danger" data-testid="start-action-error">{actionError}</p>}
            {list === null && (
              <div className="flex items-center gap-3" role="status" data-testid="start-loading">
                <Spinner label={t('start.loading')} />
                <p className="m-0">{t('start.loading')}</p>
              </div>
            )}
            {list !== null && list.length > 0 && (
              <section aria-labelledby="almanacs-title">
                <h2 id="almanacs-title" className="t-label m-0 mb-1">{t('start.almanacs')}</h2>
                <ul className="rows m-0 -mx-4 list-none p-0" data-testid="almanacs-list">
                  {list.map((a) => (
                    <AlmanacRow
                      key={a.key} a={a}
                      duplicating={Object.hasOwn(duplicating, a.key)}
                      duplicateProgress={duplicating[a.key] ?? null}
                      onDelete={(item) => { setDeleteError(null); setConfirmKey(item.key) }}
                      onDuplicate={(item) => { void duplicate(item) }}
                      onRename={askRename}
                      onOpen={open}
                    />
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
      {doomed && (
        <ConfirmDialog
          id="delete-almanac" title={t('start.delete-title')}
          text={exportState(doomed) !== 'clean'
            ? `${t('start.delete-text', { name: doomed.name })} ${t('start.delete-unexported')}`
            : t('start.delete-text', { name: doomed.name })}
          confirm={deleting ? t('start.deleting') : t('start.delete')} busy={deleting} error={deleteError}
          onConfirm={() => { void remove() }} onCancel={() => setConfirmKey(null)}
        />
      )}
      {renaming && (
        <Sheet
          id="rename-almanac" title={t('start.rename-title')} onClose={() => setRenaming(null)}
          foot={(
            <>
              <button type="button" className="btn btn-back" data-testid="btn-rename-cancel" onClick={() => setRenaming(null)}>
                {t('app.cancel')}
              </button>
              <button
                type="button" className="btn btn-primary" data-testid="btn-rename-confirm" disabled={renameBusy || renameName.trim() === ''}
                onClick={() => { void rename() }}
              >{t('start.rename')}</button>
            </>
          )}
        >
          <TextField label={t('start.name')} value={renameName} onChange={setRenameName} id="rename-almanac-name" maxLength={120} />
          {renameError && <p role="alert" className="m-0 mt-2 text-danger" data-testid="rename-error">{renameError}</p>}
        </Sheet>
      )}
      {newOpen && (
        <Sheet
          id="new-almanac" title={t('start.new')} onClose={() => setNewOpen(false)}
          foot={(
            <>
              <button type="button" className="btn btn-back" data-testid="btn-new-cancel" onClick={() => setNewOpen(false)}>
                {t('app.cancel')}
              </button>
              <button
                type="button" className="btn btn-primary" data-testid="btn-new-create" disabled={creating || name.trim() === '' || !isAlmanacYear(year)}
                onClick={() => { void create() }}
              >{t('start.create')}</button>
            </>
          )}
        >
          <div className="flex flex-col gap-3">
            <TextField label={t('start.name')} value={name} onChange={setName} id="new-almanac-name" maxLength={120} />
            <details
              ref={detailsRef} className="more-details"
              onToggle={(e) => { if (!isAlmanacYear(year)) e.currentTarget.open = true }}
            >
              <summary className="more-details-summary t-label text-muted">{t('start.more-details')}</summary>
              <div className="mt-3 flex flex-col gap-3">
                <TextArea label={t('start.description')} value={description} onChange={setDescription} id="new-almanac-description" rows={3} maxLength={2000} />
                <NumberField
                  label={t('start.year')} value={year} onChange={setYear} id="new-almanac-year"
                  error={yearInvalid ? t('manifest.year-error') : undefined}
                />
                <SelectField
                  label={t('start.licence')} value={licence} onChange={setLicence} id="new-almanac-licence"
                  options={[
                    { value: 'CC0-1.0', label: t('start.licence.cc0') },
                    { value: 'CC-BY-4.0', label: t('start.licence.by') },
                    { value: 'CC-BY-SA-4.0', label: t('start.licence.by-sa') },
                    { value: 'other', label: t('start.licence.other') },
                  ]}
                />
                {licence === 'other' && (
                  <TextField label={t('start.licence-other')} value={licenceOther} onChange={setLicenceOther} id="new-almanac-licence-other" maxLength={120} />
                )}
                <TextArea label={t('start.authors')} value={authors} onChange={setAuthors} id="new-almanac-authors" rows={3} hint={t('start.authors-hint')} />
                <TextField
                  label={t('start.language')} value={language} onChange={setLanguage} id="new-almanac-language"
                  hint={t('start.language-hint')} maxLength={35} placeholder="en"
                />
              </div>
            </details>
            {createError && <p role="alert" className="m-0 text-danger" data-testid="new-almanac-error">{createError}</p>}
          </div>
        </Sheet>
      )}
    </ScreenFrame>
  )
}
