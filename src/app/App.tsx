// The app: renders the screen useNav reads from the address and applies the scroll rule after each move.
import { useLayoutEffect } from 'react'

import { currentScreen, useNav } from './screens.ts'
import { openAtAnchor, restoreTo } from './scroll.ts'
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

export function App() {
  const screen = useNav(currentScreen)
  useScrollRule()
  return (
    <div data-app-content="">
      <div data-screen-root="">
        {screen.name === 'start' && <Start />}
      </div>
    </div>
  )
}
