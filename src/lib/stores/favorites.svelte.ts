import { onSSE } from '#lib/stores/sseClient.js'

export type FavoriteSignal = 'traces' | 'logs' | 'metrics'
type Favorites = Record<FavoriteSignal, string[]>

const KEY = 'otel-gui-favorites'
const signals: FavoriteSignal[] = ['traces', 'logs', 'metrics']
const empty = (): Favorites => ({ traces: [], logs: [], metrics: [] })

let favorites = $state.raw<Favorites>(empty())
const favoriteSets = $derived.by(() => ({
  traces: new Set(favorites.traces),
  logs: new Set(favorites.logs),
  metrics: new Set(favorites.metrics),
}))
let error = $state<string | null>(null)
let loaded = false
let revision = 0
let checking = false
let dirty = false

function parse(value: string | null): Favorites {
  if (value === null) return empty()
  const parsed: unknown = JSON.parse(value)
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Invalid favorites data')
  }
  const result = empty()
  for (const signal of signals) {
    const ids = Reflect.get(parsed, signal)
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
      throw new Error('Invalid favorites data')
    }
    result[signal] = [...new Set(ids)]
  }
  return result
}

function load(refresh = false) {
  if ((!refresh && loaded) || typeof window === 'undefined') return
  try {
    const next = parse(window.localStorage.getItem(KEY))
    if (!loaded || JSON.stringify(next) !== JSON.stringify(favorites)) {
      favorites = next
      revision++
    }
    loaded = true
    error = null
  } catch (cause) {
    loaded = false
    error = `Could not load favorites: ${cause instanceof Error ? cause.message : String(cause)}`
  }
}

function save(next: Favorites): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next))
    favorites = next
    revision++
    error = null
    return true
  } catch (cause) {
    error = `Could not save favorites: ${cause instanceof Error ? cause.message : String(cause)}`
    return false
  }
}

function has(signal: FavoriteSignal, id: string): boolean {
  return favoriteSets[signal].has(id)
}

function toggle(signal: FavoriteSignal, id: string) {
  toggleMany(signal, [id])
}

function toggleMany(signal: FavoriteSignal, ids: string[]) {
  load(true)
  if (!loaded || typeof window === 'undefined') return
  const targets = new Set(ids.filter(Boolean))
  if (targets.size === 0) return
  const next = new Set(favorites[signal])
  for (const id of targets) {
    if (next.has(id)) next.delete(id)
    else next.add(id)
  }
  if (
    save({
      ...favorites,
      [signal]: [...next],
    })
  ) {
    void reconcile()
  }
}

async function reconcile() {
  load()
  if (!loaded || typeof window === 'undefined') return
  if (checking) {
    dirty = true
    return
  }
  const requested = favorites
  if (signals.every((signal) => requested[signal].length === 0)) return
  checking = true
  const requestedRevision = revision
  try {
    const response = await fetch('/api/favorites/reconcile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requested),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const current = parse(JSON.stringify(await response.json()))
    if (
      signals.some((signal) => {
        const requestedIds = new Set(requested[signal])
        return current[signal].some((id) => !requestedIds.has(id))
      })
    ) {
      throw new Error('Invalid reconciliation response')
    }
    load(true)
    if (!loaded) return
    if (revision !== requestedRevision) {
      dirty = true
    } else if (
      signals.some(
        (signal) => current[signal].length !== requested[signal].length,
      )
    ) {
      save(current)
    }
  } catch (cause) {
    error = `Could not reconcile favorites: ${cause instanceof Error ? cause.message : String(cause)}`
  } finally {
    checking = false
    if (dirty) {
      dirty = false
      void reconcile()
    }
  }
}

function connect() {
  $effect(() => {
    if (typeof window === 'undefined') return
    load()
    void reconcile()
    const off = onSSE('traces', () => void reconcile())
    const onStorage = (event: StorageEvent) => {
      if (event.key !== KEY && event.key !== null) return
      load(true)
      void reconcile()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      off()
      window.removeEventListener('storage', onStorage)
    }
  })
}

load()

export const favoriteStore = {
  has,
  toggle,
  toggleMany,
  connect,
  reconcile,
  get error() {
    return error
  },
}
