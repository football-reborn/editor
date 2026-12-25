// Export: the Export tab of an open DNA bank: when it was last exported, Play it, the repository zip and game file downloads,
// and the three publishing steps from the authors' guide.
import { useEffect, useRef, useState } from 'react'

import { countExport } from '../app/count.ts'
import { playInWindow, type PlaySession, type PlaySnapshot } from '../app/play.ts'
import { addressOf, currentScreen, useNav } from '../app/screens.ts'
import { OutLink } from '../components/OutLink.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { formatCount, formatDateTime, t } from '../i18n/t.ts'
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

  const [checkRunning, setCheckRunning] = useState(false)
  const [checkProgress, setCheckProgress] = useState<Progress | null>(null)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'zip' | 'build' | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState<{ text: string; check: boolean } | null>(null)
  const [play, setPlay] = useState<PlaySnapshot | null>(null)
  const [playProgress, setPlayProgress] = useState<Progress | null>(null)
  const [playError, setPlayError] = useState<string | null>(null)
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="t-note m-0 min-w-0 flex-1 text-muted">{t('export.zip-hint')}</p>
            <button
              type="button" className="btn" data-testid="btn-export-zip"
              disabled={busy !== null || !known} onClick={() => { void exportZip() }}
            >{t('export.zip')}</button>
          </div>
          {hasProblems && (
            <p className="t-note m-0 text-warning" data-testid="export-zip-no-build">{t('export.zip-no-build')}</p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="t-note m-0 min-w-0 flex-1 text-muted">{t('export.build-hint')}</p>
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

        <section className="panel flex flex-col gap-2" data-testid="export-publish">
          <h2 className="t-label m-0 text-muted">{t('export.publish')}</h2>
          <ol className="m-0 flex list-decimal flex-col gap-2 pl-5">
            <li>
              {t('export.publish.step1')}{' '}
              <OutLink href={NEW_REPO_URL} id="link-github-new">{t('export.publish.new')}</OutLink>
            </li>
            <li>{t('export.publish.step2')}</li>
            <li>{t('export.publish.step3')}</li>
          </ol>
          <p className="t-note m-0 text-muted" data-testid="export-publish-large">{t('export.publish.large')}</p>
        </section>
      </div>
    </AlmanacFrame>
  )
}
