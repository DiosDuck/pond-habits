import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { meQueryKey } from '../auth/session.ts'
import { clearEntries, debugEnabled, readEntries } from './debugLog.ts'

// TEMPORARY probe for the blank page after "Back" in Firefox on Android.
// It shows the saved log on the screen. It appears only after "?debug" in the URL.
// The text is English only on purpose: it is not for users.
export function DebugPanel() {
  const queryClient = useQueryClient()
  const [enabled] = useState(() =>
    debugEnabled(window.location.search, localStorage),
  )
  const [entries, setEntries] = useState(() => readEntries(localStorage))
  const [open, setOpen] = useState(true)

  // The state of the "me" request: the login check shows nothing while it is pending.
  const meState = useSyncExternalStore(
    (onChange) => queryClient.getQueryCache().subscribe(onChange),
    () => queryClient.getQueryState(meQueryKey)?.status ?? 'none',
  )

  useEffect(() => {
    if (!enabled) return undefined
    const refresh = () => {
      setEntries(readEntries(localStorage))
    }
    window.addEventListener('debuglog', refresh)
    return () => {
      window.removeEventListener('debuglog', refresh)
    }
  }, [enabled])

  if (!enabled) return null

  return (
    <section className="bg-ink text-ground fixed inset-x-0 bottom-0 z-50 max-h-1/2 overflow-auto p-2 font-mono text-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">Debug log</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setOpen(!open)
            }}
            className="min-h-11 rounded border border-current/30 px-3"
          >
            {open ? 'Hide' : 'Show'}
          </button>
          <button
            type="button"
            onClick={() => {
              clearEntries(window, localStorage)
            }}
            className="min-h-11 rounded border border-current/30 px-3"
          >
            Clear
          </button>
        </div>
      </div>
      <p>
        path={window.location.pathname} history={window.history.length}{' '}
        <span>me: {meState}</span>
      </p>
      {open ? (
        <ol className="flex flex-col gap-1">
          {entries.map((entry, index) => (
            <li key={`${entry.time}-${String(index)}`}>
              <span>{entry.time.slice(11, 23)}</span>{' '}
              <span className="font-semibold">{entry.event}</span>{' '}
              <span>{entry.detail}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}
