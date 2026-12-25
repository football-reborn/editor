// Start: the editor's first screen, holding the wordmark and the footer.
import wordmark from '../assets/marks/game-wordmark.svg'
import { GAME_BUILD, GAME_URL, GAME_VERSION, LICENCES_URL } from '../app/publisher.ts'
import { OutLink } from '../components/OutLink.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { t } from '../i18n/t.ts'

/** the version and build, the build's commit and date as Vite wrote them in. */
export const versionText = (): string =>
  GAME_BUILD.commit
    ? t('start.version', { version: GAME_VERSION, commit: GAME_BUILD.commit, date: GAME_BUILD.date })
    : t('start.version-only', { version: GAME_VERSION })

/** the links that leave the editor and the version, the last thing on the page. */
function StartFooter() {
  return (
    <footer className="start-footer" data-testid="start-footer">
      <nav aria-label={t('start.footer-links')} className="flex min-w-0 flex-1 flex-wrap">
        {GAME_URL !== '' && <OutLink href={GAME_URL} id="link-game">{t('start.game')}</OutLink>}
        <OutLink href={LICENCES_URL} id="link-licences">{t('start.licences')}</OutLink>
      </nav>
      <p className="t-note m-0 text-muted" data-testid="start-version">{versionText()}</p>
    </footer>
  )
}

export function Start() {
  return (
    <ScreenFrame name="start" fill below={<StartFooter />}>
      <div className="flex flex-1 flex-col justify-center gap-8">
        <h1 className="m-0">
          <img src={wordmark} alt={t('app.title')} className="block h-auto w-full max-w-[360px]" />
        </h1>
      </div>
    </ScreenFrame>
  )
}
