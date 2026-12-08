// Firefox on Android: "Back" on the first screen of the installed app leaves the app and shows
// an empty page. Chromium closes the app window instead. A script cannot close the window,
// so the guard keeps the user on the page.
//
// How: the app owns two history entries for the first screen, "base" and "top". The user
// stands on "top". "Back" goes to "base"; then the guard adds a new "top" at once.
//
// When: at the first tap, not at page load (installBackGuardOnFirstTap, below). Firefox skips
// a history entry on Back when the user did not tap while that entry was current.

export const guardKey = 'pondBackGuard'

type GuardMark = 'base' | 'top'

// The guard is for one known problem: Firefox on Android, in the installed app only.
// A normal tab has its own history, and the "Back" there is fine.
export function needsBackGuard(
  userAgent: string,
  standalone: boolean,
): boolean {
  return (
    standalone &&
    userAgent.includes('Android') &&
    userAgent.includes('Firefox/')
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// Starts the guard. It returns a function that stops it.
export function installBackGuard(win: Window): () => void {
  const history = win.history

  // React Router saves its own state (key, idx) in each entry. Keep it, and add the mark.
  const withMark = (mark: GuardMark): Record<string, unknown> => {
    const current: unknown = history.state
    return { ...(isRecord(current) ? current : {}), [guardKey]: mark }
  }

  history.replaceState(withMark('base'), '')
  history.pushState(withMark('top'), '')

  const onPopState = (event: PopStateEvent) => {
    const state: unknown = event.state
    if (isRecord(state) && state[guardKey] === 'base') {
      history.pushState(withMark('top'), '')
    }
  }
  win.addEventListener('popstate', onPopState)

  return () => {
    win.removeEventListener('popstate', onPopState)
  }
}

// A real tap sends several of these events. Any one of them starts the guard.
const tapEvents = ['pointerup', 'touchend', 'click', 'keydown'] as const

// Firefox skips a history entry on Back when the user did not tap while that entry was current.
// So the guard must add its entry inside the first tap: the tap then lands on the first entry,
// and Back can return to it. A guard that starts at page load adds the entry before any tap, so
// the first entry never has a tap, and Back leaves the app.
//
// The listeners use the capture phase, so no page code can stop the event first.
// Starts the guard on the first tap. It returns a function that stops it.
export function installBackGuardOnFirstTap(win: Window): () => void {
  let stopGuard: (() => void) | undefined

  function removeListeners(): void {
    for (const type of tapEvents) win.removeEventListener(type, onTap, true)
  }

  function onTap(): void {
    removeListeners()
    stopGuard = installBackGuard(win)
  }

  for (const type of tapEvents) win.addEventListener(type, onTap, true)

  return () => {
    removeListeners()
    stopGuard?.()
  }
}
