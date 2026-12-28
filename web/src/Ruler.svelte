<script lang="ts">
  import type { Go, Overview, Report } from './types';
  import { money, categoryStyle, categoryName } from './format';
  import { rulerData, weekOverview, weekStart } from './ruler';
  import { get, errorText } from './api';
  import Icon from './Icon.svelte';
  export let o: Overview;
  export let go: Go;
  export let today: string;
  export let revision = 0;
  export let below: 'bars' | 'bands' = 'bands';
  import PaceChart from './PaceChart.svelte';
  import RulerTape from './RulerTape.svelte';
  import BudgetBars from './BudgetBars.svelte';
  import { period } from './period';
  $: unit = $period;
  let week: Report | null = null,
    weekErr = '',
    weekN = 0,
    retry = 0;
  async function loadWeek(on: boolean, day: string, _v: number, _r: number) {
    if (!on) return;
    const id = ++weekN;
    weekErr = '';
    try {
      const data = await get<Report>('reports', { period: 'week', date: day });
      if (id === weekN) week = data;
    } catch (e) {
      if (id === weekN) weekErr = errorText(e);
    }
  }
  $: loadWeek(unit === 'week', today, revision, retry);
  $: current = week && week.start === weekStart(today) ? week : null;
  $: view = unit === 'week' && current ? weekOverview(o, current, today) : o;
  let shown: 'month' | 'week' = 'month';
  $: shown = unit === 'week' && current ? 'week' : 'month';
  $: r = rulerData(view, shown);
  
</script>

<section class="ruler" aria-label={'Spending this ' + shown}>
  {#if unit === 'week' && !current}
    {#if weekErr}
      <p class="error" role="alert">{weekErr}</p>
      <button class="secondary" on:click={() => retry++}>Retry</button>
    {:else}<p class="empty">Adding up this week…</p>{/if}
  {:else}
  {#if unit === 'week' && weekErr}
    <p class="notice" role="alert">Couldn’t refresh this week. <button class="text" on:click={() => retry++}>Retry</button></p>
  {/if}
  <p class="big">{money(r.big)}</p>
  <p class="sub">
    <strong>{r.headline}{#if view.budget > 0 && view.daysLeft && view.left >= 0}, {money(view.safeToday)} a day{/if}</strong>
  </p>
  {#if view.budget > 0}
    <p class="verdict {r.verdict.kind}">
      <Icon name={r.verdict.kind === 'ok' ? 'check' : 'flame'} size={16} />
      <b>{r.verdict.text}</b>
      <span>{money(view.spent)} of {money(view.budget)} spent</span>
    </p>
  {:else}
    <p class="verdict"><span>No budgets set, so there is no pace to compare.</span> <button class="text" on:click={() => go('budgets')}>Set budgets <Icon name="chevron" size={14} /></button></p>
  {/if}
  {#if view.budget > 0}<PaceChart budget={view.budget} {today} {unit} {revision} />{/if}
  {#if below === 'bars'}<BudgetBars {r} {go} />{:else}
  <RulerTape {r} {go} {today} />
  {/if}
  <ul class="facts">
    {#each r.lines as line}<li><button on:click={() => go('trends')}>{line}<Icon name="chevron" size={16} /></button></li>{/each}
  </ul>
  {/if}
</section>

<style>
  .ruler { padding: 4px 0 8px; }
  .period { max-width: 220px; margin: 0 0 12px; }
  .big { margin: 0; font-size: clamp(64px, 24vw, 104px); line-height: 0.95; font-weight: 800; letter-spacing: -0.04em; }
  .sub { margin: 6px 0 8px; font-size: 20px; }
  .verdict { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; margin: 0 0 18px; }
  .verdict b { padding: 0; background: none; }
  .verdict.ahead b { color: var(--pace-warning); background: none; }
  .verdict.over b { color: var(--pace-over); background: none; }
  .verdict.ok b { color: var(--pace-ok); background: none; }
  .verdict span { color: var(--muted); }
  .facts { list-style: none; margin: 0; padding: 0; }
  .facts button { display: flex; width: 100%; min-height: 44px; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 0; border: 0; border-top: 1px solid var(--line); background: none; color: inherit; font: inherit; font-weight: 700; text-align: left; }
</style>
