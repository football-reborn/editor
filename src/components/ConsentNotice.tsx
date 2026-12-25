// ConsentNotice: the modal cookie notice the editor shares with the website and the game. It opens when there is no choice or when
// Start's footer asks for the settings, cannot be closed by Escape or a tap outside, keeps its head and keys in view and returns
// focus to the footer key when it was opened from there.
import { useEffect, useRef } from 'react'

import wordmark from '../assets/marks/game-wordmark.svg'
import { ONLINE, useConsent, type ConsentChoice } from '../app/consent.ts'
import { t } from '../i18n/t.ts'
import { OutLink } from './OutLink.tsx'

const PRIVACY_URL = 'https://www.footballreborn.com/privacy/'
const COOKIES_URL = 'https://www.footballreborn.com/cookies/'

function ConsentRow({ name, state, text, quiet = false }: { name: string; state: string; text: string; quiet?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{name}</span>
        <span className={`tag t-label${quiet ? ' tag-quiet' : ''}`}>{state}</span>
      </div>
      <p className="t-note m-0 text-muted">{text}</p>
    </div>
  )
}

function ConsentDialog({ choice, onChoose }: { choice: ConsentChoice | null; onChoose: (value: ConsentChoice) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (dialog && !dialog.open) dialog.showModal()
    dialog?.focus()
    return () => {
      if (dialog?.open) dialog.close()
      if (previous && previous.isConnected && previous !== document.body) previous.focus()
    }
  }, [])

  return (
    <dialog
      ref={dialogRef} tabIndex={-1} aria-labelledby="consent-title" aria-describedby="consent-text"
      className="m-auto w-[calc(100vw_-_24px)] max-w-[640px] max-h-[calc(100dvh_-_24px)] overflow-hidden border border-line bg-surface p-0 text-text [&::backdrop]:bg-[rgba(0,0,0,0.75)]"
      data-testid="consent-notice" onCancel={(e) => { e.preventDefault() }}
      // a browser may close a dialog at a second Escape or Back: it opens again until a key is pressed
      onClose={(e) => { if (useConsent.getState().open && e.currentTarget.isConnected) e.currentTarget.showModal() }}
    >
      <div className="flex max-h-[calc(100dvh_-_26px)] flex-col">
        <div className="flex shrink-0 flex-col gap-2 px-4 pt-4 pb-2">
          <img src={wordmark} alt={t('app.title')} className="block h-7 w-auto self-start" />
          <h2 id="consent-title" className="t-heading m-0">{t('consent.title')}</h2>
          <p id="consent-text" className="m-0 text-muted">{t('consent.text')}</p>
          {choice !== null && (
            <p className="t-data m-0 text-accent" data-testid="consent-state">
              {t(choice === 'all' ? 'consent.state.on' : 'consent.state.off')}
            </p>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2">
          <div className="flex flex-col gap-3">
            <ConsentRow name={t('consent.technical')} state={t('consent.always-on')} text={t('consent.technical-text')} />
            <ConsentRow name={t('consent.analytics')} state={t('consent.optional')} text={t('consent.analytics-text')} quiet />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <OutLink href={PRIVACY_URL} id="link-consent-privacy">{t('consent.privacy')}</OutLink>
            <OutLink href={COOKIES_URL} id="link-consent-cookies">{t('consent.cookies')}</OutLink>
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 px-4 pt-2 pb-4">
          <button
            type="button" className="btn h-16 w-full min-w-0" data-testid="btn-consent-technical"
            onClick={() => onChoose('technical')}
          >{t('consent.technical-key')}</button>
          <button
            type="button" className="btn btn-primary h-16 w-full min-w-0" data-testid="btn-consent-all"
            onClick={() => onChoose('all')}
          >{t('consent.all-key')}</button>
        </div>
      </div>
    </dialog>
  )
}

export function ConsentNotice() {
  const open = useConsent((s) => s.open)
  const choice = useConsent((s) => s.choice)
  const choose = useConsent((s) => s.choose)
  if (!ONLINE || !open) return null
  return <ConsentDialog choice={choice} onChoose={choose} />
}
