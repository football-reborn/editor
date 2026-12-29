// Export: the Export tab of an open DNA bank: when it was last exported, Play it, the repository zip and game file downloads,
// and publishing: GitHub sign-in and release when the build names it, with the manual steps from the authors' guide.
import { useEffect, useRef, useState } from 'react'

import { countExport } from '../app/count.ts'
import { githubToken, signIn, signOut, useGithubLogin } from '../app/github-login.ts'
import { playInWindow, type PlaySession, type PlaySnapshot } from '../app/play.ts'
import { GITHUB_APP_SLUG, GITHUB_LOGIN } from '../app/publisher.ts'
import { addressOf, currentScreen, useNav } from '../app/screens.ts'
import { ConfirmDialog } from '../components/ConfirmDialog.tsx'
import { OutLink } from '../components/OutLink.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { TextField } from '../components/TextField.tsx'
import { TOPIC, createGitHub } from '../core/github.ts'
import { slugOf } from '../core/ids.ts'
import { latestTag, listRepos, unpublish, nextTag, validTag, type PublishRepo } from '../core/publish.ts'
import type { Key } from '../i18n/en.ts'
import { formatCount, formatDateTime, hasCopy, t } from '../i18n/t.ts'
import { errorCode, exportState, useAlmanacs } from '../stores/almanacs.ts'
import {
  UnsavedError,
  currentCheck,
  progressText,
  runCheck,
  useChecks,
} from '../stores/checks.ts'
import { flushDrafts } from '../stores/draft.ts'
import type { Progress } from '../worker/client.ts'
import { AlmanacFrame } from './AlmanacFrame.tsx'

const NEW_REPO_URL = 'https://github.com/new'

/** GitHub's form for a new repository, with the bank's name and Public filled in. */
function newRepoUrl(name: string): string {
  return `${NEW_REPO_URL}?${new URLSearchParams({ name: slugOf(name), visibility: 'public' }).toString()}`
}

/** The plain words for a publish error code, or the general fault line for a code with no copy. */
function publishErrorText(code: string): string {
  if (!hasCopy(`github.error.${code}`)) return t('fault.unknown')
  return t(`github.error.${code}` as Key)
}

const repoStorageKey = (key: string): string => `fr-editor-github-repo-${key}`

function savedRepo(key: string): string {
  try {
    return localStorage.getItem(repoStorageKey(key)) ?? ''
  } catch {
    return ''
  }
}

function rememberRepo(key: string, repo: string): void {
  try {
    if (repo === '') localStorage.removeItem(repoStorageKey(key))
    else localStorage.setItem(repoStorageKey(key), repo)
  } catch {
    // refused storage is harmless
  }
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // a large download may still be reading the address just after the click
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function CheckLink({ almanacKey, id }: { almanacKey: string; id: string }) {
  const reset = useNav((n) => n.reset)
  const href = addressOf({ name: 'almanac', key: almanacKey, tab: 'check' })
  return (
    <a
      className="link-key" href={href} data-testid={id}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        reset({ name: 'almanac', key: almanacKey, tab: 'check' })
      }}
    >{t('check.open')}</a>
  )
}

export function Export() {
  const screen = useNav(currentScreen)
  const key = screen.name === 'almanac' || screen.name === 'record' ? screen.key : ''
  const info = useAlmanacs((s) => (s.openKey === key ? s.openInfo : null))
  const stored = useChecks((s) => s.results[key] ?? null)
  const current = info ? currentCheck({ [key]: stored ?? undefined }, key, info.revision) : null
  const state = info ? exportState(info) : 'clean'
  const warning = state === 'clean' ? null : t('export.warning')
  const never = info !== null && info.exported === null
  const known = current !== null
  const problems = current ? current.total : 0
  const hasProblems = known && problems > 0

  const [releasedRepo, setReleasedRepo] = useState('')
  const [releasedTag, setReleasedTag] = useState('')
  const [removeOpen, setRemoveOpen] = useState(false)
  const [removeState, setRemoveState] = useState<'busy' | 'done' | null>(null)
  const [unlistedRepo, setUnlistedRepo] = useState('')
  const topicStep = useRef<HTMLLIElement>(null)
  const [checkRunning, setCheckRunning] = useState(false)
  const [checkProgress, setCheckProgress] = useState<Progress | null>(null)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'zip' | 'build' | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<{ text: string; check: boolean } | null>(null)
  const [play, setPlay] = useState<PlaySnapshot | null>(null)
  const [playProgress, setPlayProgress] = useState<Progress | null>(null)
  const [playError, setPlayError] = useState<string | null>(null)
  const githubStatus = useGithubLogin((s) => s.status)
  const githubLogin = useGithubLogin((s) => s.login)
  const [repos, setRepos] = useState<PublishRepo[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedRepo, setSelectedRepo] = useState('')
  const [releaseTag, setReleaseTag] = useState(() => nextTag(null))
  const tagEdited = useRef(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [publishBusy, setPublishBusy] = useState(false)
  const [publishProgress, setPublishProgress] = useState<Progress | null>(null)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [published, setPublished] = useState<{ url: string; repo: string; tag: string } | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const autoToken = useRef<string | null>(null)
  const checkRunningRef = useRef(false)
  const sessionRef = useRef<PlaySession | null>(null)
  const liveRef = useRef(true)

  useEffect(() => {
    liveRef.current = true
    return () => {
      liveRef.current = false
      sessionRef.current?.dispose()
      sessionRef.current = null
    }
  }, [])

  const checkNow = async (): Promise<void> => {
    if (checkRunningRef.current) return
    checkRunningRef.current = true
    setCheckRunning(true)
    setCheckError(null)
    setCheckProgress(null)
    try {
      await runCheck(key, (p) => setCheckProgress(p))
    } catch (err) {
      setCheckError(err instanceof UnsavedError ? t('app.unsaved') : t('check.failed'))
    } finally {
      checkRunningRef.current = false
      setCheckRunning(false)
      setCheckProgress(null)
    }
  }

  useEffect(() => {
    if (!info || current) return
    const token = `${key}:${info.revision}`
    if (autoToken.current === token) return
    autoToken.current = token
    void checkNow()
    // the check runs when the export tab opens with an old result, and again when the almanac moves under it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, info, current])

  const exportZip = async (): Promise<void> => {
    if (busy !== null || !info || !known) return
    setBusy('zip')
    setProgress(null)
    setError(null)
    try {
      if (!(await flushDrafts())) {
        setError({ text: t('app.unsaved'), check: false })
        return
      }
      const result = await useAlmanacs.getState().exportZip(key, !hasProblems, (p) => setProgress(p))
      downloadBlob(result.blob, result.name)
      countExport()
      await useAlmanacs.getState().markExported(key, result.revision)
    } catch {
      setError({ text: t('export.failed'), check: false })
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const exportBuild = async (): Promise<void> => {
    if (busy !== null || !info || !known || hasProblems) return
    setBusy('build')
    setProgress(null)
    setError(null)
    try {
      if (!(await flushDrafts())) {
        setError({ text: t('app.unsaved'), check: false })
        return
      }
      const result = await useAlmanacs.getState().exportBuild(key, (p) => setProgress(p))
      downloadBlob(new Blob([result.bytes], { type: 'application/json' }), result.name)
      countExport()
    } catch (err) {
      if (errorCode(err) === 'refused') setError({ text: t('export.refused'), check: true })
      else setError({ text: t('export.failed'), check: false })
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  useEffect(() => {
    if (!GITHUB_LOGIN || githubStatus !== 'in') return
    const onVisible = () => {
      if (document.visibilityState === 'visible') setRefreshTick((n) => n + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => { document.removeEventListener('visibilitychange', onVisible) }
  }, [githubStatus])

  useEffect(() => {
    setRepos(null)
    setSelectedRepo('')
    setPublished(null)
    setPublishError(null)
    setLoadError(null)
    setRemoveState(null)
    tagEdited.current = false
    setReleaseTag(nextTag(null))
  }, [key])

  useEffect(() => {
    if (!GITHUB_LOGIN || githubStatus !== 'in' || key === '') return
    const token = githubToken()
    if (token === null) return
    let live = true
    setLoadError(null)
    void (async () => {
      try {
        const list = await listRepos(token)
        if (!live) return
        setRepos(list)
        setLoadError(null)
        setSelectedRepo((previous) => {
          if (list.some((repo) => repo.repo === previous)) return previous
          const remembered = savedRepo(key)
          if (remembered !== '' && list.some((repo) => repo.repo === remembered)) return remembered
          return list[0]?.repo ?? ''
        })
      } catch (err) {
        if (!live) return
        const code = errorCode(err)
        if (code === 'signed-out') void signOut()
        setLoadError(code)
        setRepos([])
        setSelectedRepo('')
      }
    })()
    return () => { live = false }
  }, [githubStatus, key, refreshTick])

  useEffect(() => {
    if (!GITHUB_LOGIN || githubStatus !== 'in' || selectedRepo === '') return
    const token = githubToken()
    if (token === null) return
    let live = true
    void (async () => {
      try {
        const latest = await latestTag(token, selectedRepo)
        if (!live) return
        setReleasedRepo(latest === null ? '' : selectedRepo)
        setReleasedTag(latest ?? '')
        if (!tagEdited.current) setReleaseTag(nextTag(latest))
      } catch (err) {
        if (!live) return
        const code = errorCode(err)
        if (code === 'signed-out') void signOut()
        else setLoadError(code)
        if (!tagEdited.current) setReleaseTag(nextTag(null))
      }
    })()
    return () => { live = false }
  }, [githubStatus, key, selectedRepo, refreshTick])

  const [topicCopied, setTopicCopied] = useState(false)

  // signed out, the repository this bank was last published to is read from GitHub's public data
  useEffect(() => {
    setUnlistedRepo('')
    const repo = GITHUB_LOGIN && key !== '' ? savedRepo(key) : ''
    if (repo === '' || githubStatus === 'in' || githubStatus === 'signing') return
    let live = true
    const read = (): void => {
      createGitHub().unlisted(repo).then(
        (missing) => { if (live) setUnlistedRepo(missing ? repo : '') },
        () => { /* without an answer from GitHub nothing is said */ },
      )
    }
    const onVisible = (): void => { if (document.visibilityState === 'visible') read() }
    read()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [githubStatus, key])

  const startSignIn = async (): Promise<void> => {
    setPublishError(null)
    setLoadError(null)
    const ok = await signIn()
    if (!ok && useGithubLogin.getState().status !== 'failed') setPublishError('unsaved')
  }

  const startSignOut = (): void => {
    setPublished(null)
    setPublishError(null)
    setLoadError(null)
    setRepos(null)
    setSelectedRepo('')
    tagEdited.current = false
    setReleaseTag(nextTag(null))
    void signOut()
  }

  const publishNow = async (): Promise<void> => {
    if (!info || publishBusy || busy !== null || !known || hasProblems || selectedRepo === '' || !validTag(releaseTag)) return
    const token = githubToken()
    if (token === null) {
      void signOut()
      return
    }
    const chosen = repos?.find((repo) => repo.repo === selectedRepo)
    const branch = chosen?.defaultBranch ?? 'main'
    setPublishBusy(true)
    setPublishProgress(null)
    setPublishError(null)
    setPublished(null)
    try {
      if (!(await flushDrafts())) {
        setPublishError('unsaved')
        return
      }
      const result = await useAlmanacs.getState().publish(key, token, selectedRepo, branch, releaseTag, (p) => {
        if (liveRef.current) setPublishProgress(p)
      })
      if (liveRef.current) {
        countExport()
        setPublished({ url: result.url, repo: selectedRepo, tag: releaseTag })
        setReleasedRepo(selectedRepo)
        setReleasedTag(releaseTag)
        setRemoveState(null)
        rememberRepo(key, selectedRepo)
        tagEdited.current = false
        setReleaseTag(nextTag(releaseTag))
      }
    } catch (err) {
      const code = errorCode(err)
      if (code === 'signed-out') void signOut()
      if (liveRef.current) setPublishError(code)
    } finally {
      if (liveRef.current) {
        setPublishBusy(false)
        setPublishProgress(null)
      }
    }
  }

  const unpublishNow = async (): Promise<void> => {
    const token = githubToken()
    if (token === null) {
      void signOut()
      return
    }
    setRemoveState('busy')
    setPublishError(null)
    setPublished(null)
    try {
      await unpublish(token, selectedRepo)
      if (!liveRef.current) return
      setReleasedRepo('')
      setReleasedTag('')
      setRemoveState('done')
      tagEdited.current = false
      setReleaseTag(nextTag(null))
    } catch (err) {
      const code = errorCode(err)
      if (code === 'signed-out') void signOut()
      if (!liveRef.current) return
      setRemoveState(null)
      setPublishError(code === 'failed' ? 'unpublish' : code)
    }
  }

  const playBusy = play !== null && (play.state === 'preparing' || play.state === 'waiting' || play.state === 'sent')

  const startPlay = (): void => {
    if (!info || busy !== null || !known || hasProblems || playBusy) return
    setPlayError(null)
    setPlayProgress(null)
    sessionRef.current?.dispose()
    const session = playInWindow({
      name: info.name,
      onState: (snapshot) => { if (liveRef.current) setPlay(snapshot) },
    })
    sessionRef.current = session
    const started = session.start()
    setPlay(started)
    if (started.state === 'blocked') return
    void (async () => {
      try {
        const flushed = await flushDrafts()
        if (!flushed) {
          session.abort(t('app.unsaved'))
          if (liveRef.current) {
            setPlay(session.machine.snapshot)
            setPlayError(t('app.unsaved'))
          }
          return
        }
        const result = await useAlmanacs.getState().exportBuild(key, (p) => {
          if (liveRef.current) setPlayProgress(p)
        })
        session.setBytes(new Uint8Array(result.bytes))
      } catch (err) {
        if (errorCode(err) === 'refused') {
          session.setBuildRefused()
        } else {
          session.abort(t('play.failed'))
          if (liveRef.current) {
            setPlay(session.machine.snapshot)
            setPlayError(t('play.failed'))
          }
        }
      } finally {
        if (liveRef.current) setPlayProgress(null)
      }
    })()
  }

  const hasRepo = repos !== null && repos.length > 0
  const listed = (repos?.find((repo) => repo.repo === selectedRepo)?.topics ?? []).includes(TOPIC)
  const copyTopic = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(TOPIC)
      if (liveRef.current) setTopicCopied(true)
    } catch {
      // a refused clipboard leaves the topic to be typed from the step's text
    }
  }

  const shownError = publishError ?? loadError
  const errorNote = shownError && (
    <p role="alert" className="panel panel-need m-0 text-danger" data-testid="export-publish-error">
      {publishErrorText(shownError)}
    </p>
  )

  const missingRepo = githubStatus !== 'in' ? unlistedRepo : selectedRepo !== '' && releasedRepo === selectedRepo && !listed ? selectedRepo : ''
  const listHelp = (repo: string) => (
    <>
      <p className="t-note m-0 text-muted">{t('export.publish.list-text', { topic: TOPIC })}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn" data-testid="btn-copy-topic" onClick={() => { void copyTopic() }}>
          {t(topicCopied ? 'export.publish.copied' : 'export.publish.copy-topic')}
        </button>
        {repo !== '' && (
          <OutLink framed href={`https://github.com/${repo}`} id="link-github-repo">{t('export.publish.open-repo')}</OutLink>
        )}
      </div>
    </>
  )
  const online = selectedRepo !== '' && releasedRepo === selectedRepo
  const doneMark = <span className="step-done">{t('export.publish.step-done')}</span>

  const playRole = play && (play.state === 'blocked' || play.state === 'refused') ? 'alert' : 'status'

  return (
    <AlmanacFrame tab="export">
      <div className="flex flex-col gap-4" data-testid="export-screen">
        <section className="flex flex-col gap-1" data-testid="export-status">
          {info?.exported && (
            <p className="t-data m-0 text-muted" data-testid="export-last">
              {t('export.last', { date: formatDateTime(info.exported.at) })}
            </p>
          )}
          {never && (
            <p
              className={`t-data m-0 ${state === 'clean' ? 'text-muted' : 'text-warning'}`}
              data-testid="export-never"
            >{t('export.never')}</p>
          )}
          {warning && <p role="status" className="m-0 text-warning" data-testid="export-warning">{warning}</p>}
        </section>

        {missingRepo !== '' && (
          <section className="panel panel-need flex flex-col gap-2" role="status" data-testid="export-unlisted">
            <h2 className="m-0 font-semibold text-warning">{t('export.publish.missing-title')}</h2>
            <p className="m-0 wrap-anywhere">{t('export.publish.missing-text', { repo: missingRepo })}</p>
            {githubStatus === 'in' ? (
              <div className="flex">
                <button type="button" className="btn" data-testid="btn-go-list" onClick={() => topicStep.current?.scrollIntoView({ block: 'center' })}>
                  {t('export.publish.missing-go')}
                </button>
              </div>
            ) : listHelp(missingRepo)}
          </section>
        )}

        {checkRunning && (
          <div className="flex items-center gap-3" role="status" data-testid="export-check-progress">
            <Spinner label={progressText(checkProgress)} />
            <p className="m-0">{progressText(checkProgress)}</p>
          </div>
        )}
        {checkError && (
          <div className="flex flex-col gap-1" data-testid="export-check-error-wrap">
            <p role="alert" className="panel panel-need m-0 text-danger" data-testid="export-check-error">{checkError}</p>
            <CheckLink almanacKey={key} id="export-check-error-link" />
          </div>
        )}
        {hasProblems && (
          <div className="panel panel-need flex flex-col gap-1" role="status" data-testid="export-problems">
            <p className="t-data m-0">
              {t(problems === 1 ? 'export.problems.one' : 'export.problems.other', {
                n: formatCount(problems), count: problems,
              })}
            </p>
            <CheckLink almanacKey={key} id="export-check-link" />
          </div>
        )}

        <section className="panel flex flex-col gap-2" data-testid="export-play">
          <h2 className="t-label m-0 text-muted">{t('export.play')}</h2>
          <p className="t-note m-0 text-muted">{t('export.play-line')}</p>
          <div className="flex flex-wrap justify-end">
            <button
              type="button" className="btn btn-primary" data-testid="btn-play"
              disabled={busy !== null || !known || hasProblems || playBusy} onClick={startPlay}
            >{t('export.play')}</button>
          </div>
          {playError && <p role="alert" className="m-0 text-danger" data-testid="play-error">{playError}</p>}
          {play && (
            <div role={playRole} className="flex flex-col gap-1" data-testid="play-status" data-state={play.state}>
              {play.state === 'preparing' && (
                <div className="flex items-center gap-3">
                  <Spinner label={playProgress ? progressText(playProgress) : t('play.preparing')} />
                  <p className="m-0">{playProgress ? progressText(playProgress) : t('play.preparing')}</p>
                </div>
              )}
              {play.state === 'waiting' && <p className="m-0">{t('play.waiting')}</p>}
              {play.state === 'sent' && <p className="m-0">{t('play.sent')}</p>}
              {play.state === 'received' && <p className="m-0 text-success">{t('play.received')}</p>}
              {play.state === 'refused' && (
                play.buildRefused ? (
                  <>
                    <p className="m-0 text-danger">{t('play.build-refused')}</p>
                    <CheckLink almanacKey={key} id="play-check-link" />
                  </>
                ) : (
                  <>
                    <p className="m-0 text-danger">{t('play.refused')}</p>
                    {play.message !== null && play.message !== '' && (
                      <p className="t-note m-0 text-muted" data-testid="play-message">{play.message}</p>
                    )}
                  </>
                )
              )}
              {play.state === 'blocked' && <p className="m-0 text-danger">{t('play.blocked')}</p>}
              {play.state === 'closed' && <p className="m-0 text-muted">{play.message ?? t('play.closed')}</p>}
            </div>
          )}
        </section>

        <section className="panel flex flex-col gap-4" data-testid="export-downloads">
          <h2 className="t-label m-0 text-muted">{t('export.download')}</h2>
          <div className="export-download-row">
            <p className="t-note m-0 text-muted">{t('export.zip-hint')}</p>
            <button
              type="button" className="btn" data-testid="btn-export-zip"
              disabled={busy !== null || !known} onClick={() => { void exportZip() }}
            >{t('export.zip')}</button>
          </div>
          {hasProblems && (
            <p className="t-note m-0 text-warning" data-testid="export-zip-no-build">{t('export.zip-no-build')}</p>
          )}
          <div className="export-download-row">
            <p className="t-note m-0 text-muted">{t('export.build-hint')}</p>
            <button
              type="button" className="btn" data-testid="btn-export-build"
              disabled={busy !== null || !known || hasProblems} onClick={() => { void exportBuild() }}
            >{t('export.build')}</button>
          </div>
        </section>

        {busy !== null && (
          <div className="flex items-center gap-3" role="status" data-testid="export-progress">
            <Spinner label={progressText(progress)} />
            <p className="m-0">{progressText(progress)}</p>
          </div>
        )}
        {error && (
          <div className="flex flex-col gap-1" data-testid="export-error-wrap">
            <p role="alert" className="panel panel-need m-0 text-danger" data-testid="export-error">{error.text}</p>
            {error.check && <CheckLink almanacKey={key} id="export-error-check-link" />}
          </div>
        )}

        <section className={`panel flex flex-col ${GITHUB_LOGIN ? 'gap-3' : 'gap-2'}`} data-testid="export-publish">
          <h2 className="t-label m-0 text-muted">{t('export.publish')}</h2>
          <p className="m-0" data-testid="export-publish-gain">{t('export.publish.gain')}</p>
          {!GITHUB_LOGIN ? (
            <>
              <ol className="m-0 flex list-decimal flex-col gap-2 pl-5">
                <li>
                  {t('export.publish.step1')}{' '}
                  <OutLink href={NEW_REPO_URL} id="link-github-new">{t('export.publish.new')}</OutLink>
                </li>
                <li>{t('export.publish.step2')}</li>
                <li>{t('export.publish.step3')}</li>
              </ol>
              <p className="t-note m-0 text-muted" data-testid="export-publish-large">{t('export.publish.large')}</p>
            </>
          ) : githubStatus === 'in' ? (
            <div className="flex flex-col gap-3" data-testid="export-publish-signed-in">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="t-data m-0 min-w-0 wrap-anywhere" data-testid="export-publish-login">
                  {t('export.publish.signed-in', { login: githubLogin })}
                </p>
                <button type="button" className="btn" data-testid="btn-github-out" onClick={startSignOut}>
                  {t('export.publish.sign-out')}
                </button>
              </div>
              <ol className="publish-steps">
                <li ref={topicStep} className="flex flex-col gap-2" data-testid="publish-step-create" data-done={listed}>
                  <h3 className="m-0 font-semibold">{t('export.publish.create-title')}{listed && doneMark}
                    {hasRepo && !listed && <span className="step-missing">{t('export.publish.step-missing')}</span>}</h3>
                  <p className="t-note m-0 text-muted">{t('export.publish.create-text')}</p>
                  <div className="flex"><OutLink framed href={newRepoUrl(info?.name ?? '')} id="link-github-new-repo">{t('export.publish.new')}</OutLink></div>
                  {listed ? <p className="t-note m-0 text-muted">{t('export.publish.list-done', { topic: TOPIC })}</p> : listHelp(selectedRepo)}
                </li>
                <li className="flex flex-col gap-2" data-testid="publish-step-access" data-done={hasRepo}>
                  <h3 className="m-0 font-semibold">{t('export.publish.access-title')}{hasRepo && doneMark}</h3>
                  <p className="t-note m-0 text-muted">{t('export.publish.access-text')}</p>
                  <div className="flex">
                    <OutLink
                      framed href={`https://github.com/apps/${GITHUB_APP_SLUG}/installations/new`}
                      id="link-github-choose-repos"
                    >{t('export.publish.choose')}</OutLink>
                  </div>
                </li>
                <li className="flex flex-col gap-3" data-testid="publish-step-publish" data-done={online}>
                  <h3 className="m-0 font-semibold">{t('export.publish.publish-title')}{online && doneMark}</h3>
                  {online && published === null && <p className="t-note m-0 text-muted" data-testid="export-online">{t('export.publish.online', { tag: releasedTag })}</p>}
                  {repos === null ? (
                    <div className="flex items-center gap-3" role="status" data-testid="export-publish-repos-loading">
                      <Spinner label={t('progress.working')} />
                      <p className="m-0">{t('progress.working')}</p>
                    </div>
                  ) : repos.length === 0 ? (
                    <p className="t-note m-0 text-muted" data-testid="export-publish-no-repo">{t('export.publish.no-repo')}</p>
                  ) : (
                    <SelectField
                      id="field-github-repo"
                      label={t('export.publish.repository')}
                      value={selectedRepo}
                      options={repos.map((repo) => ({ value: repo.repo, label: repo.repo }))}
                      disabled={publishBusy || removeState === 'busy'}
                      onChange={(value) => {
                        tagEdited.current = false
                        setSelectedRepo(value)
                        setPublished(null)
                        setRemoveState(null)
                        setPublishError(null)
                        rememberRepo(key, value)
                      }}
                    />
                  )}
                  <TextField
                    id="field-github-tag"
                    label={t('export.publish.tag')}
                    hint={t('export.publish.tag-hint')}
                    value={releaseTag}
                    disabled={publishBusy}
                    onChange={(value) => {
                      tagEdited.current = true
                      setReleaseTag(value)
                      setPublished(null)
                    }}
                  />
                  <div className="flex flex-wrap justify-end">
                    <button
                      type="button" className="btn btn-primary" data-testid="btn-github-publish"
                      disabled={
                        publishBusy || removeState === 'busy' || busy !== null || !known || hasProblems || selectedRepo === ''
                        || !validTag(releaseTag) || githubStatus !== 'in'
                      }
                      onClick={() => { setPublishError(null); setConfirmOpen(true) }}
                    >{t('export.publish.publish')}</button>
                  </div>
                  {publishBusy && (
                    <div className="flex items-center gap-3" role="status" data-testid="export-publish-progress">
                      <Spinner label={progressText(publishProgress)} />
                      <p className="m-0">{progressText(publishProgress)}</p>
                    </div>
                  )}
                  {errorNote}
                  {published && (
                    <div className="flex flex-col gap-1" role="status" data-testid="export-publish-done">
                      <p className="m-0 text-success">
                        {t('export.publish.published')}{' '}
                        <OutLink href={published.url} id="link-github-release">{published.tag}</OutLink>
                      </p>
                      <p className={`t-note m-0 ${listed ? 'text-muted' : 'text-warning'}`} data-testid="export-publish-topic">
                        {t(listed ? 'export.publish.listed' : 'export.publish.topic')}
                      </p>
                    </div>
                  )}
                </li>
              </ol>
              {(online || removeState !== null) && (
                <div className="flex flex-col gap-2 border-t border-line pt-3" data-testid="export-remove">
                  <h3 className="m-0 font-semibold">{t('export.publish.remove-title')}</h3>
                  {removeState === 'done' ? (
                    <p className="m-0 text-success" role="status" data-testid="export-unpublished">{t('export.publish.unpublished')}</p>
                  ) : <p className="t-note m-0 text-muted">{t('export.publish.remove-text')}</p>}
                  <div className="flex flex-wrap items-center gap-3">
                    {removeState !== 'done' && (
                      <button
                        type="button" className="btn" data-testid="btn-github-unpublish"
                        disabled={publishBusy || removeState === 'busy'} onClick={() => setRemoveOpen(true)}
                      >{t('export.publish.unpublish')}</button>
                    )}
                    <OutLink framed href={`https://github.com/${selectedRepo}/settings`} id="link-github-settings">{t('export.publish.settings')}</OutLink>
                    {removeState === 'busy' && <Spinner label={t('export.publish.unpublishing')} />}
                  </div>
                </div>
              )}
            </div>
          ) : githubStatus === 'signing' ? (
            <div className="flex items-center gap-3" role="status" data-testid="export-publish-signing">
              <Spinner label={t('export.publish.signing')} />
              <p className="m-0">{t('export.publish.signing')}</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3" data-testid="export-publish-signed-out">
              {githubStatus === 'failed' && (
                <p role="alert" className="m-0 text-danger" data-testid="github-login-failed">{t('export.publish.login-failed')}</p>
              )}
              <p className="t-note m-0 text-muted" data-testid="export-publish-need">{t('export.publish.need')}</p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button" className="btn btn-primary" data-testid="btn-github-in"
                  onClick={() => { void startSignIn() }}
                >{t('export.publish.sign-in')}</button>
                <OutLink href="https://github.com/signup" id="link-github-signup">{t('export.publish.account')}</OutLink>
              </div>
              <details className="flex flex-col gap-2">
                <summary className="t-label cursor-pointer text-muted">{t('export.publish.by-hand')}</summary>
                <ol className="m-0 flex list-decimal flex-col gap-2 pl-5">
                  <li>
                    {t('export.publish.step1')}{' '}
                    <OutLink href={NEW_REPO_URL} id="link-github-new">{t('export.publish.new')}</OutLink>
                  </li>
                  <li>{t('export.publish.step2')}</li>
                  <li>{t('export.publish.step3')}</li>
                </ol>
                <p className="t-note m-0 text-muted" data-testid="export-publish-large">{t('export.publish.large')}</p>
              </details>
            </div>
          )}
          {githubStatus !== 'in' && errorNote}
          {removeOpen && githubStatus === 'in' && (
            <ConfirmDialog
              id="unpublish"
              title={t('export.publish.remove-confirm-title')}
              text={t('export.publish.remove-confirm-text', { repo: selectedRepo })}
              confirm={t('export.publish.unpublish')}
              busy={false}
              error={null}
              onCancel={() => setRemoveOpen(false)}
              onConfirm={() => { setRemoveOpen(false); void unpublishNow() }}
            />
          )}
          {confirmOpen && githubStatus === 'in' && (
            <ConfirmDialog
              id="github"
              title={t('export.publish.confirm-title', { tag: releaseTag })}
              text={t('export.publish.confirm-text', { repo: selectedRepo })}
              confirm={t('export.publish.publish')}
              busy={false}
              error={null}
              onCancel={() => setConfirmOpen(false)}
              onConfirm={() => { setConfirmOpen(false); void publishNow() }}
            />
          )}
        </section>
      </div>
    </AlmanacFrame>
  )
}
