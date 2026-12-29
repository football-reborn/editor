// The app: renders the screen useNav reads from the address, applies the scroll rule after each move, places the focus and the
// document title for the screen, and puts the cookie notice above every screen.
import { useEffect, useLayoutEffect, useRef } from 'react'

import { startCount } from './count.ts'
import { placeDocumentTitle, placeFocus, recordStoredName } from './place.ts'
import { currentScreen, useNav, type Screen } from './screens.ts'
import { openAtAnchor, restoreTo } from './scroll.ts'
import { ConsentNotice } from '../components/ConsentNotice.tsx'
import { Clubs } from '../screens/Clubs.tsx'
import { Check } from '../screens/Check.tsx'
import { Export } from '../screens/Export.tsx'
import { Manifest } from '../screens/Manifest.tsx'
import { Nations } from '../screens/Nations.tsx'
import { Open } from '../screens/Open.tsx'
import { People } from '../screens/People.tsx'
import { Start } from '../screens/Start.tsx'
import { useAlmanacs } from '../stores/almanacs.ts'

/** the scroll after each move of the navigation: a screen opened at its anchor (the push or the reset already put the window at the
 *  top), Back at the place it was left. */
function useScrollRule() {
  const move = useNav((n) => n.move)
  useLayoutEffect(() => {
    if (move.n === 0) return
    if (move.back) restoreTo(move.y)
    else openAtAnchor()
  }, [move])
}

function ScreenView({ screen }: { screen: Screen }) {
  if (screen.name === 'start') return <Start />
  if (screen.name === 'open') return <Open />
  if (screen.name === 'almanac') {
    if (screen.tab === 'people') return <People />
    if (screen.tab === 'clubs') return <Clubs />
    if (screen.tab === 'nations') return <Nations />
    if (screen.tab === 'almanac') return <Manifest />
    if (screen.tab === 'check') return <Check />
    return <Export />
  }
  if (screen.name === 'record' && screen.tab === 'people') return <People />
  if (screen.name === 'record' && screen.tab === 'clubs') return <Clubs />
  if (screen.name === 'record' && screen.tab === 'nations') return <Nations />
  return null
}

export function App() {
  const screen = useNav(currentScreen)
  const move = useNav((n) => n.move)
  const bankKey = screen.name === 'almanac' || screen.name === 'record' ? screen.key : null
  const bankName = useAlmanacs((s) => (bankKey !== null && s.openKey === bankKey ? s.openInfo?.name ?? null : null))
  const storedRecordName = useAlmanacs((s) => (
    screen.name === 'record' && s.openKey === screen.key ? recordStoredName(screen, s.openHeads) : null
  ))
  const previous = useRef<Screen | null>(null)
  const lastMove = useRef(0)
  const cancelPlace = useRef<() => void>(() => {})
  useScrollRule()
  useEffect(() => { startCount() }, [])
  useEffect(() => placeDocumentTitle(screen, bankName, storedRecordName), [screen, bankName, storedRecordName])
  useEffect(() => {
    if (move.n === 0) {
      previous.current = screen
      return
    }
    if (lastMove.current === move.n) return
    lastMove.current = move.n
    const prev = previous.current
    previous.current = screen
    cancelPlace.current()
    cancelPlace.current = placeFocus(screen, prev, move)
  }, [move, screen])
  useEffect(() => () => cancelPlace.current(), [])
  return (
    <div data-app-content="">
      <ConsentNotice />
      <div data-screen-root="">
        <ScreenView screen={screen} />
      </div>
    </div>
  )
}
