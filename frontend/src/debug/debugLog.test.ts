import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  appendEntry,
  debugEnabled,
  logKey,
  maxEntries,
  readEntries,
  safePath,
  startDebugLog,
  type LogEntry,
} from './debugLog.ts'

// Temporary probe for the blank page after "Back" in Firefox on Android.
// The log stays on the device (localStorage). It holds event names and paths only.

const entry = (event: string, detail = ''): LogEntry => ({
  time: '2026-01-01T00:00:00.000Z',
  event,
  detail,
})

// A storage that always fails, like a blocked storage in private mode.
const brokenStorage = {
  getItem: () => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('blocked')
  },
  removeItem: () => {
    throw new Error('blocked')
  },
} as unknown as Storage

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
})

describe('debugEnabled', () => {
  it('is off with no flag and an empty storage', () => {
    expect(debugEnabled('', localStorage)).toBe(false)
    expect(debugEnabled('?other=1', localStorage)).toBe(false)
  })

  it('turns on with ?debug and stays on for later page views', () => {
    expect(debugEnabled('?debug', localStorage)).toBe(true)
    // The redirect from / to /login drops the query. The flag must survive.
    expect(debugEnabled('', localStorage)).toBe(true)
  })

  it('turns off and clears the saved flag with ?debug=off', () => {
    debugEnabled('?debug', localStorage)
    expect(debugEnabled('?debug=off', localStorage)).toBe(false)
    expect(debugEnabled('', localStorage)).toBe(false)
  })

  it('does not crash when the storage is blocked', () => {
    expect(debugEnabled('?debug', brokenStorage)).toBe(true)
    expect(debugEnabled('', brokenStorage)).toBe(false)
  })
})

describe('appendEntry', () => {
  it('adds the new entry at the end', () => {
    expect(appendEntry([entry('a')], entry('b')).map((e) => e.event)).toEqual([
      'a',
      'b',
    ])
  })

  it('keeps only the newest entries', () => {
    let entries: LogEntry[] = []
    for (let i = 0; i < maxEntries + 5; i++) {
      entries = appendEntry(entries, entry(`e${String(i)}`))
    }

    expect(entries).toHaveLength(maxEntries)
    expect(entries[0]?.event).toBe('e5')
    expect(entries.at(-1)?.event).toBe(`e${String(maxEntries + 4)}`)
  })
})

describe('safePath', () => {
  it('removes the query and the hash', () => {
    expect(safePath('/login?next=%2Fa@example.com#x')).toBe('/login')
  })

  it('keeps only the path of a full URL', () => {
    expect(safePath('https://example.com/set-password?token=abc')).toBe(
      '/set-password',
    )
  })
})

describe('readEntries', () => {
  it('gives an empty list when nothing is saved', () => {
    expect(readEntries(localStorage)).toEqual([])
  })

  it('gives an empty list when the saved text is not valid', () => {
    localStorage.setItem(logKey, '{not json')
    expect(readEntries(localStorage)).toEqual([])

    localStorage.setItem(logKey, '{"a":1}')
    expect(readEntries(localStorage)).toEqual([])
  })

  it('gives an empty list when the storage is blocked', () => {
    expect(readEntries(brokenStorage)).toEqual([])
  })
})

describe('startDebugLog', () => {
  it('writes a start entry with the path, the history length and the visibility', () => {
    const stop = startDebugLog(window, localStorage)
    const [first] = readEntries(localStorage)
    stop()

    expect(first?.event).toBe('start')
    expect(first?.detail).toContain('path=/')
    expect(first?.detail).toContain(`history=${String(window.history.length)}`)
    expect(first?.detail).toContain('visibility=')
  })

  it('logs pageshow with the persisted flag (back/forward cache)', () => {
    const stop = startDebugLog(window, localStorage)
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    )
    stop()

    const last = readEntries(localStorage).at(-1)
    expect(last?.event).toBe('pageshow')
    expect(last?.detail).toContain('persisted=true')
  })

  it('logs pagehide, visibilitychange and popstate', () => {
    const stop = startDebugLog(window, localStorage)
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: false }),
    )
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new PopStateEvent('popstate'))
    stop()

    const events = readEntries(localStorage).map((e) => e.event)
    expect(events).toEqual([
      'start',
      'pagehide',
      'visibilitychange',
      'popstate',
    ])
  })

  it('logs an error and removes an email from its text', () => {
    const stop = startDebugLog(window, localStorage)
    window.dispatchEvent(
      new ErrorEvent('error', { message: 'Failed for jane@example.com' }),
    )
    stop()

    const last = readEntries(localStorage).at(-1)
    expect(last?.event).toBe('error')
    expect(last?.detail).toContain('Failed for [email]')
    expect(last?.detail).not.toContain('jane@example.com')
  })

  it('logs an unhandled promise rejection', () => {
    const stop = startDebugLog(window, localStorage)
    const event = new Event('unhandledrejection')
    Object.assign(event, { reason: new Error('boom') })
    window.dispatchEvent(event)
    stop()

    const last = readEntries(localStorage).at(-1)
    expect(last?.event).toBe('unhandledrejection')
    expect(last?.detail).toContain('boom')
  })

  it('keeps the entries of an earlier page view (the page went blank and reopened)', () => {
    startDebugLog(window, localStorage)()
    startDebugLog(window, localStorage)()

    const events = readEntries(localStorage).map((e) => e.event)
    expect(events).toEqual(['start', 'start'])
  })

  it('tells the panel about each new entry', () => {
    let calls = 0
    const listener = () => {
      calls += 1
    }
    window.addEventListener('debuglog', listener)
    const stop = startDebugLog(window, localStorage)
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: false }),
    )
    stop()
    window.removeEventListener('debuglog', listener)

    expect(calls).toBe(2)
  })

  it('stops logging after the stop function', () => {
    const stop = startDebugLog(window, localStorage)
    stop()
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: false }),
    )

    expect(readEntries(localStorage).map((e) => e.event)).toEqual(['start'])
  })
})
