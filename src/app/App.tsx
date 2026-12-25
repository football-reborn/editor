// The app: renders the screen useNav reads from the address, applies the scroll rule after each move, and puts the cookie notice
// above every screen.
import { useEffect, useLayoutEffect } from 'react'

import { startCount } from './count.ts'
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
  useScrollRule()
  useEffect(() => { startCount() }, [])
  return (
    <div data-app-content="">
      <ConsentNotice />
      <div data-screen-root="">
        <ScreenView screen={screen} />
      </div>
    </div>
  )
}
