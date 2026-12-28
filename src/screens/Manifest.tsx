// Manifest: the Almanac tab of an open almanac: its name, description, year, licence, authors, language, read-only format
// version, built extensions, areas with the main-club rule and read-only other data.
import { useEffect, useRef, useState } from 'react'

import { currentScreen, useNav } from '../app/screens.ts'
import { isAreaId } from '../app/club-edit.ts'
import {
  buildExtensionRows, buildExtensionsDoc, mainClubsWithoutArea, manifestAreas, manifestAuthors, proposeAreaId,
  removeAreaFromClubDoc, renameAreaInClubDoc, setManifestAuthors, unknownFieldsOfManifest, versionForFields,
  type AreaRow, type BuildExtensionRow,
} from '../app/manifest-edit.ts'
import type { Doc } from '../core/types.ts'
import { docs, int, setAt, text } from '../core/values.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { NumberField } from '../components/NumberField.tsx'
import { RowsEditor } from '../components/RowsEditor.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { TextArea } from '../components/TextArea.tsx'
import { TextField } from '../components/TextField.tsx'
import type { Key } from '../i18n/en.ts'
import { formatCount, t } from '../i18n/t.ts'
import { flushDrafts, onFlush, type DraftState } from '../stores/draft.ts'
import { getStore, useAlmanacs } from '../stores/almanacs.ts'
import { AlmanacFrame } from './AlmanacFrame.tsx'
import { Panel } from './almanac-parts.tsx'

const SAVE_DELAY_MS = 400

function useManifest(key: string, sync: number) {
  const [doc, setDoc] = useState<Doc | null>(null)
  const [state, setState] = useState<DraftState>('saved')
  const [missing, setMissing] = useState(false)
  const latest = useRef<Doc | null>(null)
  const saved = useRef<Doc | null>(null)
  const timer = useRef<number | null>(null)
  const writing = useRef<Promise<void> | null>(null)
  const keyRef = useRef(key)
  keyRef.current = key
  const syncRef = useRef(sync)
  syncRef.current = sync
  const seenSync = useRef(sync)

  const cancel = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
  }
  const write = async (): Promise<void> => {
    if (writing.current) {
      await writing.current
      if (latest.current !== saved.current) return write()
      return
    }
    const next = latest.current
    if (!next || next === saved.current) return
    const run = (async () => {
      try {
        await useAlmanacs.getState().putManifest(keyRef.current, next)
        saved.current = next
        if (latest.current === next) setState('saved')
      } catch {
        setState('error')
      } finally {
        writing.current = null
      }
    })()
    writing.current = run
    await run
  }
  const change = (next: Doc) => {
    latest.current = next
    setDoc(next)
    setState('saving')
    cancel()
    timer.current = window.setTimeout(() => { timer.current = null; void write() }, SAVE_DELAY_MS)
  }
  const update = (fn: (current: Doc) => Doc) => {
    const current = latest.current
    if (!current) return
    const next = fn(current)
    if (next !== current) change(next)
  }
  const flush = async (): Promise<boolean> => {
    cancel()
    if (latest.current !== saved.current) await write()
    return latest.current === saved.current
  }
  const saveNow = async (next: Doc): Promise<void> => {
    cancel()
    latest.current = next
    setDoc(next)
    setState('saving')
    await write()
  }
  const read = (): Doc | null => latest.current

  useEffect(() => {
    let live = true
    const effectKey = key
    seenSync.current = syncRef.current
    cancel()
    latest.current = null
    saved.current = null
    setDoc(null)
    setMissing(false)
    setState('saved')
    const offFlush = onFlush(flush)
    void getStore().then((store) => store.manifest(effectKey)).then((manifest) => {
      if (!live) return
      if (manifest === null) {
        setMissing(true)
        return
      }
      latest.current = manifest
      saved.current = manifest
      setDoc(manifest)
    }).catch(() => { if (live) setMissing(true) })
    return () => {
      live = false
      offFlush()
      cancel()
      const next = latest.current
      if (next && next !== saved.current) {
        saved.current = next
        // the write outlives the page: a check or an export asked meanwhile waits for it
        const run = useAlmanacs.getState().putManifest(effectKey, next).then(() => true, () => false)
        const off = onFlush(() => run)
        void run.then((done) => { if (done) off() })
      }
    }
  }, [key])

  // a check or an export may raise the stored manifest's formatVersion: reread it so no draft writes the old one back
  useEffect(() => {
    if (sync === seenSync.current) return undefined
    seenSync.current = sync
    const current = latest.current
    if (!current) return undefined
    let live = true
    void getStore().then((store) => store.manifest(key)).then((manifest) => {
      if (!live || manifest === null || !latest.current) return
      if (latest.current === saved.current) {
        latest.current = manifest
        saved.current = manifest
        setDoc(manifest)
        setState('saved')
      } else {
        const storedVersion = manifest.formatVersion
        const merged = latest.current.formatVersion === storedVersion
          ? latest.current
          : { ...latest.current, formatVersion: storedVersion }
        saved.current = manifest
        latest.current = merged
        setDoc(merged)
      }
    }).catch(() => {})
    return () => { live = false }
  }, [key, sync])

  return { doc, state, missing, update, flush, saveNow, read }
}

function AreaRowEditor({ area, index, otherIds, resetSignal, onCommit, onRemove }: {
  area: AreaRow
  index: number
  otherIds: readonly string[]
  resetSignal: number
  onCommit: (index: number, area: AreaRow, next: AreaRow) => void
  onRemove: (area: AreaRow, index: number) => void
}) {
  const [name, setName] = useState(area.name)
  const [id, setId] = useState(area.id)
  const [idTouched, setIdTouched] = useState(area.id !== '')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setName(area.name)
    setId(area.id)
    setIdTouched(area.id !== '')
    setError(null)
  }, [area.id, area.name, resetSignal])
  const proposed = proposeAreaId(name, (candidate) => otherIds.includes(candidate))
  const shownId = idTouched ? id : proposed
  const commit = () => {
    const nextName = name.trim()
    const nextId = shownId.trim()
    if (nextName === '') {
      setError(t('manifest.area.name-required'))
      return
    }
    if (!isAreaId(nextId)) {
      setError(t('manifest.area.id-rule'))
      return
    }
    if (otherIds.includes(nextId)) {
      setError(t('manifest.area.id-taken'))
      return
    }
    setError(null)
    if (nextName === area.name && nextId === area.id) return
    setIdTouched(true)
    onCommit(index, area, { id: nextId, name: nextName })
  }
  return (
    <li className="panel rows-editor-item" data-testid={`area-row-${index}`}>
      <div
        className="flex flex-col gap-2"
        onBlur={(e) => {
          const next = e.relatedTarget
          if (next instanceof Node && e.currentTarget.contains(next)) return
          commit()
        }}
      >
        <div className="rows-editor-row fields-grid" role="group" aria-label={t('rows.row', { n: index + 1 })}>
          <TextField label={t('manifest.area.name')} value={name} onChange={setName} pointer={`/areas/${index}/name`} />
          <TextField
            label={t('manifest.area.id')} value={shownId} pointer={`/areas/${index}/id`}
            hint={t('manifest.area.id-hint')}
            onChange={(value) => { setId(value); setIdTouched(true) }}
          />
        </div>
        <div className="rows-editor-keys">
          <button
            type="button" className="btn btn-back" data-testid={`btn-remove-area-${index}`}
            onClick={() => onRemove(area, index)}
          >{t('manifest.area.remove')}</button>
        </div>
      </div>
      {error && <p role="alert" className="t-note m-0 text-danger">{error}</p>}
    </li>
  )
}

function BuildExtensionRowEditor({ row, index, onChange, onRemove }: {
  row: BuildExtensionRow
  index: number
  onChange: (next: BuildExtensionRow) => void
  onRemove: () => void
}) {
  const [member, setMember] = useState('')
  const add = () => {
    const m = member.trim()
    if (m === '' || row.members.includes(m)) return
    onChange({ ...row, members: [...row.members, m] })
    setMember('')
  }
  return (
    <li className="panel rows-editor-item" data-testid={`build-extension-row-${index}`}>
      <div className="rows-editor-row fields-grid" role="group" aria-label={t('rows.row', { n: index + 1 })}>
        <TextField label={t('manifest.extension-key')} value={row.key} onChange={(value) => onChange({ ...row, key: value })} />
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextField label={t('manifest.extension-member')} value={member} onChange={setMember} />
          </div>
          <button
            type="button" className="btn btn-back" data-testid={`btn-add-member-${index}`}
            disabled={member.trim() === ''} onClick={add}
          >{t('manifest.add-member')}</button>
        </div>
      </div>
      {row.members.length > 0 && (
        <ul className="chips m-0 list-none p-0" aria-label={t('manifest.extension-member')}>
          {row.members.map((m, i) => (
            <li key={m} className="person-chip tag tag-quiet flex items-center gap-2">
              <span>{m}</span>
              <button
                type="button" className="btn-text person-chip-remove"
                aria-label={t('manifest.remove-member', { member: m })}
                onClick={() => onChange({ ...row, members: row.members.filter((_, j) => j !== i) })}
              >{t('rows.remove')}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="rows-editor-keys">
        <button type="button" className="btn btn-back" onClick={onRemove}>{t('rows.remove')}</button>
      </div>
    </li>
  )
}

export function Manifest() {
  const screen = useNav(currentScreen)
  const key = screen.name === 'almanac' || screen.name === 'record' ? screen.key : ''
  const sync = useAlmanacs((s) => (s.openKey === key ? s.openSync : 0))
  const { doc, state, missing, update, flush, saveNow, read } = useManifest(key, sync)
  const heads = useAlmanacs((s) => (s.openKey === key ? s.openHeads : null))
  const clubs = heads?.clubs ?? []
  const people = heads?.people ?? []
  const [authorRows, setAuthorRows] = useState<Doc[]>([])
  const [buildRows, setBuildRows] = useState<BuildExtensionRow[]>([])
  const loadedKey = useRef<string | null>(null)
  const [pendingAreaRemove, setPendingAreaRemove] = useState<{ area: AreaRow; index: number } | null>(null)
  const [areaRemoveBusy, setAreaRemoveBusy] = useState(false)
  const [areaRemoveError, setAreaRemoveError] = useState<string | null>(null)
  const [areaError, setAreaError] = useState<string | null>(null)
  const [areaResetSignal, setAreaResetSignal] = useState(0)

  useEffect(() => {
    if (!doc || loadedKey.current === key) return
    loadedKey.current = key
    setAuthorRows(manifestAuthors(doc).map((name) => ({ name })))
    setBuildRows(buildExtensionRows(doc))
  }, [doc, key])

  if (missing) {
    return (
      <AlmanacFrame tab="almanac">
        <p role="alert" className="panel panel-need m-0 text-danger" data-testid="manifest-missing">{t('almanac.gone')}</p>
      </AlmanacFrame>
    )
  }
  if (!doc) {
    return (
      <AlmanacFrame tab="almanac">
        <div className="flex items-center gap-3" role="status" data-testid="manifest-loading">
          <Spinner label={t('almanac.loading')} />
          <p className="m-0">{t('almanac.loading')}</p>
        </div>
      </AlmanacFrame>
    )
  }

  const areas = manifestAreas(doc)
  const areaIds = areas.map((area) => area.id).filter((id) => id !== '')
  const other = unknownFieldsOfManifest(doc)
  const hasOther = Object.keys(other).length > 0
  const mainMissing = mainClubsWithoutArea(clubs, people)
  const year = int(doc.year)
  const yearError = year === null || year < 1850 || year > 2200 ? t('manifest.year-error') : undefined

  const setAuthors = (next: Doc[]) => {
    setAuthorRows(next)
    update((current) => setManifestAuthors(current, next.map((row) => text(row.name) ?? '')))
  }
  const setBuild = (next: BuildExtensionRow[]) => {
    setBuildRows(next)
    update((current) => setAt(current, ['buildExtensions'], buildExtensionsDoc(next)))
  }
  const addArea = () => {
    if (areas.length >= 4) return
    update((current) => versionForFields(setAt(current, ['areas'], [...docs(current.areas), { id: '', name: '' }])))
  }
  const commitArea = (index: number, area: AreaRow, next: AreaRow) => {
    setAreaError(null)
    if (area.id !== '' && area.id !== next.id) {
      void (async () => {
        try {
          await flush()
          await flushDrafts()
          const store = await getStore()
          const affected = clubs.filter((club) => club.area === area.id)
          const updates: { folder: 'clubs'; id: string; doc: Doc }[] = []
          for (const club of affected) {
            const clubDoc = await store.doc(key, 'clubs', club.id)
            if (!clubDoc) continue
            const nextDoc = renameAreaInClubDoc(clubDoc, area.id, next.id)
            if (nextDoc !== clubDoc) updates.push({ folder: 'clubs', id: club.id, doc: nextDoc })
          }
          if (updates.length > 0) await useAlmanacs.getState().putMany(key, updates)
          const current = read()
          if (!current) return
          const rows = docs(current.areas).slice()
          rows[index] = { ...rows[index], id: next.id, name: next.name }
          await saveNow(versionForFields(setAt(current, ['areas'], rows)))
        } catch {
          setAreaError(t('manifest.area-change-failed'))
          setAreaResetSignal((n) => n + 1)
        }
      })()
      return
    }
    update((current) => {
      const rows = docs(current.areas).slice()
      rows[index] = { ...rows[index], id: next.id, name: next.name }
      return versionForFields(setAt(current, ['areas'], rows))
    })
  }
  const requestRemoveArea = (area: AreaRow, index: number) => {
    setAreaError(null)
    if (area.id === '') {
      update((current) => {
        const rows = docs(current.areas).filter((_, i) => i !== index)
        return rows.length === 0 ? setAt(current, ['areas'], undefined) : setAt(current, ['areas'], rows)
      })
      return
    }
    setAreaRemoveError(null)
    setPendingAreaRemove({ area, index })
  }
  const confirmRemoveArea = async () => {
    if (!pendingAreaRemove) return
    setAreaRemoveBusy(true)
    setAreaRemoveError(null)
    try {
      await flush()
      await flushDrafts()
      const store = await getStore()
      const affected = clubs.filter((club) => club.area === pendingAreaRemove.area.id)
      const updates: { folder: 'clubs'; id: string; doc: Doc }[] = []
      for (const club of affected) {
        const clubDoc = await store.doc(key, 'clubs', club.id)
        if (!clubDoc) continue
        const nextDoc = removeAreaFromClubDoc(clubDoc, pendingAreaRemove.area.id)
        if (nextDoc !== clubDoc) updates.push({ folder: 'clubs', id: club.id, doc: nextDoc })
      }
      if (updates.length > 0) await useAlmanacs.getState().putMany(key, updates)
      const current = read()
      if (!current) return
      const rows = docs(current.areas).filter((_, i) => i !== pendingAreaRemove.index)
      const nextManifest = rows.length === 0 ? setAt(current, ['areas'], undefined) : setAt(current, ['areas'], rows)
      await saveNow(nextManifest)
      setPendingAreaRemove(null)
    } catch {
      setAreaRemoveError(t('manifest.area-change-failed'))
    } finally {
      setAreaRemoveBusy(false)
    }
  }
  const setClubArea = (clubId: string, areaId: string) => {
    setAreaError(null)
    void (async () => {
      try {
        await flushDrafts()
        const store = await getStore()
        const clubDoc = await store.doc(key, 'clubs', clubId)
        if (!clubDoc) return
        const nextDoc = setAt(clubDoc, ['area'], areaId === '' ? undefined : areaId)
        await useAlmanacs.getState().putDoc(key, 'clubs', clubId, nextDoc)
      } catch {
        setAreaError(t('manifest.area-change-failed'))
      }
    })()
  }

  const removeCount = pendingAreaRemove ? clubs.filter((club) => club.area === pendingAreaRemove.area.id).length : 0
  const removeName = pendingAreaRemove ? pendingAreaRemove.area.name || pendingAreaRemove.area.id : ''
  const removeText = removeCount === 0
    ? t('manifest.area.remove-text.none', { name: removeName })
    : t(`manifest.area.remove-text.${removeCount === 1 ? 'one' : 'other'}` as Key, {
      name: removeName, n: formatCount(removeCount), count: removeCount,
    })

  return (
    <AlmanacFrame tab="almanac">
      <div className="flex flex-col gap-4" data-testid="manifest-screen">
        <p
          role="status" aria-live="polite" data-testid="manifest-state" data-state={state}
          className={`t-label m-0 ${state === 'error' ? 'text-danger' : 'text-muted'}`}
        >{state === 'saved' ? t('person.saved') : state === 'saving' ? t('person.saving') : t('person.save-error')}</p>
        <Panel title={t('manifest.panel.main')} id="manifest-main">
          <TextField
            label={t('manifest.name')} value={text(doc.name) ?? ''} pointer="/name"
            onChange={(value) => update((current) => setAt(current, ['name'], value))}
          />
          <TextArea
            label={t('manifest.description')} value={text(doc.description) ?? ''} rows={3} maxLength={2000} pointer="/description"
            onChange={(value) => update((current) => setAt(current, ['description'], value === '' ? undefined : value))}
          />
          <NumberField
            label={t('manifest.year')} value={int(doc.year) ?? undefined} pointer="/year" error={yearError}
            onChange={(value) => update((current) => setAt(current, ['year'], value))}
          />
          <TextField
            label={t('manifest.license')} value={text(doc.license) ?? ''} maxLength={100} pointer="/license"
            onChange={(value) => update((current) => setAt(current, ['license'], value === '' ? undefined : value))}
          />
          <TextField
            label={t('manifest.language')} value={text(doc.language) ?? ''} pointer="/language"
            hint={t('manifest.language-hint')}
            onChange={(value) => update((current) => setAt(current, ['language'], value === '' ? undefined : value))}
          />
        </Panel>
        <RowsEditor<Doc>
          label={t('manifest.panel.authors')} rows={authorRows} pointer="/authors" addLabel={t('manifest.add-author')}
          emptyText={t('manifest.authors.empty')}
          newRow={() => ({})}
          onChange={setAuthors}
          renderRow={(row, set, index) => (
            <TextField
              label={t('manifest.author')} value={text(row.name) ?? ''} pointer={`/authors/${index}/name`}
              onChange={(value) => set('name', value === '' ? undefined : value)}
            />
          )}
        />
        <Panel title={t('manifest.panel.areas')} id="manifest-areas">
          <p className="t-note m-0 text-muted">{t('manifest.areas-hint')}</p>
          {areas.length > 0 && (
            <ol className="rows-editor fields-span m-0 flex list-none flex-col gap-2 p-0" data-testid="area-rows">
              {areas.map((area, index) => (
                <AreaRowEditor
                  key={index} area={area} index={index} otherIds={areaIds.filter((_, i) => i !== index)}
                  resetSignal={areaResetSignal}
                  onCommit={commitArea} onRemove={requestRemoveArea}
                />
              ))}
            </ol>
          )}
          {areas.length === 1 && (
            <p className="t-note m-0 text-muted" data-testid="areas-need-more">{t('manifest.area.need-more')}</p>
          )}
          <div>
            <button
              type="button" className="btn" data-testid="btn-add-area" disabled={areas.length >= 4}
              onClick={addArea}
            >{t('manifest.area.add')}</button>
          </div>
          {areaError && <p role="alert" className="t-note m-0 text-danger" data-testid="area-error">{areaError}</p>}
          {areas.length > 0 && mainMissing.length > 0 && (
            <div className="flex flex-col gap-2 fields-span" data-testid="areas-missing">
              <p className="t-data m-0" data-testid="areas-missing-count">
                {t(`manifest.areas-missing.${mainMissing.length === 1 ? 'one' : 'other'}` as Key, {
                  n: formatCount(mainMissing.length), count: mainMissing.length,
                })}
              </p>
              <ul className="rows-editor m-0 flex list-none flex-col gap-2 p-0" aria-label={t('manifest.areas-missing.list')}>
                {mainMissing.map((club) => (
                  <li key={club.id} className="flex flex-wrap items-end gap-2" data-testid={`missing-area-${club.id}`}>
                    <span className="min-w-0 flex-1 font-semibold">{club.name}</span>
                    <div className="w-full max-w-xs">
                      <SelectField
                        label={t('club.area')} value="" id={`missing-area-select-${club.id}`}
                        options={[
                          { value: '', label: t('club.area.none') },
                          ...areas.map((area) => ({ value: area.id, label: area.name || area.id })),
                        ]}
                        onChange={(value) => setClubArea(club.id, value)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
        <details className="more-details" data-testid="manifest-advanced">
          <summary className="more-details-summary t-label text-muted">{t('manifest.advanced')}</summary>
          <div className="mt-3 flex flex-col gap-4">
            <div className="fields-grid">
              <TextField
                label={t('manifest.format-version')} value={text(doc.formatVersion) ?? ''} pointer="/formatVersion"
                disabled onChange={() => {}}
              />
            </div>
            <Panel title={t('manifest.panel.build-extensions')} id="manifest-build-extensions">
              <p className="t-note m-0 text-muted">{t('manifest.build-extensions-hint')}</p>
              {buildRows.length > 0 && (
                <ol className="rows-editor fields-span m-0 flex list-none flex-col gap-2 p-0" data-testid="build-extension-rows">
                  {buildRows.map((row, index) => (
                    <BuildExtensionRowEditor
                      key={index} row={row} index={index}
                      onChange={(next) => setBuild(buildRows.map((r, i) => (i === index ? next : r)))}
                      onRemove={() => setBuild(buildRows.filter((_, i) => i !== index))}
                    />
                  ))}
                </ol>
              )}
              <div>
                <button
                  type="button" className="btn" data-testid="btn-add-extension"
                  onClick={() => setBuild([...buildRows, { key: '', members: [] }])}
                >{t('manifest.add-extension')}</button>
              </div>
            </Panel>
            {hasOther && (
              <Panel title={t('manifest.panel.other')} id="manifest-other">
                <pre className="json-pre" data-testid="manifest-json">{JSON.stringify(other, null, 2)}</pre>
              </Panel>
            )}
          </div>
        </details>
      </div>
      {pendingAreaRemove && (
        <ConfirmDialog
          id="remove-area" title={t('manifest.area.remove-title')} text={removeText}
          confirm={t('manifest.area.remove-confirm')} busy={areaRemoveBusy} error={areaRemoveError}
          onConfirm={() => { void confirmRemoveArea() }} onCancel={() => setPendingAreaRemove(null)}
        />
      )}
    </AlmanacFrame>
  )
}
