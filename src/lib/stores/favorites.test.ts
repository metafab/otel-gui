// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'otel-gui-favorites'
const all = { traces: ['t1'], logs: ['l1'], metrics: ['m1'] }

describe('favorites store', () => {
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('loads persisted favorites and persists toggles by signal', async () => {
    localStorage.setItem(KEY, JSON.stringify(all))
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ ...all, traces: ['t1', 't2'] })),
    )
    const { favoriteStore } = await import('./favorites.svelte')
    expect(favoriteStore.has('logs', 'l1')).toBe(true)
    favoriteStore.toggle('traces', 't2')
    expect(favoriteStore.has('traces', 't2')).toBe(true)
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
      ...all,
      traces: ['t1', 't2'],
    })
    await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled())
  })

  it('removes only missing favorites after an authoritative response', async () => {
    localStorage.setItem(KEY, JSON.stringify(all))
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ traces: [], logs: ['l1'], metrics: [] })),
    )
    const { favoriteStore } = await import('./favorites.svelte')
    await favoriteStore.reconcile()
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
      traces: [],
      logs: ['l1'],
      metrics: [],
    })
  })

  it('does not prune on a failed or incomplete response', async () => {
    localStorage.setItem(KEY, JSON.stringify(all))
    const { favoriteStore } = await import('./favorites.svelte')
    vi.mocked(fetch).mockResolvedValueOnce(new Response('', { status: 503 }))
    await favoriteStore.reconcile()
    expect(favoriteStore.error).toContain('HTTP 503')
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ traces: [], logs: [] })),
    )
    await favoriteStore.reconcile()
    expect(favoriteStore.error).toContain('Invalid favorites')
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(all)
  })

  it('does not overwrite a favorite added while reconciliation is in flight', async () => {
    localStorage.setItem(KEY, JSON.stringify(all))
    let resolve!: (response: Response) => void
    vi.mocked(fetch)
      .mockReturnValueOnce(new Promise((done) => (resolve = done)))
      .mockResolvedValue(
        new Response(JSON.stringify({ ...all, traces: ['t1', 't2'] })),
      )
    const { favoriteStore } = await import('./favorites.svelte')
    const check = favoriteStore.reconcile()
    favoriteStore.toggle('traces', 't2')
    resolve(new Response(JSON.stringify({ traces: [], logs: [], metrics: [] })))
    await check
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    expect(favoriteStore.has('traces', 't2')).toBe(true)
    expect(favoriteStore.has('logs', 'l1')).toBe(true)
  })

  it('preserves another tab’s update even before its storage event arrives', async () => {
    localStorage.setItem(KEY, JSON.stringify(all))
    let resolve!: (response: Response) => void
    vi.mocked(fetch)
      .mockReturnValueOnce(new Promise((done) => (resolve = done)))
      .mockResolvedValue(
        new Response(JSON.stringify({ ...all, logs: ['l1', 'l2'] })),
      )
    const { favoriteStore } = await import('./favorites.svelte')
    const check = favoriteStore.reconcile()
    localStorage.setItem(KEY, JSON.stringify({ ...all, logs: ['l1', 'l2'] }))
    resolve(new Response(JSON.stringify({ traces: [], logs: [], metrics: [] })))
    await check
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    expect(favoriteStore.has('logs', 'l2')).toBe(true)
    expect(JSON.parse(localStorage.getItem(KEY)!).logs).toEqual(['l1', 'l2'])
  })

  it('reports storage failure without claiming the toggle succeeded', async () => {
    const { favoriteStore } = await import('./favorites.svelte')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage blocked')
    })
    favoriteStore.toggle('traces', 't1')
    expect(favoriteStore.has('traces', 't1')).toBe(false)
    expect(favoriteStore.error).toContain('storage blocked')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('inverts only the supplied favorites in one persisted update', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        traces: ['visible-1', 'hidden'],
        logs: ['l1'],
        metrics: [],
      }),
    )
    const writes = vi.spyOn(Storage.prototype, 'setItem')
    vi.mocked(fetch).mockImplementation(
      async (_url, init) => new Response(init?.body as string),
    )
    const { favoriteStore } = await import('./favorites.svelte')
    favoriteStore.toggleMany('traces', ['visible-1', 'visible-2', 'visible-2'])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
      traces: ['hidden', 'visible-2'],
      logs: ['l1'],
      metrics: [],
    })
    expect(writes).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  })
})
