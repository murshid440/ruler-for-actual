<script lang="ts">
  import type { Go } from './types';
  import type { RulerData } from './ruler';
  import { categoryStyle, categoryName } from './format';
  export let r: RulerData;
  export let go: Go;
  export let today: string;
  const dayName = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const END = 87.3;
  const x = (d: number) => (d / r.daysInMonth) * END + '%';
  $: monthName = new Date(today + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  // Labels clear of the Today flag: week shows every day name, month 1, 7, 14 and the last day.
  $: labels = (r.unit === 'week' ? [1, 2, 3, 4, 5, 6, 7] : [1, 7, 14, r.daysInMonth]).filter((t) =>
    r.unit === 'week' ? t !== r.day && t !== r.day + 1 : Math.abs(t - r.day) > 2 || t === r.daysInMonth,
  );
</script>

<div class="tape">
  <div class="scale" aria-hidden="true">
    {#each Array.from({ length: r.daysInMonth + 1 }, (_, i) => i) as i}
      <span class="tk" class:m={r.unit === 'week' || [0, 7, 14, 21, r.daysInMonth].includes(i)} style:left={x(i)}></span>
    {/each}
    {#each labels as t}
      <span class="lbl" class:first={t === 1 && r.unit === 'month'} style:left={t === 1 && r.unit === 'month' ? '16px' : x(r.unit === 'week' ? t - 0.5 : t)}>{r.unit === 'week' ? dayName[t - 1] : t === r.daysInMonth ? r.daysInMonth + ' ' + monthName : t}</span>
    {/each}
  </div>
  {#if r.bands.length && r.bands.some((x) => x.state !== 'none')}
    <span class="flag" aria-hidden="true" style:left={'max(32px, ' + x(r.day) + ')'}>Today</span>
    <span class="now" style:left={x(r.day)} aria-hidden="true"></span>
  {/if}
  <ul class="lanes">
    {#each r.bands as b}
      {@const f = Math.min(100, b.ratio * END)}
      {@const words = f > 8 && f < 30 && b.state !== 'none' ? b.label.split(' of ')[0] : b.label}
      <li>
        <button
          class="lane"
          style:--c={categoryStyle(b.c.name).color}
          style:--h={b.height + 'px'}
          style:--f={f + '%'}
          style:--t={r.frac * END + '%'}
          aria-label={categoryName(b.c.name) + ': ' + b.label + (b.state === 'over' ? ', over budget' : b.state === 'ahead' ? ', ahead of pace' : '') + '. Show details'}
          on:click={() => go('category', { categoryId: b.c.id })}
        >
          <span class="lbase" aria-hidden="true"><b>{categoryName(b.c.name)}</b><small>{words}</small></span>
          {#if b.state !== 'none'}
            <span class="lfill" aria-hidden="true" class:striped={b.ahead > 0}><b>{categoryName(b.c.name)}</b><small>{words}</small></span>
          {/if}
        </button>
      </li>
    {:else}<li class="pad">No spending yet this {r.unit}.</li>{/each}
  </ul>
</div>
<p class="key">Striped means spent ahead of pace.</p>

<style>
  .tape { position: relative; margin: 16px calc(var(--gutter) * -1) 0; }
  .scale { position: relative; height: 46px; color: var(--muted); font-size: 13px; }
  .scale .tk { position: absolute; bottom: 0; width: 1px; height: 6px; background: var(--muted); transform: none; }
  .scale .tk.m { height: 11px; background: var(--ink); }
  .scale .lbl { position: absolute; bottom: 14px; transform: translateX(-50%); white-space: nowrap; }
  .scale .lbl.first { transform: none; }
  .flag { position: absolute; top: 0; transform: translateX(-50%); z-index: 4; padding: 0 9px; border-radius: 5px; background: var(--ink); color: var(--paper); font-size: 13px; font-weight: 700; line-height: 22px; }
  .now { position: absolute; top: 20px; bottom: 0; z-index: 3; width: 3px; margin-left: -1.5px; background: var(--ink); pointer-events: none; }
  .lanes { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
  .lanes .pad { padding: 8px 17px; color: var(--muted); }
  .lane { position: relative; display: block; width: 100%; height: var(--h); padding: 0; overflow: hidden; border: 0; border-radius: 0; color: inherit; font: inherit; text-align: left; background: linear-gradient(90deg, var(--low) 87.3%, transparent 87.3%); }
  .lane .lbase, .lane .lfill { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; padding-left: 16px; line-height: 1.18; }
  .lane .lbase { color: var(--ink); }
  .lane .lfill { isolation: isolate; color: var(--on-fill); background: var(--c); clip-path: inset(0 calc(100% - var(--f)) 0 0 round 0 5px 5px 0); }
  .lane .lfill.striped::before { content: ''; position: absolute; z-index: -1; inset: 0 0 0 var(--t); background: repeating-linear-gradient(115deg, var(--stripe) 0 2px, transparent 2px 7px); }
  .lane .lbase small { color: var(--ink); }
  .lane .lfill small { color: var(--on-fill); }
  .lane b { font-size: 16px; font-weight: 700; }
  .lane small { font-size: 14px; font-weight: 550; }
  .lane:focus-visible { outline-offset: -3px; z-index: 5; }
  .key { margin: 4px 0 14px; color: var(--muted); font-size: 12px; }
</style>
