import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { guardKey, installBackGuardOnFirstTap } from './backGuard.ts'

// Firefox skips a history entry on Back when the user did not tap while that entry was current.
// With the guard at page load, the user taps on the entry that the guard added, so the first
// entry never has a tap. Back skips it and leaves the app (debug log: history=2, no popstate,
// pagehide). So the guard adds its entry inside the first tap: the tap then lands on the
// first entry. These tests cover the timing. Only a real Firefox on Android shows the effect.

// A real tap sends several events. Any one of them starts the guard.
const tapEvents = ['pointerup', 'touchend', 'click', 'keydown']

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

function guardState(): unknown {
  return (window.history.state as Record<string, unknown> | null)?.[guardKey]
}

describe('installBackGuardOnFirstTap', () => {
  let stop: (() => void) | undefined

  beforeEach(() => {
    window.history.replaceState({ usr: null, key: 'k1', idx: 0 }, '', '/login')
    stop = undefined
  })

  afterEach(() => {
    stop?.()
  })

  it('adds no history entry before the first tap', () => {
    const before = window.history.length

    stop = installBackGuardOnFirstTap(window)

    expect(window.history.length).toBe(before)
    expect(guardState()).toBeUndefined()
  })

  it.each(tapEvents)('adds the entry inside the first %s event', (type) => {
    const before = window.history.length
    stop = installBackGuardOnFirstTap(window)

    // Synchronous: the entry must exist when the event handler ends. Firefox counts
    // the tap only during the event.
    window.dispatchEvent(new Event(type))

    expect(window.history.length).toBe(before + 1)
    expect(guardState()).toBe('top')
    expect(window.location.pathname).toBe('/login')
  })

  it('adds the entry once, not for each event of the tap and each later tap', () => {
    const before = window.history.length
    stop = installBackGuardOnFirstTap(window)

    for (const type of [...tapEvents, ...tapEvents]) {
      window.dispatchEvent(new Event(type))
    }

    expect(window.history.length).toBe(before + 1)
  })

  it('keeps the user on the page for Back after the tap', async () => {
    stop = installBackGuardOnFirstTap(window)
    window.dispatchEvent(new Event('pointerup'))

    await goBack()

    expect(window.location.pathname).toBe('/login')
    // The guard added a new top entry. Without it, the state would be "base".
    expect(guardState()).toBe('top')
  })

  it('does nothing when it stops before the first tap', () => {
    const before = window.history.length
    const stopGuard = installBackGuardOnFirstTap(window)
    stopGuard()

    window.dispatchEvent(new Event('pointerup'))

    expect(window.history.length).toBe(before)
  })

  it('stops the guard when it stops after the tap', async () => {
    const stopGuard = installBackGuardOnFirstTap(window)
    window.dispatchEvent(new Event('pointerup'))
    stopGuard()

    await goBack()

    expect(guardState()).toBe('base')
  })
})
