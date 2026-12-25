// The editor's English copy: every string a screen shows, keyed by screen or domain. Keys ending in `.one` and `.other` are the
// two forms t() picks by the `count` parameter.
export const en = {
  'app.title': 'Football Reborn',
  'app.back': 'Back',
  'app.cancel': 'Cancel',

  // the tabs of an almanac
  'tab.people': 'People',
  'tab.clubs': 'Clubs',
  'tab.nations': 'Nations',
  'tab.almanac': 'Almanac',
  'tab.check': 'Check',
  'tab.export': 'Export',

  // Start and its footer
  'start.game': 'The game',
  'start.licences': 'Licences',
  'start.footer-links': 'Footer links',
  'start.version': 'Version {version} · Build {commit}, {date}',
  'start.version-only': 'Version {version}',

  // errors that have no copy of their own
  'fault.unknown': 'Something went wrong.',
} as const

/** A key of the catalogue. */
export type Key = keyof typeof en
