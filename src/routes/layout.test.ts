// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRawSnippet } from 'svelte'
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte'

const { sseSubscriptions } = vi.hoisted(() => ({
  sseSubscriptions: [] as Array<
    Record<string, (event: { data: string }) => void>
  >,
}))

vi.mock('#lib/stores/sseClient.js', () => ({
  onSSEEvents: (
    handlers: Record<string, (event: { data: string }) => void>,
  ) => {
    sseSubscriptions.push(handlers)
    return () => {
      const index = sseSubscriptions.indexOf(handlers)
      if (index >= 0) sseSubscriptions.splice(index, 1)
    }
  },
}))

vi.mock('#lib/stores/theme.svelte.js', () => ({
  themeStore: {
    current: 'system',
    cycle: vi.fn(),
  },
}))

import Layout from './+layout.svelte'
import { metricStore } from '#lib/stores/metrics.svelte.js'
import { traceStore } from '#lib/stores/traces.svelte.js'

const emptySnippet = createRawSnippet(() => ({
  render: () => '<span>Layout child</span>',
}))

function emitSSE(event: string, data: string) {
  for (const handlers of sseSubscriptions) {
    handlers[event]?.({ data })
  }
}

function emitSignalState({
  traces = '[]',
  logs = '0',
  metrics = '0',
}: {
  traces?: string
  logs?: string
  metrics?: string
} = {}) {
  emitSSE('traces', traces)
  emitSSE('logs-count', logs)
  emitSSE('metrics-count', metrics)
  emitSSE('metrics-snapshot', JSON.stringify({ metrics: [] }))
}

function stubFetch(telemetryResponse = new Response('{}', { status: 200 })) {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(
      url === '/api/telemetry' ? telemetryResponse : new Response('{}'),
    ),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('application layout', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    sseSubscriptions.length = 0
    vi.stubGlobal('EventSource', class {})
  })

  it('places the clear action beside Documentation and confirms before clearing', async () => {
    const confirmMock = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fetchMock = stubFetch()

    render(Layout, { children: emptySnippet })
    await waitFor(() => expect(sseSubscriptions).toHaveLength(2))
    emitSignalState({
      traces: JSON.stringify([{ traceId: 'trace-1' }]),
      logs: '2',
      metrics: '3',
    })

    const docsLink = screen.getByRole('link', { name: 'Documentation' })
    const clearButton = screen.getByRole('button', {
      name: 'Clear All Data',
    })
    expect(docsLink.parentElement).toContainElement(clearButton)
    expect(
      clearButton.compareDocumentPosition(docsLink) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(clearButton).toHaveClass('clear-data-button')

    await fireEvent.click(clearButton)

    expect(confirmMock).toHaveBeenCalledWith(
      'Clear all traces, logs, and metrics? This cannot be undone.',
    )
    expect(fetchMock).toHaveBeenCalledWith('/api/telemetry', {
      method: 'DELETE',
    })
    await waitFor(() => {
      expect(traceStore.traces).toEqual([])
      expect(traceStore.logCount).toBe(0)
      expect(metricStore.count).toBe(0)
      expect(
        screen.getByRole('button', { name: 'Clear All Data' }),
      ).toBeDisabled()
    })
  })

  it('does not send a request when confirmation is cancelled', async () => {
    const confirmMock = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const fetchMock = stubFetch()

    render(Layout, { children: emptySnippet })
    await waitFor(() => expect(sseSubscriptions).toHaveLength(2))
    emitSignalState({ metrics: '1' })
    await fireEvent.click(
      screen.getByRole('button', { name: 'Clear All Data' }),
    )

    expect(confirmMock).toHaveBeenCalledOnce()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/telemetry', {
      method: 'DELETE',
    })
    expect(metricStore.count).toBe(1)
  })

  it('reports server errors', async () => {
    const confirmMock = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const fetchMock = stubFetch(
      new Response(JSON.stringify({ error: 'storage unavailable' }), {
        status: 503,
        statusText: 'Service Unavailable',
      }),
    )

    render(Layout, { children: emptySnippet })
    await waitFor(() => expect(sseSubscriptions).toHaveLength(2))
    emitSignalState({ metrics: '1' })
    await fireEvent.click(
      screen.getByRole('button', { name: 'Clear All Data' }),
    )

    expect(confirmMock).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledWith('/api/telemetry', {
      method: 'DELETE',
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Failed to clear all data (HTTP 503): storage unavailable',
    )
    expect(metricStore.count).toBe(1)
  })

  it('disables the action when the stores are empty', async () => {
    stubFetch()
    render(Layout, { children: emptySnippet })
    await waitFor(() => expect(sseSubscriptions).toHaveLength(2))
    emitSignalState()
    const button = screen.getByRole('button', { name: 'Clear All Data' })
    await waitFor(() => expect(button).toBeDisabled())
  })
})
