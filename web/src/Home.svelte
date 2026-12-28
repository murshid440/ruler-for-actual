<script lang="ts">
  import type { Go, Overview, StartEntry } from './types';
  import { money, days, delta, monthName, categoryName } from './format';
  import Hero from './Hero.svelte';
  import Ruler from './Ruler.svelte';
  import Icon from './Icon.svelte';
  import Glyph from './Glyph.svelte';
  import BudgetRow from './BudgetRow.svelte';
  import { onMount } from 'svelte';
  import { below } from './period';
  import { get, ApiError } from './api';
  import { demoView, type View as PotsView } from './pots';
  export let o: Overview;
  export let go: Go;
  export let entry: StartEntry;
  export let pocket: boolean;
  export let ruler = false;
  export let today = '';
  export let revision = 0;
  export let draftCount: number;
  export let hidden: string[] = [];
  $: categories = o.categories.filter((c) => !c.income && !c.fixed).sort((a, b) => b.spent - a.spent);
  let potsTotal: number | null = null,
    potsSample = false;
  onMount(async () => {
    try {
      potsTotal = (await get<PotsView>('pots')).total_saved;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        potsTotal = demoView(today || new Date().toISOString().slice(0, 10)).total_saved;
        potsSample = true;
      }
    }
  });
  let showMore = false;
  $: gifts = o.accounts.filter((a) => a.gift);
  const links = [
    ['networth', 'Net worth', 'wallet', 'var(--wallet)'],
    ['pots', 'Savings pots', 'target', 'var(--savings)'],
    ['income', 'Income & savings', 'income', 'var(--savings)'],
    ['bills', 'Bills & tax', 'bill', 'var(--bill)'],
    ['subscriptions', 'Subscriptions & recurring', 'repeat', 'var(--repeat)'],
    ['accounts', 'All accounts', 'wallet', 'var(--wallet)'],
  ] as const;
</script>

<div class="homegrid">
  <div class="block">
    {#if ruler}<Ruler {o} {go} {today} {revision} below={$below} />{:else}<Hero {o} {pocket} {go} />{/if}
    {#if ruler}
      <button class="quietrow" on:click={() => go('pots')}>
        <Icon name="target" size={18} /><span class="grow">Savings pots</span>{#if potsTotal !== null}<b>{money(potsTotal)}</b>{#if potsSample}<small>sample</small>{/if}{/if}<Icon name="chevron" size={16} />
      </button>
    {/if}
    {#if pocket && !ruler}
      <button class="split card" on:click={() => go('budgets')}>
        <span><b>{money(o.safeToday, o.safeToday % 100 !== 0)}</b><small>Safe today</small></span>
        <span><b>{o.daysLeft}</b><small>Days left</small></span>
        <span><b>{money(Math.abs(o.pace))}</b><small>{o.pace > 0 ? 'Over' : 'Under'} pace</small></span>
      </button>
    {/if}
    {#if o.inboxCount || draftCount}
      <button class="card row emphasis" on:click={() => go('inbox')}>
        <Glyph icon="inbox" color="var(--ring-purple)" />
        <span class="grow">
          <strong>{o.inboxCount ? o.inboxCount + ' to review' : 'Saved drafts'}</strong>
          <small>
            {o.reserved ? money(o.reserved, true) + ' set aside' : ''}{o.reserved && draftCount
              ? ' · '
              : ''}{draftCount ? draftCount + ' draft' + (draftCount > 1 ? 's' : '') : ''}{!draftCount &&
            !o.reserved
              ? 'Check captured entries'
              : ''}
          </small>
        </span>
        <Icon name="chevron" size={17} />
      </button>
    {/if}
    {#if !ruler}
    <div class="heading">
      <h2>Streaks</h2>
      <button class="text" on:click={() => go('streaks')}>See all <Icon name="chevron" size={14} /></button>
    </div>
    <div class="duo">
      <button class="card streak warm" on:click={() => go('streaks')}>
        <Icon name="flame" size={26} /><strong>{days(o.streaks.noTakeaway)}</strong><small>
          No takeaway
        </small>
      </button>
      <button class="card streak cool" on:click={() => go('streaks')}>
        <Icon name="target" size={26} /><strong>{days(o.streaks.underSafe)}</strong><small>
          Within daily spend
        </small>
      </button>
    </div>
    <button class="row recap" on:click={() => go('recap', { month: o.recapMonth })}>
      <Icon name="star" size={27} /><span class="grow">
        <strong>{monthName(o.recapMonth)} in a minute</strong><small>Your monthly recap</small>
      </span><Icon name="arrow" size={19} />
    </button>
    {/if}
    {#if !ruler}<div class="heading">
      <h2>Month so far</h2>
      <button class="text" on:click={() => go('trends')}>Reports <Icon name="chevron" size={14} /></button>
    </div>
    <button class="card pad compare" on:click={() => go('trends')}>
      <strong>{delta(o.spent, o.previous)}</strong><small>
        Everyday spending vs the same days last month
      </small>
      {#each [o.spent, o.previous] as value, i}
        <span class="compareline">
          <span>{i ? 'Last' : 'This'}</span><span class="meter">
            <span
              class:prior={i === 1}
              style:width={(Math.max(0, value) / Math.max(o.spent, o.previous, 1)) * 100 + '%'}
            ></span>
          </span><b>{money(value)}</b>
        </span>
      {/each}
    </button>{/if}
  </div>
  <div class="block">
    {#if !ruler}<div class="heading">
      <h2>Everyday categories</h2>
      <button class="text" on:click={() => go('budgets')}>All <Icon name="chevron" size={14} /></button>
    </div>
    <div class="card">
      {#each categories.slice(0, 6) as c}
        <BudgetRow {go} {c} compact />
      {:else}<p class="pad">Add spending categories in Actual Budget to see them here.</p>{/each}
    </div>{/if}
    {#if gifts.length && (!ruler || showMore)}
      <div class="heading">
        <h2>Gift cards</h2>
        <button class="text" on:click={() => go('giftcards')}>
          Manage <Icon name="chevron" size={14} />
        </button>
      </div>
      <div class="giftgrid">
        {#each gifts as a, i}
          <button
            class={'gift g' + (i % 3)}
            aria-label={'Spend from ' + a.name + ' · ' + money(a.balance, true)}
            on:click={() => entry({ accountId: a.id, merchant: categoryName(a.name) })}
          >
            <Icon name="gift" size={18} /><span>{categoryName(a.name)}</span><b>{money(a.balance, true)}</b>
          </button>
        {/each}
      </div>
    {/if}
    {#if ruler}
      <button class="card row moretoggle" aria-expanded={showMore} on:click={() => (showMore = !showMore)}>
        <strong class="grow">More</strong><small>Streaks, recap, gift cards, bills, settings</small>
        <Icon name={showMore ? 'down' : 'chevron'} size={16} />
      </button>
    {:else}<div class="heading"><h2>More</h2></div>{/if}
    {#if !ruler || showMore}<div class="card">
      {#if ruler}
        <button class="row" on:click={() => go('streaks')}>
          <Glyph icon="flame" color="var(--streak)" /><strong class="grow">Streaks</strong><Icon name="chevron" size={16} />
        </button>
        <button class="row" on:click={() => go('recap', { month: o.recapMonth })}>
          <Glyph icon="star" color="var(--wallet)" /><strong class="grow">{monthName(o.recapMonth)} in a minute</strong><Icon name="chevron" size={16} />
        </button>
      {/if}
      {#each links.filter((l) => !hidden.includes(l[0]) && !(ruler && l[0] === 'pots')) as l}
        <button class="row" on:click={() => go(l[0])}>
          <Glyph icon={l[2]} color={l[3]} /><strong class="grow">{l[1]}</strong><Icon
            name="chevron"
            size={16}
          />
        </button>
      {/each}
      <button class="row" on:click={() => go('settings')}>
        <Glyph icon="settings" color="var(--settings)" /><strong class="grow">Settings</strong><Icon name="chevron" size={16} />
      </button>
    </div>{/if}
  </div>
</div>
