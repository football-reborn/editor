# Third-party material

The [MIT licence](LICENSE) covers the project's own code and drawings. The material below belongs to others and keeps its licence.

## Format library

| Material | Where | Licence and attribution |
|---|---|---|
| Open Football Almanac, the format's schemas, validator and canonical writer | Vendored in `vendor/open-football-almanac` | MIT, Copyright (c) 2026 football-reborn |

## Fonts

All are under the [SIL Open Font License 1.1](https://openfontlicense.org). The files are in `src/styles/fonts/`, each family with its licence in `<Family>-OFL.txt`, which must travel with the fonts. The build shows them on its Licences page.

| Family | Copyright |
|---|---|
| Saira | Google Inc. |
| IBM Plex Mono | Copyright 2017 IBM Corp. |
| Noto Sans Symbols 2, a subset of three characters | Copyright 2017 Google Inc. |

## Packages in the build

Their code is in the built editor. `build-tools/licences.ts` writes the full notices into the Licences page at each build.

| Package | Licence | Copyright |
|---|---|---|
| react, react-dom, scheduler | MIT | Meta Platforms, Inc. and affiliates |
| zustand | MIT | 2019 Paul Henschel |
| fflate | MIT | 2026 Arjun Barrett |
| vite (the helpers it adds to a build) | MIT | 2019-present VoidZero Inc. and Vite contributors |
| tailwindcss (the styles it writes) | MIT | Tailwind Labs, Inc. |

## Development tools

The other packages of `package-lock.json` are used to build and test, and are not in the built editor. Each carries its licence in its folder under `node_modules`.
