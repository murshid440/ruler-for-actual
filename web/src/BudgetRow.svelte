<script lang="ts">
  import type { Category, Go } from './types';
  import { money, pace, ratio, categoryStyle } from './format';
  import Glyph from './Glyph.svelte';
  import Icon from './Icon.svelte';
  export let c: Category;
  export let go: Go;
  export let month = '';
  export let compact = false;
</script>

<button class="row" on:click={() => go('category', { categoryId: c.id, month })}>
  <Glyph name={c.name} />
  <span class="grow">
    <strong>{c.name}</strong>
    {#if compact}
      <span class="meter">
        <span
          style:width={100 * ratio(c.spent, c.budget) + '%'}
          style:background={categoryStyle(c.name).color}
        ></span>
      </span>
    {:else}
      <small>{c.budget > 0 ? money(c.spent, true) + ' of ' + money(c.budget, true) : 'No budget set'}</small>
    {/if}
  </span>
  {#if c.budget > 0}
    <span class="right" class:warn={c.left < 0}>
      <strong>{money(Math.abs(c.left), !compact)} {c.left < 0 ? 'over' : 'left'}</strong>
      <small class:warn={c.left < 0}>{pace(c)}</small>
    </span>
  {:else}
    <span class="right"><strong>{money(c.spent, !compact)}</strong><small>spent</small></span>
  {/if}
  {#if !compact}<Icon name="chevron" size={14} />{/if}
</button>
