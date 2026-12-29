// Open: a DNA bank from a file (or dropped on the page), from a folder, or from GitHub's list of DNA banks; the worker stores it
// and any files left out are listed in a sheet before the DNA bank opens.
import { useEffect, useRef, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { GitHubError, OFFICIAL, createGitHub, type RepoInfo } from '../core/github.ts'
import type { AlmanacInfo, Skipped } from '../core/types.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, hasCopy, t } from '../i18n/t.ts'
import { errorCode, skippedPage, useAlmanacs } from '../stores/almanacs.ts'
import { progressText } from '../stores/checks.ts'
import type { ImportResult, Progress } from '../worker/client.ts'

/** The plain words for an import's error code, or the general fault line for a code with no copy. */
export function importErrorText(code: string): string {
  const key = `import.error.${code}` as Key
  return hasCopy(key) ? t(`import.error.${code}` as Key) : t('fault.unknown')
}

type SearchState = 'searching' | 'ok' | 'offline' | 'limit' | 'failed'
type Busy = { kind: 'file' | 'folder' | 'github'; label: string }

const repoName = (repo: string): string => {
  const short = repo.slice(repo.lastIndexOf('/') + 1)
  return short.split('-').filter((word) => word !== '')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(' ')
}

const starsText = (n: number): string => t('open.stars.on', { n: formatCount(n) })

const starsLabel = (n: number): string =>
  n === 1 ? t('open.stars.label.one', { n: formatCount(n) }) : t('open.stars.label.other', { n: formatCount(n) })

const skippedText = (n: number): string =>
  n === 1 ? t('open.skipped.one', { n: formatCount(n) }) : t('open.skipped.other', { n: formatCount(n) })

function RepoRow({ repo, official, disabled, onChoose }: {
  repo: RepoInfo
  official: boolean
  disabled: boolean
  onChoose: () => void
}) {
  return (
    <li>
      <button
        type="button" className="row-btn almanac-row repo-row" data-testid={`open-repo-${repo.repo}`} data-kind={official ? 'official' : 'github'}
        disabled={disabled} onClick={onChoose}
      >
        <span className="sr-only">{t('open.choose', { repo: repo.repo })}</span>
        <span className="min-w-0 wrap-anywhere almanac-name">{repoName(repo.repo)}</span>
        <span className="t-data text-muted wrap-anywhere almanac-version">{repo.repo}</span>
        {repo.stars > 0 && (
          <span className="t-data text-muted almanac-stars" aria-label={starsLabel(repo.stars)}>{starsText(repo.stars)}</span>
        )}
        <span className="tag t-label">{t(official ? 'open.official' : 'open.unofficial')}</span>
        <span className="text-muted almanac-note">{repo.description}</span>
      </button>
    </li>
  )
}

export function Open() {
  const back = useNav((n) => n.back)
  const reset = useNav((n) => n.reset)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const [folderSupported] = useState(() => typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input'))
  const [busy, setBusy] = useState<Busy | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ info: AlmanacInfo; skipped: Skipped[] } | null>(null)
  const [repos, setRepos] = useState<RepoInfo[] | null>(null)
  const [search, setSearch] = useState<SearchState>('searching')

  useEffect(() => {
    const input = folderInput.current
    if (input) (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true
  }, [folderSupported])

  useEffect(() => {
    let live = true
    const github = createGitHub()
    void github.search().then((found) => {
      if (!live) return
      setRepos(found)
      setSearch('ok')
    }).catch((err) => {
      if (!live) return
      const code = err instanceof GitHubError ? err.code : 'failed'
      setSearch(code === 'offline' || code === 'limit' ? code : 'failed')
    })
    return () => { live = false }
  }, [])

  const openAlmanac = (key: string) => reset({ name: 'almanac', key, tab: 'people' })

  const handleResult = (result: ImportResult) => {
    if (result.skipped.length > 0) setPending({ info: result.info, skipped: result.skipped })
    else openAlmanac(result.info.key)
  }

  const startFile = async (file: File) => {
    if (busy) return
    setError(null)
    setPending(null)
    setProgress(null)
    setBusy({ kind: 'file', label: file.name })
    try {
      handleResult(await useAlmanacs.getState().importFile(file, (p) => setProgress(p)))
    } catch (err) {
      setError(errorCode(err))
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const startFolder = async (files: { path: string; file: File }[]) => {
    if (busy || files.length === 0) return
    setError(null)
    setPending(null)
    setProgress(null)
    setBusy({ kind: 'folder', label: files[0]?.path.split('/')[0] || t('open.folder') })
    try {
      handleResult(await useAlmanacs.getState().importFolder(files, (p) => setProgress(p)))
    } catch (err) {
      setError(errorCode(err))
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const startGitHub = async (repo: string) => {
    if (busy) return
    setError(null)
    setPending(null)
    setProgress(null)
    setBusy({ kind: 'github', label: repo })
    try {
      handleResult(await useAlmanacs.getState().importGitHub(repo, (p) => setProgress(p)))
    } catch (err) {
      setError(errorCode(err))
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const busyText = (): string => {
    if (!busy) return ''
    if (busy.kind === 'github' && progress?.stage === 'download') {
      return t('open.download', { repo: busy.label, mb: Math.floor(progress.done / 1e6) })
    }
    if (progress?.stage === 'saving') return progressText(progress)
    return t('open.reading', { name: busy.label })
  }

  const openPending = () => {
    if (!pending) return
    const key = pending.info.key
    setPending(null)
    openAlmanac(key)
  }

  const official: RepoInfo = repos?.[0] ?? { repo: OFFICIAL, description: '', stars: 0 }
  const community = repos ? repos.slice(1) : []
  const page = pending ? skippedPage(pending.skipped) : null

  return (
    <ScreenFrame name="open" title={t('open.title')} onBack={back}>
      <div
        className="flex flex-col gap-6" data-testid="open-drop"
        onDragOver={(e) => { e.preventDefault() }}
        onDrop={(e) => {
          e.preventDefault()
          const file = e.dataTransfer?.files?.[0]
          if (file) void startFile(file)
        }}
      >
        <section aria-labelledby="open-local-head">
          <h2 id="open-local-head" className="t-label m-0 mb-2 text-muted">{t('open.local')}</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button" className="btn" data-testid="btn-open-file" disabled={busy !== null}
              onClick={() => fileInput.current?.click()}
            >{t('open.file')}</button>
            {folderSupported && (
              <button
                type="button" className="btn" data-testid="btn-open-folder" disabled={busy !== null}
                onClick={() => folderInput.current?.click()}
              >{t('open.folder')}</button>
            )}
          </div>
          <p className="open-drop-hint t-note m-0 mt-2 text-muted">{t('open.drop')}</p>
          <input
            ref={fileInput} type="file" className="hidden" data-testid="input-open-file" aria-hidden="true" tabIndex={-1}
            accept=".zip,.json,application/zip,application/json"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0] ?? null
              e.currentTarget.value = ''
              if (file) void startFile(file)
            }}
          />
          {folderSupported && (
            <input
              ref={folderInput} type="file" className="hidden" data-testid="input-open-folder" aria-hidden="true" tabIndex={-1}
              onChange={(e) => {
                const files = Array.from(e.currentTarget.files ?? []).map((file) => ({
                  path: file.webkitRelativePath || file.name,
                  file,
                }))
                e.currentTarget.value = ''
                void startFolder(files)
              }}
            />
          )}
        </section>

        {busy && (
          <div className="flex items-center gap-3" role="status" data-testid="open-busy">
            <Spinner label={busyText()} />
            <p className="m-0">{busyText()}</p>
          </div>
        )}
        {error && (
          <p role="alert" className="panel panel-need m-0 text-danger" data-testid="open-error">{importErrorText(error)}</p>
        )}

        <section aria-labelledby="open-github-head">
          <h2 id="open-github-head" className="t-label m-0 mb-2 text-muted">{t('open.github')}</h2>
          {search === 'searching' && (
            <div className="flex items-center gap-3" role="status" data-testid="open-searching">
              <Spinner label={t('open.searching')} />
              <p className="m-0">{t('open.searching')}</p>
            </div>
          )}
          {search !== 'searching' && search !== 'ok' && (
            <p role="alert" className="m-0 text-danger" data-testid="open-search-error">{t(`open.search.${search}` as Key)}</p>
          )}
          {search !== 'searching' && (
            <section
              className={search === 'ok' ? 'almanacs-group' : 'almanacs-group mt-2'}
              data-testid="open-official" aria-labelledby="open-official-head"
            >
              <h3 id="open-official-head" className="t-label almanacs-group-head">{t('open.group.official')}</h3>
              <ul className="rows m-0 list-none p-0">
                <RepoRow
                  repo={official} official disabled={busy !== null}
                  onChoose={() => { void startGitHub(official.repo) }}
                />
              </ul>
            </section>
          )}
          {search === 'ok' && (
            <section className="almanacs-group" data-testid="open-unofficial" aria-labelledby="open-unofficial-head">
              <h3 id="open-unofficial-head" className="t-label almanacs-group-head">{t('open.group.unofficial')}</h3>
              {community.length > 0 ? (
                <ul className="rows m-0 list-none p-0">
                  {community.map((repo) => (
                    <RepoRow
                      key={repo.repo} repo={repo} official={false} disabled={busy !== null}
                      onChoose={() => { void startGitHub(repo.repo) }}
                    />
                  ))}
                </ul>
              ) : (
                <p className="almanacs-line text-muted" data-testid="open-search-none">{t('open.search.none')}</p>
              )}
            </section>
          )}
        </section>
      </div>
      {pending && page && (
        <Sheet
          id="open-skipped" title={t('open.skipped-title')} onClose={openPending}
          foot={(
            <button type="button" className="btn btn-primary" data-testid="btn-open-skipped-confirm" onClick={openPending}>
              {t('open.open')}
            </button>
          )}
        >
          <p className="m-0 mb-2" data-testid="skipped-total">{skippedText(page.total)}</p>
          {page.more && <p className="t-note m-0 mb-2 text-muted" data-testid="skipped-more">{t('open.skipped-more')}</p>}
          <ul className="rows m-0 list-none p-0" data-testid="skipped-list">
            {page.rows.map((s, i) => (
              <li key={`${s.path}-${i}`} className="flex flex-col gap-0.5 py-2">
                <span className="t-data wrap-anywhere">{s.path}</span>
                <span className="t-note text-muted">{t(`skipped.${s.reason}` as Key)}</span>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </ScreenFrame>
  )
}
