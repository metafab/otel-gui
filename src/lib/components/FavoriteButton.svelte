<script lang="ts">
  import {
    favoriteStore,
    type FavoriteSignal,
  } from '#lib/stores/favorites.svelte.js'

  let {
    signal,
    id,
    ids,
  }: { signal: FavoriteSignal } & (
    { id: string; ids?: never } | { id?: never; ids: string[] }
  ) = $props()
  const active = $derived(
    ids
      ? ids.length > 0 && ids.every((item) => favoriteStore.has(signal, item))
      : id !== undefined && favoriteStore.has(signal, id),
  )
  const kind = $derived(
    signal === 'traces' ? 'trace' : signal === 'logs' ? 'log' : 'metric',
  )
  const label = $derived(
    ids
      ? `Invert filtered ${kind} favorites`
      : `${active ? 'Remove' : 'Add'} ${kind} ${id} ${active ? 'from' : 'to'} favorites`,
  )
</script>

<button
  type="button"
  class:active
  aria-label={label}
  aria-pressed={active}
  title={ids ? label : active ? 'Remove from favorites' : 'Add to favorites'}
  onclick={(event) => {
    event.stopPropagation()
    if (ids) favoriteStore.toggleMany(signal, ids)
    else if (id !== undefined) favoriteStore.toggle(signal, id)
  }}
  onkeydown={(event) => event.stopPropagation()}>{active ? '★' : '☆'}</button
>

<style>
  button {
    border: 0;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    font-size: 1.25rem;
    line-height: 1;
    padding: 0.25rem;
  }
  button.active {
    color: var(--accent, #3b82f6);
  }
</style>
