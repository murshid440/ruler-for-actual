<script lang="ts">
  import type { Go, Report } from './types';
  import { money, fmtDate, delta, shift, categoryStyle, categoryName } from './format';
  import { get, peek, errorText } from './api';
  import Moves from './Moves.svelte';
  import Icon from './Icon.svelte';
  import History from './History.svelte';
  import { lines, bars, linePath } from './charts';
  export let go: Go;
  export let today: string;
  export let revision: number;
  let period: 'week' | 'month' | 'year' = 'month';
  type View = 'where' | 'when' | 'months' | 'income' | 'running';
  const views: [View, string, string][] = [
    ['where', 'Where', 'where'],
    ['when', 'When', 'calendar'],
    ['months', 'Months', 'trends'],
    ['running', 'Vs last', 'vs'],
    ['income', 'In & out', 'inout'],
  ];
  let view: View = 'where';
  try {
    const saved = localStorage.getItem('ruler-report-view');
    if (views.some((v) => v[0] === saved)) view = saved as View;
  } catch {}
  function pick(id: View) {
    view = id;
    if (id !== 'running' && !(id === 'when' && period === 'week')) selected = 'previous';
    try {
      localStorage.setItem('ruler-report-view', id);
    } catch {}
  }
  let months: { month: string; total: number; income?: number }[] = [];
  let monthsFor = '',
    monthsErr = '',
    monthsRetry = 0,
    monthsN = 0;
  async function loadMonths(on: boolean, version: number, attempt: number) {
    const key = today.slice(0, 7) + version + ':' + attempt;
    if (!on || monthsFor === key) return;
    monthsFor = key;
    const id = ++monthsN;
    monthsErr = '';
    try {
      const list = await Promise.all(
        [5, 4, 3, 2, 1, 0].map((i) =>
          get<Report>('reports', { period: 'month', date: shift(today.slice(0, 7) + '-01', 'month', -i) }).then((x) => ({
            month: x.start.slice(0, 7),
            total: x.total,
            income: x.income,
          })),
        ),
      );
      if (id === monthsN) months = list;
    } catch (e) {
      if (id === monthsN) monthsErr = errorText(e);
    }
  }
  $: loadMonths(view === 'months', revision, monthsRetry);
  $: monthMax = Math.max(...months.map((m) => Math.max(0, m.total)), 1);
  $: monthPrior = months.slice(Math.max(0, months.findIndex((m) => m.total > 0)), -1);
  $: monthAvg = monthPrior.length ? Math.round(monthPrior.reduce((a, m) => a + m.total, 0) / monthPrior.length) : 0;
  $: dayNow = Number(today.slice(8, 10));
  $: dim = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  $: lastMonth = months[months.length - 1];
  $: projected = lastMonth && dayNow > 0 ? Math.round((lastMonth.total / dayNow) * dim) : 0;
  $: monthBudget = report ? report.categories.filter((c) => !c.fixed && !c.income).reduce((n, c) => n + c.budget, 0) : 0;
  $: monthTop = Math.max(...months.map((m) => Math.max(0, m.total)), projected, monthBudget, 1);
  const monthLong = (iso: string) => fmtDate(iso.slice(0, 7) + '-01', { month: 'long' });
  const dayLong = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
  const weekday = (iso: string) => (new Date(iso.slice(0, 10) + 'T12:00:00Z').getUTCDay() + 6) % 7;
  let date = '',
    selected: 'previous' | 'lastYear' = 'previous';
  let retry = 0;
  let report: Report | null = null,
    err = '',
    busy = false,
    n = 0;
  async function load(period: string, date: string, version: number, attempt: number) {
    const id = ++n;
    const seen = peek<Report>('reports', { period, date });
    if (seen) report = seen;
    busy = !seen;
    err = '';
    try {
      const data = await get<Report>('reports', { period, date });
      if (id === n) report = data;
    } catch (e) {
      if (id === n) {
        err = errorText(e);
        report = null;
      }
    } finally {
      if (id === n) busy = false;
    }
  }
  $: load(period, date, revision, retry);
  function label(a: string, b: string) {
    const full = { day: 'numeric', month: 'short', year: 'numeric' } as const;
    return a === b ? fmtDate(a, full) : fmtDate(a) + ' – ' + fmtDate(b, full);
  }
  function points(s: Report['series'], metric: 'amount' | 'previous' | 'lastYear') {
    let sum = 0;
    return [0, ...s.map((v) => (sum += v[metric]))];
  }
  $: now = points(report?.series ?? [], 'amount');
  $: then = points(report?.series ?? [], selected);
  $: hi = Math.max(...now, ...then, 1);
  $: low = Math.min(...now, ...then, 0);
  $: L = report ? lines(report, selected) : null;
  $: B = report ? bars(report, selected) : [];
  $: barMax = Math.max(...B.map((b) => Math.max(b.amount, b.then)), 1);
  $: lineMax = L ? Math.max(...L.income, ...L.spend, ...L.incomeThen, ...L.spendThen, 1) : 1;
  function path(values: number[], max: number, min: number) {
    return values
      .map(
        (v, i) =>
          (i ? 'L' : 'M') +
          (i * 300) / Math.max(1, values.length - 1) +
          ' ' +
          (112 - ((v - min) * 104) / (max - min)),
      )
      .join(' ');
  }
</script>

<div class="seg">
  {#each ['week', 'month', 'year'] as p}
    <button
      aria-pressed={p === period}
      on:click={() => {
        period = p as typeof period;
        date = '';
        selected = 'previous';
      }}
    >
      {p[0].toUpperCase() + p.slice(1)}
    </button>
  {/each}
</div>
{#if err}
  <p class="error" role="alert">{err}</p>
  <button class="secondary" on:click={() => retry++}>Retry</button>
{:else if report}
  {@const r = report}
  {@const prior =
    selected === 'previous' ? label(r.previousStart, r.previousEnd) : label(r.lastYearStart, r.lastYearEnd)}
  <div class="month">
    <button
      class="iconbutton"
      aria-label="Previous period"
      disabled={busy || r.start < '2001-01-01'}
      on:click={() => (date = shift(r.start, period, -1))}
    >
      <Icon name="back" size={18} />
    </button>
    <strong>{label(r.start, r.end)}</strong>
    <button
      class="iconbutton"
      aria-label="Next period"
      disabled={busy || shift(r.start, period, 1) > today}
      on:click={() => (date = shift(r.start, period, 1))}
    >
      <Icon name="chevron" size={18} />
    </button>
  </div>
  <section class="rep">
    <small>Everyday spending</small>
    <h3 class="big">{money(r.total, true)}</h3>
    <strong class:warn={r.total > r[selected]} class:good={r.total < r[selected]}>
      {delta(r.total, r[selected])}
    </strong>
    <small>vs {prior}</small>
    <div class="seg types" role="group" aria-label="Chart type">
      {#each views as [id, name, icon]}
        <button aria-pressed={view === id} on:click={() => pick(id)}><Icon name={icon} size={17} /><span>{id === 'running' ? (selected === 'previous' && period === 'month' ? 'Vs ' + fmtDate(r.previousStart, { month: 'short' }) : name) : name}</span></button>
      {/each}
    </div>
    {#if view === 'income'}
      <History {today} {revision} openMonth={(m) => { period = 'month'; date = m + '-01'; selected = 'previous'; pick('where'); window.scrollTo({ top: 0 }); }} />
    {:else if view === 'when'}
      {#if period === 'month'}
        {@const inMonth = r.series.filter((p) => p.date <= r.end)}
        {@const top = Math.max(...inMonth.map((p) => p.amount), 1)}
        {@const lead = inMonth.length ? weekday(inMonth[0].date) : 0}
        {@const perDay = [0, 1, 2, 3, 4, 5, 6].map((d) => inMonth.filter((p) => weekday(p.date) === d).reduce((a, p) => a + p.amount, 0))}
        {@const worst = perDay.indexOf(Math.max(...perDay))}
        {@const dayMax = Math.max(...perDay, 1)}
        {#if Math.max(...perDay) > 0}
          <h3 class="headline">{dayLong[worst]} take {money(perDay[worst])} of your {money(r.total)}</h3>
        {:else}<h3 class="headline">No everyday spending yet</h3>{/if}
        <p class="sub">Brighter days cost more.</p>
        <div class="cal" role="list" aria-label="Spending by day of the month">
          {#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as d}<small class="dow" aria-hidden="true">{d}</small>{/each}
          {#each Array(lead) as _}<span aria-hidden="true"></span>{/each}
          {#each inMonth as p}
            <span
              role="listitem"
              class="day"
              class:quiet={p.amount === 0}
              class:hot={p.amount / top > 0.45}
              style:--heat-level={Math.min(1, p.amount / top)}
              title={fmtDate(p.date) + ' · ' + money(p.amount, true)}
            ><small aria-hidden="true">{Number(p.date.slice(8))}</small><b aria-hidden="true">{p.amount ? money(p.amount) : '–'}</b><span class="sr">{fmtDate(p.date)}: {money(p.amount, true)}</span></span>
          {/each}
        </div>
        <div class="wk" role="img" aria-label="Spending added up by weekday">
          {#each perDay as v, d}
            <span><i style:height={(v / dayMax) * 70 + 'px'} class:peak={d === worst}></i><b>{money(v)}</b></span>
          {/each}
        </div>
        <small>Bars add up each weekday.</small>
      {:else}
        <svg viewBox="-2 0 304 120" class="chart" role="img" aria-label={'Spending by ' + (period === 'year' ? 'month' : 'day')}>
          {#each [8, 34, 60, 86, 112] as y}<line x1="0" x2="300" y1={y} y2={y} stroke="var(--line)" />{/each}
          {#each B as b, i}
            {@const w = 300 / B.length}
            <rect x={i * w + w * 0.18} y={112 - (b.amount * 104) / barMax} width={w * 0.64} height={(b.amount * 104) / barMax} rx="2" fill="var(--accent)" />
            <line x1={i * w + w * 0.1} x2={i * w + w * 0.9} y1={112 - (b.then * 104) / barMax} y2={112 - (b.then * 104) / barMax} stroke="var(--muted)" stroke-width="2" />
          {/each}
        </svg>
        <div class="bar"><small>{fmtDate(r.start)}</small><span></span><small>{fmtDate(r.end)}</small></div>
        <small>Bars are this {period}. The grey marks are the {selected === 'previous' ? 'previous ' + period : 'same time last year'}.</small>
      {/if}
    {:else if view === 'months'}
      {#if months.length}
        {@const prevFull = months[months.length - 2]}
        <h3 class="headline">At this rate {monthLong(lastMonth.month)} ends near {money(projected)}</h3>
        <p class="sub">
          {#if prevFull}{money(Math.abs(projected - prevFull.total))} {projected >= prevFull.total ? 'more' : 'less'} than {monthLong(prevFull.month)}{#if monthBudget > 0}, and {money(Math.abs(projected - monthBudget))} {projected > monthBudget ? 'over' : 'under'} budget{/if}.{/if}
        </p>
        <div class="mchart" role="list" aria-label="Everyday spending, last six months">
          {#if monthBudget > 0}<span class="bline" style:bottom={(monthBudget / monthTop) * 100 + '%'} aria-hidden="true"></span>{/if}
          {#each months as m, i}
            {@const before = months[i - 1]}
            <div class="m" role="listitem" class:now={i === months.length - 1}>
              <span class="well">
                {#if i === months.length - 1 && projected > m.total}
                  <span class="proj" style:height={((projected - m.total) / monthTop) * 100 + '%'} style:bottom={(Math.max(0, m.total) / monthTop) * 100 + '%'} aria-hidden="true"><b>{money(projected)}</b></span>
                {/if}
                <span class="col" style:height={(Math.max(0, m.total) / monthTop) * 100 + '%'}><b>{money(m.total)}</b></span>
              </span>
              <strong>{fmtDate(m.month, { month: 'short' })}</strong>
              <small>{i === months.length - 1 ? 'so far' : before && m.total > 0 ? (m.total >= before.total ? '+' : '−') + money(Math.abs(m.total - before.total)) : ''}</small>
            </div>
          {/each}
        </div>
        <small>{monthBudget > 0 ? 'Line: ' + money(monthBudget) + ' budget. ' : ''}Under each month: change from the one before.</small>
      {:else if monthsErr}
        <p class="error" role="alert">{monthsErr}</p>
        <button class="secondary" on:click={() => monthsRetry++}>Retry</button>
      {:else}<p class="empty">Adding up the last six months…</p>{/if}
    {:else if view === 'where'}
      {@const cats = r.categories.filter((c) => c.spent > 0 && !c.income).sort((x, y) => y.spent - x.spent)}
      {@const sum = cats.reduce((n, c) => n + c.spent, 0)}
      {#if cats.length}
        <h3 class="headline">{categoryName(cats[0].name)} takes {Math.round((cats[0].spent / sum) * 100)}p of every £1</h3>
        <p class="sub">{money(sum)} spent {period === 'month' ? 'this month' : 'in this ' + period}</p>
        <div class="strip" role="img" aria-label="Share of spending by category">
          {#each cats as c}<span style:flex={c.spent} style:background={categoryStyle(c.name).color}></span>{/each}
        </div>
        <ul class="wlist">
          {#each cats as c}
            <li>
              <button on:click={() => period === 'month' && go('category', { categoryId: c.id, month: r.start.slice(0, 7) })}>
                <i style:background={categoryStyle(c.name).color}></i><span class="nm">{categoryName(c.name)}</span>
                <small>{Math.round((c.spent / sum) * 100)}%</small><b>{money(c.spent, true)}</b>
              </button>
            </li>
          {/each}
        </ul>
      {:else}<p class="empty">No spending in this period yet.</p>{/if}
    {:else}
      {@const elapsed = period === 'month' && r.end >= today ? r.series.filter((p) => p.date <= today).length : 0}
      <h3 class="headline">{delta(r.total, r[selected])} than {selected === 'previous' ? (period === 'month' ? monthLong(r.previousStart) : 'the previous ' + period) : 'last year'}{elapsed ? ' by day ' + elapsed : ''}</h3>
      <svg viewBox="-2 0 304 120" class="chart tall" aria-label={'Running total versus ' + money(r[selected], true)} role="img">
        {#each [8, 34, 60, 86, 112] as y}<line x1="0" x2="300" y1={y} y2={y} stroke="var(--line)" />{/each}
        <path d={path(then, hi, low)} stroke="var(--muted)" stroke-width="2.2" stroke-dasharray="4 5" fill="none" />
        <path d={path(now, hi, low)} stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" fill="none" />
      </svg>
      <div class="legend"><span><i class="accent"></i>This {period} <b>{money(r.total)}</b></span><span><i class="base"></i>{selected === 'previous' ? 'Previous' : 'Last year'} <b>{money(r[selected])}</b></span></div>
      {#if r.movers.length}
        {@const mtop = Math.max(...r.movers.map((m) => Math.max(m.amount, m.previous)), 1)}
        <h4>This {period} so far against all of the {selected === 'previous' ? 'previous ' + period : 'same time last year'}</h4>
        <ul class="vs">
          {#each r.movers as m}
            <li>
              <span class="nm">{categoryName(m.name)}</span>
              <span class="track" aria-hidden="true"><span class="fill" style:width={(m.amount / mtop) * 100 + '%'} style:background={categoryStyle(m.name).color}></span><span class="goal" style:left={(m.previous / mtop) * 100 + '%'}></span></span>
              <b class:warn={m.delta > 0} class:good={m.delta < 0}>{money(Math.abs(m.delta))} {m.delta >= 0 ? 'more' : 'less'}</b>
            </li>
          {/each}
        </ul>
        <small>White marks show the total for the earlier period.</small>
      {/if}
    {/if}
    {#if period !== 'year' && (view === 'running' || (view === 'when' && period !== 'month'))}
      <div class="seg mini" role="group" aria-label="Compare with">
        <button aria-pressed={selected === 'previous'} on:click={() => (selected = 'previous')}>
          Previous {period}
        </button>
        <button aria-pressed={selected === 'lastYear'} on:click={() => (selected = 'lastYear')}>
          Last year
        </button>
      </div>
    {/if}
  </section>
  {#if view !== 'running'}
    <Moves rows={r.movers} month={r.start.slice(0, 7)} {go} clickable={period === 'month'} />
    <small>Movers compare with the previous {period}, ranked by pounds.</small>
  {/if}
  <div class="heading"><h2>By category</h2></div>
  <div class="card">
    {#each r.categories as c}
      <div class="row"><span class="grow">{c.name}</span><b>{money(c.spent, true)}</b></div>
    {/each}
  </div>
{:else}<p class="empty">Calculating trends…</p>{/if}

<style>
  .types { gap: 0; }
  .types button {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 0;
    padding: 4px 2px;
    font-size: 11.5px;
    white-space: nowrap;
  }
  .headline { margin: 14px 0 4px; font-size: 26px; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em; }
  .sub { margin: 0 0 12px; color: var(--muted); }
  .cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; margin: 12px 0 8px; }
  .dow { text-align: center; color: var(--muted); }
  .day { position: relative; display: flex; flex-direction: column; justify-content: space-between; min-height: 46px; padding: 4px 5px; border-radius: 6px; color: var(--ink);
    background: color-mix(in srgb, var(--heat) calc(var(--heat-level) * var(--heat-scale)), var(--low)); }
  .day small { color: inherit; font-size: 11px; line-height: 1; }
  .day b { color: inherit; font-size: 13px; font-weight: 800; letter-spacing: -0.02em; }
  .day.quiet { background: var(--low); color: var(--muted); }
  .day.quiet b { font-weight: 500; }
  .day.hot { color: var(--on-fill); background: color-mix(in srgb, var(--heat) max(70%, calc(var(--heat-level) * 100%)), var(--low)); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .wk { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; align-items: end; margin: 8px 0; }
  .wk span { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .wk i { display: block; width: 100%; min-height: 3px; border-radius: 4px 4px 0 0; background: var(--heat); font-style: normal; opacity: 0.55; }
  .wk i.peak { opacity: 1; }
  .wk b { font-size: 11px; color: var(--muted); font-weight: 700; }
  .mchart { position: relative; display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; height: 300px; margin: 18px 0 8px; }
  .bline { position: absolute; left: 0; right: 0; z-index: 2; height: 2px; margin-bottom: 52px; background: var(--ink); pointer-events: none; }
  .m { display: flex; flex-direction: column; align-items: center; gap: 2px; height: 100%; font-size: 12px; }
  .m .well { position: relative; flex: 1; min-height: 0; width: 100%; }
  .m .col { position: absolute; left: 0; right: 0; bottom: 0; display: flex; justify-content: center; min-height: 6px; padding-top: 6px; border-radius: 6px 6px 2px 2px; background: color-mix(in srgb, var(--muted) 55%, var(--tip)); color: var(--on-fill); }
  .m.now .col { background: var(--heat); }
  .m .col b { font-size: 12px; font-weight: 800; color: inherit; }
  .proj { position: absolute; left: 0; right: 0; display: flex; justify-content: center; align-items: flex-start; box-sizing: border-box; border: 2px dashed var(--ink); border-bottom: 0; border-radius: 6px 6px 0 0; }
  .proj b { position: absolute; top: -20px; font-size: 12px; color: var(--ink); font-weight: 800; }
  .m strong { color: var(--ink); }
  .m small { min-height: 15px; color: var(--muted); font-size: 11px; }
  .vs { list-style: none; margin: 8px 0; padding: 0; display: grid; gap: 10px; }
  .vs li { display: grid; grid-template-columns: 88px 1fr auto; align-items: center; gap: 8px; font-size: 14px; }
  .vs .track { position: relative; display: block; height: 20px; background: var(--low); }
  .vs .fill { position: absolute; inset: 0 auto 0 0; }
  .vs .goal { position: absolute; top: -3px; bottom: -3px; width: 3px; margin-left: -1.5px; background: var(--ink); }
  .vs b.warn { color: var(--rose); }
  .vs b.good { color: var(--green); }
  h4 { margin: 18px 0 4px; font-size: 16px; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 16px; color: var(--muted); font-size: 13px; }
  .legend i { display: inline-block; width: 10px; height: 10px; margin-right: 6px; border-radius: 50%; }
  .legend i.accent { background: var(--accent); }
  .legend i.base { background: var(--muted); }
  .chart.tall { min-height: 170px; }
</style>
