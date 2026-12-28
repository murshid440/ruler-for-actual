<script lang="ts">
  import type { Overview, Go } from './types';
  import { money, ratio, days, categoryStyle } from './format';
  import Icon from './Icon.svelte';
  export let o: Overview;
  export let pocket: boolean;
  export let go: Go;
  let open = false;
  $: bands = [
    {
      name: 'Everyday',
      value: o.spent,
      goal: o.budget,
      color: 'var(--ring-red)',
      desc: 'spent',
      route: 'budgets' as const,
    },
    {
      name: 'Bills',
      value: o.billsPaid,
      goal: o.billsPaid + o.billsDue,
      color: 'var(--ring-purple)',
      desc: 'paid',
      route: 'bills' as const,
    },
    {
      name: 'Saved',
      value: o.saved,
      goal: o.goal,
      color: 'var(--lime)',
      desc: 'forecast',
      route: 'income' as const,
    },
  ];
  $: top = o.categories
    .filter((c) => !c.fixed && !c.income && c.spent > 0)
    .sort((a, b) => b.spent - a.spent);
  $: total = top.reduce((n, c) => n + c.spent, 0);
  $: slices = [
    ...top.slice(0, 5),
    ...(top.length > 5
      ? [{ name: 'Other', id: '', spent: top.slice(5).reduce((n, c) => n + c.spent, 0) }]
      : []),
  ];
</script>

<section class="hero" aria-label={pocket ? 'Everyday spending' : 'Monthly progress'}>
  {#if !pocket}
    <div class="halo">
      <svg
        viewBox="0 0 256 256"
        role="img"
        aria-label={bands
          .map((b) => b.name + ': ' + money(b.value, true) + ' of ' + money(b.goal, true))
          .join(', ')}
      >
        {#each bands as b, i}
          {@const r = 118 - 17 * i}
          {@const p = ratio(b.value, b.goal)}
          <circle
            cx="128"
            cy="128"
            {r}
            stroke={b.color}
            stroke-opacity="0.16"
            stroke-width="12"
            fill="none"
          />
          {#if p > 0}
            <circle
              cx="128"
              cy="128"
              {r}
              stroke={b.color}
              stroke-width="12"
              stroke-linecap="round"
              transform="rotate(-90 128 128)"
              stroke-dasharray={p * 2 * Math.PI * r + ' ' + 2 * Math.PI * r}
              fill="none"
            />
            <circle
              cx={128 + Math.sin(p * 2 * Math.PI) * r}
              cy={128 - Math.cos(p * 2 * Math.PI) * r}
              r="2.2"
              fill="var(--ring-core)"
            />
          {/if}
        {/each}
      </svg>
      <button class="middle" aria-expanded={open} on:click={() => (open = !open)}>
        <span>Safe today <Icon name="info" size={13} /></span>
        <strong class:smallnum={o.safeToday >= 100000 || o.safeToday % 100 !== 0}>
          {money(o.safeToday, o.safeToday % 100 !== 0)}
        </strong>
        <span>{days(o.daysLeft)} left</span>
      </button>
    </div>
    {#if open}
      <p class="explainer">
        {money(o.budget, true)} budget − {money(o.spent, true)} spent − {money(o.reserved, true)} in Drafts =
        {money(o.left, true)} left. Spread over {days(o.daysLeft)}, including today. Bills are separate.
      </p>
    {/if}
    <div class="legend">
      {#each bands as band}
        <button on:click={() => go(band.route)}>
          <span><i style:background={band.color}></i>{band.name}</span>
          <strong>{money(band.value)}</strong>
          <small>
            {band.name === 'Bills'
              ? money(o.billsDue) + ' due'
              : band.name === 'Saved'
                ? 'of ' + money(o.goal) + ' goal'
                : 'of ' + money(o.budget)}
          </small>
        </button>
      {/each}
    </div>
  {:else}
    <div class="halo pocket">
      <svg viewBox="0 0 256 256" aria-hidden="true">
        <circle cx="128" cy="128" r="109" fill="none" stroke="var(--ring-track)" stroke-width="26" />
        {#each slices as slice, i}
          {@const p = slice.spent / total}
          {@const offset = slices.slice(0, i).reduce((n, c) => n + c.spent / total, 0)}
          <circle
            cx="128"
            cy="128"
            r="109"
            transform="rotate(-90 128 128)"
            fill="none"
            stroke={categoryStyle(slice.name).color}
            stroke-width="26"
            stroke-dasharray={Math.max(0.5, 2 * Math.PI * 109 * p - 3) + ' ' + 2 * Math.PI * 109}
            stroke-dashoffset={-offset * 2 * Math.PI * 109}
          />
        {/each}
      </svg>
      <button class="middle" on:click={() => go('budgets')}>
        <span>Everyday left</span>
        <strong class="smallnum">{money(o.left, true)}</strong>
        <span>{money(o.spent)} of {money(o.budget)}</span>
      </button>
    </div>
    <div class="slices">
      {#each slices as c}
        <button on:click={() => (c.id ? go('category', { categoryId: c.id }) : go('budgets'))}>
          <i style:background={categoryStyle(c.name).color}></i>{c.name} <b>{money(c.spent)}</b>
        </button>
      {/each}
    </div>
    <button class="pocketbills" on:click={() => go('bills')}>
      Bills & tax · {money(o.billsPaid)} paid · {money(o.billsDue)} due <Icon name="chevron" size={15} />
    </button>
  {/if}
</section>
