<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from './api';
  import { money } from './format';
  import { wealth } from './networth';
  import type { Go, Overview } from './types';
  import Icon from './Icon.svelte';
  export let o: Overview;
  export let go: Go;
  let potsSaved: number | null = null;
  async function load() {
    // Pots are optional: if that service is off, the screen simply leaves the line out.
    try {
      potsSaved = (await get<{ total_saved: number }>('pots')).total_saved;
    } catch {
      potsSaved = null;
    }
  }
  onMount(load);
  $: w = wealth(o.accounts, potsSaved);
  $: budgetUsed = o.budget > 0 ? Math.min(1, o.spent / o.budget) : 0;
</script>

<section class="card pad total">
  <small>Net worth</small>
  <h2 class="big">{money(w.total, true)}</h2>
</section>

<section class="card pad parts">
  <h3>What it is made of</h3>
  <button class="line" on:click={() => go('accounts')}>
    <span>Bank and cash accounts</span><b>{money(w.cash, true)}</b><Icon name="chevron" size={16} />
  </button>
  {#if w.gifts}
    <button class="line" on:click={() => go('giftcards')}>
      <span>Gift cards</span><b>{money(w.gifts, true)}</b><Icon name="chevron" size={16} />
    </button>
  {/if}
</section>

{#if w.earmarked !== null && w.free !== null}
  <section class="card pad parts">
    <h3>Already counted above</h3>
    <button class="line" on:click={() => go('pots')}>
      <span>Set aside in savings pots <small>Labels on your money, not extra money</small></span>
      <b>{money(w.earmarked, true)}</b><Icon name="chevron" size={16} />
    </button>
    <div class="line"><span>Not set aside</span><b>{money(w.free, true)}</b></div>
  </section>
{/if}

<section class="card pad parts">
  <h3>This month's budget</h3>
  <button class="line" on:click={() => go('budgets')}>
    <span>{o.budget > 0 ? 'Spent ' + money(o.spent) + ' of ' + money(o.budget) : 'Spent ' + money(o.spent) + ' this month'}</span><b>{o.budget > 0 ? money(o.left) + ' left' : 'No budget'}</b><Icon name="chevron" size={16} />
  </button>
  <div class="track" role="img" aria-label={'Budget used: ' + Math.round(budgetUsed * 100) + ' percent'}>
    <i style={'width:' + budgetUsed * 100 + '%'}></i>
  </div>
  <small>{o.daysLeft} days left. Safe to spend today: {money(o.safeToday, true)}</small>
</section>

<style>
  .total {
    text-align: center;
    overflow-wrap: anywhere;
  }
  .parts h3 {
    margin: 0 0 8px;
  }
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    width: 100%;
    min-height: 48px;
    padding: 6px 0;
    background: none;
    border: 0;
    color: inherit;
    font: inherit;
    text-align: left;
  }
  .line > span {
    flex: 1;
  }
  .line small {
    display: block;
    color: var(--muted);
  }
  .track {
    height: 8px;
    margin: 8px 0;
    border-radius: 4px;
    background: var(--asset-track);
    overflow: hidden;
  }
  .track i {
    display: block;
    height: 100%;
    background: var(--assets);
  }
</style>
