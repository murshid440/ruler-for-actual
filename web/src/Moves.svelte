<script lang="ts">
  import type { Mover, Go } from './types';
  import { money } from './format';
  import Glyph from './Glyph.svelte';
  import Icon from './Icon.svelte';
  export let rows: Mover[];
  export let go: Go;
  export let month: string;
  export let clickable = true;
</script>

<div class="heading"><h2>Biggest movers</h2></div>
<div class="card">
  {#each rows.filter((r) => r.delta !== 0).slice(0, 6) as m}
    <button class="row" disabled={!clickable} on:click={() => go('category', { categoryId: m.id, month })}>
      <Glyph name={m.name} />
      <span class="grow">
        <strong>{m.name}</strong><small>{money(m.amount, true)} vs {money(m.previous, true)}</small>
      </span>
      <b class:warn={m.delta > 0} class:good={m.delta < 0}>
        {m.delta > 0 ? '+' : ''}{money(m.delta, true)}
      </b>
      {#if clickable}<Icon name="chevron" size={14} />{/if}
    </button>
  {:else}<p class="empty">No changes this period.</p>{/each}
</div>
