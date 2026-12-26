# Football Reborn Editor

An editor for Open Football Almanac files that runs wholly in the browser, online at [editor.footballreborn.com](https://editor.footballreborn.com). It keeps almanacs in IndexedDB, edits people, clubs, national teams and the manifest, checks them against the format, and exports the repository zip or the game file.

## Run, test and build

```sh
npm install
npm run dev
npm test
npm run build
npm run preview
npm run test:e2e
npm run test:play
npm run test:shelf
npm run shots -- <folder>
```

`npm test` runs the unit tests and the vendored library check. `npm run test:e2e` builds the site and runs the browser tests against the preview server; the full-size almanac test runs only when `LARGE_ALMANAC` names a folder. `npm run test:play` builds into `dist-play/` and runs the Play handshake tests. `npm run test:shelf` builds the site and runs the shelf tests in Chromium, Firefox and WebKit against the real addresses through a local stand-in proxy. `npm run shots -- <folder>` saves screenshots of the main screens at the three sizes into that folder.

## Publishing to GitHub

`.env.production` names the GitHub App of editor.footballreborn.com in `VITE_GITHUB_CLIENT_ID` and `VITE_GITHUB_APP_SLUG`; a copy hosted elsewhere sets its own. They enable sign-in on the Export tab: the client id starts GitHub's PKCE web login, and the slug opens the app's installation page. When either is empty, the Export tab keeps only the manual steps. The website's `https://www.footballreborn.com/github/token` exchanges the authorization code and PKCE verifier for a short-lived token and its expiry, and `https://www.footballreborn.com/github/revoke` revokes that token on sign out; the editor keeps the token only in sessionStorage.

## Contributing

Run `npm test` and `npm run build` before a pull request, and the browser tests when you change a screen. Every visible text is a key of `src/i18n/en.ts`, read with the game's `t()`. Update the format library with `npm run vendor -- <library folder> <commit>` and verify the copy with `npm run vendor:check`.

## From the game

These folders and files come from Football Reborn; keep the names, so they can become a shared package:

- `src/styles/`: `base.css`, `card.css`, `controls.css`, `index.css`, `market.css`, `marks.css`, `pages.css`, `sheets.css`, `tactics.css`, and `fonts/`
- `src/components/`: `ClubShirt.tsx`, `ConfirmDialog.tsx`, `Crest.tsx`, `crest.ts`, `EmptyState.tsx`, `ErrorPanel.tsx`, `FilterFold.tsx`, `Icon.tsx`, `OutLink.tsx`, `Pitch.tsx`, `Radar.tsx`, `RoleShirt.tsx`, `ScreenFrame.tsx`, `SliderControl.tsx`, `Spinner.tsx`, `Stars.tsx`, `TabBar.tsx`, `useWide.ts`, `useWindow.ts`
- `src/i18n/`: `countries.ts`, `en.ts`, `lang.ts`, `t.ts`
- `src/app/`: `App.tsx`, `filters.ts`, `publisher.ts`, `screens.ts`, `scroll.ts`
- `build-tools/`: `build-info.ts`, `licences.ts`, `origins.ts`, `public-pages.ts`

## Security

Almanacs live in IndexedDB and are uploaded only when the user publishes them to GitHub. Play it hands the built file to the game's page in the same browser. The other network requests are the optional GitHub search and download to `api.github.com` and `raw.githubusercontent.com`, GitHub publishing to `api.github.com`, the sign-in exchange and revocation at `www.footballreborn.com/github/token` and `www.footballreborn.com/github/revoke`, and, only on `editor.footballreborn.com` and only after Accept all, the anonymous count to `www.footballreborn.com/count`: one report a calendar day when the editor is opened and one for each exported DNA bank. It carries no identifier, IP, user agent or bank name, and a local build or a fork sends nothing.
Opened files are untrusted: no script from a file runs, malformed values never crash a page, and the build runs under a strict Content-Security-Policy.

`/shelf.html` is a second page with no interface that the game at `https://play.footballreborn.com` frames to list the almanacs this browser keeps and to ask for one of them, built. Only `https://play.footballreborn.com` may frame it, and it only reads IndexedDB, never writes. Safari's engine gives a framed page an IndexedDB of its own, so the list is empty there. The messages between the page and the game are at the top of `src/shelf/shelf.ts`.

## Licence

MIT. See [LICENSE](LICENSE). Third-party material is listed in [THIRD_PARTY.md](THIRD_PARTY.md).
