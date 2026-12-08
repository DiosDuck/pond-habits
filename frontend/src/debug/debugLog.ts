// TEMPORARY probe for the blank page after "Back" in Firefox on Android.
// Remove this folder when the cause is known.
//
// The log stays on the device (localStorage). It holds event names, paths and numbers.
// It never holds a query string, a token or an email address.

export interface LogEntry {
  time: string
  event: string
  detail: string
}

export const logKey = 'debug-log'
const flagKey = 'debug-flag'
export const maxEntries = 200
const maxTextLength = 200

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi

// "?debug" turns the log on and the device remembers it, because the redirect
// from / to /login drops the query. "?debug=off" turns it off.
export function debugEnabled(search: string, storage: Storage): boolean {
  const params = new URLSearchParams(search)
  const flag = params.get('debug')
  try {
    if (flag === 'off') {
      storage.removeItem(flagKey)
      return false
    }
    if (flag !== null) {
      storage.setItem(flagKey, '1')
      return true
    }
    return storage.getItem(flagKey) === '1'
  } catch {
    // Blocked storage: the flag works for this page view only.
    return flag !== null && flag !== 'off'
  }
}

export function appendEntry(entries: LogEntry[], entry: LogEntry): LogEntry[] {
  return [...entries, entry].slice(-maxEntries)
}

// Only the path: the query and the hash can hold a token or an email address.
export function safePath(url: string): string {
  try {
    return new URL(url, 'http://localhost').pathname
  } catch {
    return url.split(/[?#]/)[0] ?? ''
  }
}

function cleanText(text: string): string {
  return text.replace(EMAIL, '[email]').slice(0, maxTextLength)
}

function isEntry(value: unknown): value is LogEntry {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item['time'] === 'string' &&
    typeof item['event'] === 'string' &&
    typeof item['detail'] === 'string'
  )
}

export function readEntries(storage: Storage): LogEntry[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(logKey) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isEntry) : []
  } catch {
    return []
  }
}

function saveEntries(win: Window, storage: Storage, entries: LogEntry[]): void {
  try {
    storage.setItem(logKey, JSON.stringify(entries))
  } catch {
    // Full or blocked storage: the probe is only a helper, so it stays quiet.
  }
  // The panel listens to this event.
  win.dispatchEvent(new Event('debuglog'))
}

export function clearEntries(win: Window, storage: Storage): void {
  saveEntries(win, storage, [])
}

function record(
  win: Window,
  storage: Storage,
  event: string,
  detail: string,
): void {
  const entry: LogEntry = {
    time: new Date().toISOString(),
    event,
    detail: cleanText(detail),
  }
  saveEntries(win, storage, appendEntry(readEntries(storage), entry))
}

function where(win: Window): string {
  return `path=${safePath(win.location.href)} history=${String(win.history.length)}`
}

// Starts the log. It returns a function that stops it.
export function startDebugLog(win: Window, storage: Storage): () => void {
  const doc = win.document
  const controller =
    'serviceWorker' in win.navigator
      ? String(win.navigator.serviceWorker.controller !== null)
      : 'n/a'
  const standalone =
    typeof win.matchMedia === 'function'
      ? String(win.matchMedia('(display-mode: standalone)').matches)
      : 'n/a'

  record(
    win,
    storage,
    'start',
    `${where(win)} visibility=${doc.visibilityState} standalone=${standalone} sw=${controller}`,
  )

  const onPageShow = (event: PageTransitionEvent) => {
    record(
      win,
      storage,
      'pageshow',
      `persisted=${String(event.persisted)} ${where(win)}`,
    )
  }
  const onPageHide = (event: PageTransitionEvent) => {
    record(
      win,
      storage,
      'pagehide',
      `persisted=${String(event.persisted)} ${where(win)}`,
    )
  }
  const onVisibility = () => {
    record(
      win,
      storage,
      'visibilitychange',
      `visibility=${doc.visibilityState}`,
    )
  }
  const onPopState = () => {
    record(win, storage, 'popstate', where(win))
  }
  const onError = (event: ErrorEvent) => {
    record(win, storage, 'error', event.message)
  }
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason
    record(
      win,
      storage,
      'unhandledrejection',
      reason instanceof Error ? reason.message : String(reason),
    )
  }

  win.addEventListener('pageshow', onPageShow)
  win.addEventListener('pagehide', onPageHide)
  doc.addEventListener('visibilitychange', onVisibility)
  win.addEventListener('popstate', onPopState)
  win.addEventListener('error', onError)
  win.addEventListener('unhandledrejection', onRejection)

  return () => {
    win.removeEventListener('pageshow', onPageShow)
    win.removeEventListener('pagehide', onPageHide)
    doc.removeEventListener('visibilitychange', onVisibility)
    win.removeEventListener('popstate', onPopState)
    win.removeEventListener('error', onError)
    win.removeEventListener('unhandledrejection', onRejection)
  }
}
