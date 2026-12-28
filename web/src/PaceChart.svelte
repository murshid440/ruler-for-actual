<script lang="ts">
  import type { Report } from './types';
  import { money } from './format';
  import { get, peek } from './api';
  import { cumulative } from './charts';
  export let budget: number;
  export let today: string;
  export let unit: 'month' | 'week' = 'month';
  export let revision = 0;
  let report: Report | null = null;
  let token = 0;
  async function load(u: string, day: string, _v: number) {
    const id = ++token;
    report = peek<Report>('reports', { period: u, date: day }) ?? report;
    try {
      const data = await get<Report>('reports', { period: u, date: day });
      if (id === token) report = data;
    } catch {
      if (id === token) report = null;
    }
  }
  $: void load(unit, today, revision);
  const W = 340, H = 132, L = 6, R = 334, T = 14, B = 104;
  $: days = !report ? 0 : unit === 'week' ? 7 : new Date(Date.UTC(Number(report.start.slice(0, 4)), Number(report.start.slice(5, 7)), 0)).getUTCDate();
  $: spent = report ? cumulative(report.series.filter((p) => p.date <= today).map((p) => p.amount)) : [];
  $: ceiling = Math.max(budget, ...spent, 1);
  $: x = (i: number) => L + ((R - L) * i) / Math.max(1, days);
  $: y = (v: number) => B - ((B - T) * v) / ceiling;
  $: nowIdx = spent.length - 1;
  $: pace = budget > 0 && days ? Math.round((budget * nowIdx) / days) : 0;
  $: gap = spent.length ? spent[nowIdx] - pace : 0;
  $: line = spent.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('');
  $: shade = spent.length > 1
    ? line + spent.map((_, i) => 'L' + x(nowIdx - i).toFixed(1) + ' ' + y((budget * (nowIdx - i)) / days).toFixed(1)).join('') + 'Z'
    : '';
  const dayName = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  $: first = report ? new Date(report.start + 'T12:00:00Z') : null;
  $: monthShort = first ? first.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }) : '';
</script>

{#if report && budget > 0 && days}
  <figure class="pace" aria-label={'Spending against an even pace: ' + money(spent[nowIdx]) + ' spent, ' + money(pace) + ' would be even'}>
    <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-hidden="true">
      <text x={R} y="10" text-anchor="end" class="pt">{money(budget)} {unit === 'week' ? 'a week' : 'budget'}</text>
      <path d={shade} class="pshade" class:behind={gap <= 0} />
      <line x1={x(0)} y1={y(0)} x2={x(days)} y2={y(budget)} class="ppace" />
      <text x={x(days * 0.8)} y={y(budget * 0.8) + 18} text-anchor="middle" class="pt">Even pace</text>
      <path d={line} class="pline" pathLength="1" />
      <line x1={x(nowIdx)} x2={x(nowIdx)} y1={T} y2={B} class="pnow" />
      <circle cx={x(nowIdx)} cy={y(spent[nowIdx])} r="5" class="pdot" />
      {#if gap > 0}<text x={x(nowIdx) - 10} y={Math.max(T + 8, y(spent[nowIdx]) - 8)} text-anchor="end" class="pgap">{money(gap)} ahead of pace</text>{/if}
      <text x={L} y={H - 6} class="pt">{unit === 'week' ? dayName[0] : '1 ' + monthShort}</text>
      <text x={x(nowIdx)} y={H - 6} text-anchor="middle" class="pt now">Today</text>
      {#if days - nowIdx > 3}<text x={R} y={H - 6} text-anchor="end" class="pt">{unit === 'week' ? dayName[6] : days + ' ' + monthShort}</text>{/if}
    </svg>
  </figure>
{/if}

<style>
  .pace { margin: 16px 0 0; }
  svg { width: 100%; display: block; overflow: visible; }
  .pt { font-size: 12px; fill: var(--muted); font-weight: 600; }
  .pt.now { fill: var(--ink); font-weight: 800; }
  .pgap { font-size: 13px; fill: var(--amber); font-weight: 800; }
  .ppace { stroke: var(--muted); stroke-width: 1.5; stroke-dasharray: 3 5; }
  .pline { fill: none; stroke: var(--ink); stroke-width: 3; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 0; animation: draw 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) backwards; }
  @keyframes draw { from { stroke-dashoffset: 1; } }
  .pshade { fill: color-mix(in srgb, var(--bar-gold) 33%, transparent); }
  .pshade.behind { fill: color-mix(in srgb, var(--bar-green) 27%, transparent); }
  .pnow { stroke: var(--line); stroke-width: 1; }
  .pdot { fill: var(--ink); stroke: var(--bg); stroke-width: 3; }
</style>
