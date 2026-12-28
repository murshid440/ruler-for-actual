<script lang="ts">
  import type { Go } from './types';
  import type { RulerData } from './ruler';
  import { money, categoryName } from './format';
  export let r: RulerData;
  export let go: Go;
  const tone = { over: 'var(--bar-red)', ahead: 'var(--bar-gold)', ok: 'var(--bar-green)', none: 'var(--bar-muted)' };
  $: shown = r.bands.filter((b) => b.state !== 'none').slice(0, 4);
</script>

{#if shown.length}
  <div class="barhead"><h2>Budgets</h2><button class="text" on:click={() => go('budgets')}>Show all</button></div>
  <ul class="bars">
    {#each shown as b}
      {@const f = Math.min(100, b.ratio * 100)}
      <li>
        <button on:click={() => go('category', { categoryId: b.c.id })} aria-label={categoryName(b.c.name) + ': ' + b.label + '. Show details'}>
          <span class="rowtop"><b>{categoryName(b.c.name)}</b><span class="amt" style:color={b.state === 'over' ? 'var(--rose)' : 'var(--ink)'}>{b.state === 'over' ? money(b.c.spent - b.c.budget) + ' over' : money(b.c.budget - b.c.spent) + ' left'}</span></span>
          <span class="track" aria-hidden="true"><span class="fill" style:width={f + '%'} style:background={tone[b.state]}></span><span class="tick" style:left={r.frac * 100 + '%'}></span></span>
        </button>
      </li>
    {/each}
  </ul>
  <p class="key">The tick is where you should be today.</p>
{/if}

<style>
  .barhead { display: flex; justify-content: space-between; align-items: baseline; margin: 28px 0 8px; }
  .barhead h2 { font-size: 20px; white-space: nowrap; }
  .barhead button { white-space: nowrap; }
  .bars { list-style: none; margin: 0; padding: 0 16px; background: var(--paper); border-radius: var(--radius, 16px); }
  .bars li + li { border-top: 1px solid var(--line); }
  .bars button { display: grid; gap: 10px; width: 100%; padding: 14px 0; text-align: left; min-height: 44px; }
  .rowtop { display: flex; justify-content: space-between; font-size: 17px; }
  .amt { font-weight: 800; }
  .track { position: relative; display: block; height: 6px; border-radius: 3px; background: var(--low); }
  .fill { position: absolute; inset: 0 auto 0 0; border-radius: 3px; transition: width 0.5s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .tick { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; background: var(--ink); border-radius: 1px; }
  .key { color: var(--muted); font-size: 13px; margin: 8px 0 0; }
</style>
