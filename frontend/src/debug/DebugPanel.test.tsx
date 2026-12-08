import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { meQueryKey } from '../auth/session.ts'
import { DebugPanel } from './DebugPanel.tsx'
import { logKey, startDebugLog } from './debugLog.ts'

// Temporary probe for the blank page after "Back" in Firefox on Android.
// The panel shows the saved log on the screen of the phone.

function renderPanel(queryClient = new QueryClient()) {
  return render(
    <QueryClientProvider client={queryClient}>
      <DebugPanel />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('DebugPanel', () => {
  it('shows nothing and does not turn on without the flag', () => {
    const { container } = renderPanel()

    expect(container).toBeEmptyDOMElement()
    expect(localStorage.getItem(logKey)).toBeNull()
  })

  it('shows the heading when the URL has ?debug, and keeps the flag', () => {
    window.history.replaceState(null, '', '/?debug')
    const first = renderPanel()
    expect(screen.getByRole('heading', { name: 'Debug log' })).toBeVisible()
    first.unmount()

    // The next page view has no query, but the flag stays.
    window.history.replaceState(null, '', '/login')
    renderPanel()
    expect(screen.getByRole('heading', { name: 'Debug log' })).toBeVisible()
  })

  it('shows the entries that an earlier page view saved', () => {
    startDebugLog(window, localStorage)()
    window.history.replaceState(null, '', '/?debug')
    renderPanel()

    expect(screen.getByRole('heading', { name: 'Debug log' })).toBeVisible()
    expect(screen.getByText(/^start$/)).toBeVisible()
  })

  it('shows a new entry at once', async () => {
    window.history.replaceState(null, '', '/?debug')
    const stop = startDebugLog(window, localStorage)
    renderPanel()
    expect(screen.getByRole('heading', { name: 'Debug log' })).toBeVisible()

    act(() => {
      window.dispatchEvent(
        new PageTransitionEvent('pageshow', { persisted: true }),
      )
    })

    expect(await screen.findByText(/persisted=true/)).toBeVisible()
    stop()
  })

  it('shows "me: none" when the user request did not start', () => {
    window.history.replaceState(null, '', '/?debug')
    renderPanel()

    expect(screen.getByText(/me: none/)).toBeVisible()
  })

  it('shows "me: success" when the user is loaded', () => {
    window.history.replaceState(null, '', '/?debug')
    const queryClient = new QueryClient()
    queryClient.setQueryData(meQueryKey, { id: 'x' })
    renderPanel(queryClient)

    expect(screen.getByText(/me: success/)).toBeVisible()
  })

  it('clears the log with the "Clear" button', () => {
    window.history.replaceState(null, '', '/?debug')
    startDebugLog(window, localStorage)()
    renderPanel()
    expect(screen.getByText(/^start$/)).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))

    expect(screen.queryByText(/^start$/)).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(logKey) ?? '[]')).toEqual([])
  })
})
