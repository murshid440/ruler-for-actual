<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { get, errorText } from './api';
  import { money, fmtDate } from './format';
  export let today: string;
  export let revision = 0;
  export let openMonth: (month: string) => void;
  type Month = { month: string; income: number; spend: number; everyday: number };
  const BLOCK = 12;
  const current = () => today.slice(0, 7);
  const before = (m: string, n: number) => {
    const d = new Date(m + '-01T12:00:00Z');
    d.setUTCMonth(d.getUTCMonth() - n);
    return d.toISOString().slice(0, 7);
  };
  let months: Month[] = [];
  let selected = current();
  let error = '';
  let loading = true;
  let loadingOlder = false;
  let exhausted = false;
  let scroller: HTMLDivElement;
  let loadedFor = '';

  const quiet = (m: Month) => m.income === 0 && m.spend === 0;
  async function fetchBlock(end: string): Promise<Month[]> {
    const data = await get<{ months: Month[] }>('history', { end, count: BLOCK });
    return data.months;
  }
  async function start() {
    const key = today + ':' + revision;
    if (loadedFor === key) return;
    loadedFor = key;
    loading = months.length === 0;
    error = '';
    const first = months.length === 0;
    try {
      const block = await fetchBlock(current());
      months = months.length ? [...months.filter((m) => m.month < block[0].month), ...block] : block;
      exhausted = block.every(quiet);
    } catch (e) {
      error = errorText(e);
      loadedFor = '';
      loading = false;
      return;
    }
    loading = false;
    await tick();
    if (first) {
      scroller?.scrollTo({ left: scroller.scrollWidth });
      void older(); // the year before is fetched quietly so its chip is there from the start
    }
  }
  let olderTask: Promise<void> | null = null;
  let olderFailed = false;
  function older(manual = false): Promise<void> {
    if (olderTask) return olderTask;
    if (exhausted || !months.length || (olderFailed && !manual)) return Promise.resolve();
    olderFailed = false;
    loadingOlder = true;
    olderTask = (async () => {
      try {
        const block = await fetchBlock(before(months[0].month, 1));
        if (block.every(quiet)) exhausted = true;
        const width = scroller.scrollWidth;
        months = [...block, ...months];
        await tick();
        scroller.scrollLeft += scroller.scrollWidth - width;
      } catch (e) {
        olderFailed = true;
        error = errorText(e);
      } finally {
        loadingOlder = false;
        olderTask = null;
      }
    })();
    return olderTask;
  }
  function onScroll() {
    if (scroller && scroller.scrollLeft < 120) void older();
  }
  onMount(start);
  $: if (today || revision >= 0) void start();

  $: shown = (() => {
    const first = months.findIndex((m) => !quiet(m));
    return first < 0 ? [] : months.slice(first);
  })();
  $: top = Math.max(...shown.map((m) => Math.max(m.income, m.spend)), 1);
  $: years = [...new Set(shown.map((m) => m.month.slice(0, 4)))].sort().reverse();
  $: sel = shown.find((m) => m.month === selected) ?? shown[shown.length - 1];
  $: year = (sel?.month ?? current()).slice(0, 4);
  $: yearRows = shown.filter((m) => m.month.startsWith(year));
  $: fromMonth = yearRows.length ? yearRows[0].month : '';
  $: partial = months.length > 0 && months[0].month > year + '-01' && !exhausted;
  // The year's total needs January: fetch back to it quietly, so a total never silently leaves months out.
  $: if (partial && !olderFailed) void older();
  $: yin = yearRows.reduce((n, m) => n + m.income, 0);
  $: yout = yearRows.reduce((n, m) => n + m.spend, 0);
  const kept = (a: number, b: number) => a - b;
  const label = (m: string) => fmtDate(m + '-01', { month: 'short' });
  const long = (m: string) => fmtDate(m + '-01', { month: 'long', year: 'numeric' });

  async function jumpToYear(y: string) {
    // Older years may not be loaded yet: fetch until January of that year is there, or there is no more.
    for (let i = 0; i < 6 && !months.some((m) => m.month === y + '-01') && !exhausted && !olderFailed; i++) await older();
    const target = months.find((m) => m.month >= y + '-01') ?? months[0];
    if (!target) return;
    selected = months.find((m) => m.month.startsWith(y) && !quiet(m))?.month ?? target.month;
    await tick();
    const el = scroller.querySelector<HTMLElement>('[data-m="' + selected + '"]');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  }
</script>

{#if error && !months.length}
  <p class="error" role="alert">{error}</p>
  <button class="secondary" on:click={() => { loadedFor = ''; void start(); }}>Retry</button>
{:else if loading}
  <div class="skel" aria-busy="true" role="status"><span></span><span></span><span class="sr">Loading your history</span></div>
{:else if sel}
  <h3 class="headline">{year}: {money(Math.abs(kept(yin, yout)))} {kept(yin, yout) >= 0 ? 'kept' : 'more went out than came in'}</h3>
  <p class="sub">{money(yin)} in, {money(yout)} out{year === current().slice(0, 4) ? ' so far this year' : ''}{partial ? ', from ' + long(fromMonth) + ' (loading earlier months)' : ''}.</p>
  {#if olderFailed}<p class="error" role="alert">{error} <button class="text" on:click={() => { error = ''; void older(true); }}>Try again</button></p>{/if}
  {#if years.length > 1}
    <div class="hy" role="group" aria-label="Jump to a year">
      {#each years as y}<button aria-pressed={y === year} on:click={() => jumpToYear(y)}>{y}</button>{/each}
    </div>
  {/if}
  <div class="hwrap">
  {#if loadingOlder}<span class="hmore" role="status">Earlier…</span>{/if}
  <div class="hist" bind:this={scroller} on:scroll={onScroll} role="group" aria-label="Money in and out by month. Scroll sideways for earlier months.">
    {#each shown as m, i}
      {#if i === 0 || m.month.slice(0, 4) !== shown[i - 1].month.slice(0, 4)}<span class="hyear" aria-hidden="true">{m.month.slice(0, 4)}</span>{/if}
      <button
        class="hcol"
        class:on={m.month === sel.month}
        data-m={m.month}
        aria-pressed={m.month === sel.month}
        aria-label={long(m.month) + ': in ' + money(m.income) + ', out ' + money(m.spend)}
        on:click={() => (selected = m.month)}
      >
        <span class="hbars" aria-hidden="true">
          <i class="in" style:height={Math.max(m.income ? 3 : 0, (m.income / top) * 88) + '%'}></i>
          <i class="out" style:height={Math.max(m.spend ? 3 : 0, (m.spend / top) * 88) + '%'}></i>
        </span>
        <small aria-hidden="true">{label(m.month)}</small>
      </button>
    {/each}
  </div>
  </div>
  <div class="legend"><span><i class="inc"></i>Money in</span><span><i class="exp"></i>Money out (bills included)</span></div>
  <section class="hdetail" aria-live="polite">
    <h4>{long(sel.month)}{sel.month === current() ? ' so far' : ''}</h4>
    <div class="hrow"><span>In</span><b class="good">{money(sel.income, true)}</b></div>
    <div class="hrow"><span>Out</span><b class="warn">{money(sel.spend, true)}</b></div>
    <div class="hrow"><span>{kept(sel.income, sel.spend) >= 0 ? 'Kept' : 'Overspent by'}</span><b class:good={kept(sel.income, sel.spend) >= 0} class:warn={kept(sel.income, sel.spend) < 0}>{money(Math.abs(kept(sel.income, sel.spend)), true)}</b></div>
    <small>Of the money out, {money(sel.everyday, true)} was everyday spending.</small>
    <button class="secondary" on:click={() => openMonth(sel.month)}>See {fmtDate(sel.month + '-01', { month: 'long' })} in Where</button>
  </section>
{:else}
  <p class="empty">No history yet.</p>
{/if}

<style>
  .hy { display: flex; gap: 8px; margin: 12px 0; }
  .hy button { min-height: 44px; padding: 0 16px; border-radius: 22px; background: var(--low); color: var(--muted); font-weight: 700; font-size: 15px; }
  .hy button[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
  .hist { display: flex; align-items: stretch; gap: 2px; overflow-x: auto; scroll-snap-type: x proximity; margin: 8px -16px 0; padding: 8px 16px 4px; height: 200px; -webkit-overflow-scrolling: touch; scrollbar-width: none; overscroll-behavior-x: contain; }
  .hist::-webkit-scrollbar { display: none; }
  .hyear { flex: none; align-self: flex-start; writing-mode: vertical-rl; transform: rotate(180deg); color: var(--muted); font-size: 13px; font-weight: 700; padding: 0 4px; }
  .hwrap { position: relative; }
  .hmore { position: absolute; left: 0; top: 50%; z-index: 1; color: var(--muted); font-size: 13px; background: var(--bg); padding: 4px 8px; border-radius: 10px; }
  .headline { margin: 14px 0 4px; font-size: 26px; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em; }
  .sub { margin: 0 0 12px; color: var(--muted); }
  .hcol { flex: none; width: 56px; scroll-snap-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px; border-radius: 12px; padding: 6px 2px 4px; }
  .hcol.on { background: var(--soft); }
  .hbars { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; gap: 4px; }
  .hbars i { display: block; width: 16px; border-radius: 5px 5px 2px 2px; min-height: 0; transition: height 0.4s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .hbars .in { background: var(--green); }
  .hbars .out { background: var(--rose); }
  .hcol small { color: var(--muted); font-size: 13px; font-weight: 650; }
  .hcol.on small { color: var(--ink); }
  .legend { display: flex; gap: 16px; flex-wrap: wrap; margin: 10px 0 14px; color: var(--muted); font-size: 14px; }
  .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; }
  .legend .inc { background: var(--green); }
  .legend .exp { background: var(--rose); }
  .hdetail { background: var(--paper); border-radius: 20px; padding: 16px; display: grid; gap: 8px; }
  .hdetail h4 { margin: 0 0 4px; font-size: 20px; }
  .hrow { display: flex; justify-content: space-between; font-size: 17px; }
  .hrow .good { color: var(--green); }
  .hrow .warn { color: var(--rose); }
  .hdetail small { color: var(--muted); }
  @media (prefers-reduced-motion: reduce) { .hbars i { transition: none; } }
</style>
