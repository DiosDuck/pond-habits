import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { guardKey, installBackGuard, needsBackGuard } from './backGuard.ts'

// Firefox on Android: "Back" on the first screen of the installed app leaves the app and shows
// an empty page (the debug log showed pagehide, no popstate, history=1). The guard keeps the
// user on the page. Chromium closes the app window by itself, so it gets no guard.

const firefoxAndroid =
  'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0'
const firefoxDesktop =
  'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'
const chromeAndroid =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

describe('needsBackGuard', () => {
  it('is on for the installed app in Firefox on Android', () => {
    expect(needsBackGuard(firefoxAndroid, true)).toBe(true)
  })

  it('is off in a normal Firefox tab on Android (the tab has its own history)', () => {
    expect(needsBackGuard(firefoxAndroid, false)).toBe(false)
  })

  it('is off in Chromium on Android (Back closes the app window)', () => {
    expect(needsBackGuard(chromeAndroid, true)).toBe(false)
  })

  it('is off in Firefox on a desktop', () => {
    expect(needsBackGuard(firefoxDesktop, true)).toBe(false)
  })
})

// The guard uses the real History API of jsdom. A "Back" is asynchronous:
// the guard listener is added first, so it runs before the listener of this helper.
async function goBack(): Promise<void> {
  const done = new Promise<void>((resolve) => {
    window.addEventListener(
      'popstate',
      () => {
        resolve()
      },
      { once: true },
    )
  })
  window.history.back()
  await done
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function guardState(): unknown {
  return (window.history.state as Record<string, unknown> | null)?.[guardKey]
}

describe('installBackGuard', () => {
  let stop: (() => void) | undefined

  beforeEach(() => {
    // The router saves its own state (key, idx) in each entry. The guard must keep it.
    window.history.replaceState({ usr: null, key: 'k1', idx: 0 }, '', '/login')
    stop = undefined
  })

  afterEach(() => {
    stop?.()
  })

  it('adds one history entry for the same URL', () => {
    const before = window.history.length

    stop = installBackGuard(window)

    expect(window.history.length).toBe(before + 1)
    expect(window.location.pathname).toBe('/login')
  })

  it('keeps the state that the router saved', () => {
    stop = installBackGuard(window)

    expect(window.history.state).toMatchObject({ key: 'k1', idx: 0 })
    expect(guardState()).toBe('top')
  })

  it('keeps the user on the page when Back reaches the first entry', async () => {
    stop = installBackGuard(window)
    const length = window.history.length

    await goBack()

    expect(window.location.pathname).toBe('/login')
    // The guard added a new top entry. Without it, the state would be "base".
    expect(guardState()).toBe('top')
    expect(window.history.length).toBe(length)
  })

  it('keeps the user on the page for each Back, not only the first', async () => {
    stop = installBackGuard(window)

    await goBack()
    await goBack()

    expect(window.location.pathname).toBe('/login')
    expect(guardState()).toBe('top')
  })

  it('does not change Back between two pages of the app', async () => {
    stop = installBackGuard(window)
    window.history.pushState({ key: 'k2', idx: 1 }, '', '/settings')

    await goBack()

    expect(window.location.pathname).toBe('/login')
    // The "Forward" entry must still exist. A wrong extra push would remove it.
    window.history.forward()
    await wait(50)
    expect(window.location.pathname).toBe('/settings')
  })

  it('does nothing after the stop function', async () => {
    const stopGuard = installBackGuard(window)
    stopGuard()

    await goBack()

    expect(guardState()).toBe('base')
  })
})
