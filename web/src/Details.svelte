<script lang="ts">
  import type {
    Boot,
    Overview,
    Bill,
    CategoryDetail,
    Recap,
    Row,
    Filters,
    Go,
    Route,
    StartEntry,
    Category,
    Draft,
  } from './types';
  import {
    money,
    fmtDate,
    shift,
    days,
    monthName,
    ratio,
    categoryStyle,
    pace,
    categoryName,
  } from './format';
  import { get, post, peek, errorText } from './api';
  import Icon from './Icon.svelte';
  import Glyph from './Glyph.svelte';
  import Rows from './Rows.svelte';
  import Moves from './Moves.svelte';
  import Month from './Month.svelte';
  import BudgetRow from './BudgetRow.svelte';
  import RulerTape from './RulerTape.svelte';
  import { rulerData } from './ruler';
  export let b: Boot;
  export let o: Overview;
  export let route: Route;
  export let go: Go;
  export let filters: Filters;
  export let entry: StartEntry;
  export let open: (r: Row) => void;
  export let revision: number;
  export let saved: (text: string) => void;
  export let drafts: (Draft & { id: string })[];
  export let local: number;
  let max = route === 'recap' ? o.recapMonth : b.today.slice(0, 7);
  let month = filters.month || max;
  let error = '',
    busy = false,
    n = 0,
    retry = 0;
  let detail: CategoryDetail | null = null;
  let budgetText = '',
    budgetError = '',
    saving = false;
  let budgetFor = '', budgetEdited = false;
  function fill(d: CategoryDetail, m: string) {
    const key = d.category.id + '|' + m;
    if (budgetFor === key && budgetEdited) return;
    budgetEdited = false;
    budgetFor = key;
    budgetText = d.category.budget > 0 ? String(d.category.budget / 100) : '';
  }
  async function saveBudget(count: number) {
    if (!detail) return;
    // A comma followed by one or two digits at the end is a decimal comma (400,50); otherwise commas separate thousands.
    const raw = budgetText.trim().replace(/^£/, '');
    let t = raw;
    if (/^\d+,\d{1,2}$/.test(raw)) t = raw.replace(',', '.');
    else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw)) t = raw.replace(/,/g, '');
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) {
      budgetError = 'Enter an amount like 400 or 400.50. Use 0 for no budget.';
      return;
    }
    const amount = Math.round(Number(t) * 100);
    saving = true;
    budgetError = '';
    try {
      await post('budget', { month, categoryId: detail.category.id, amount, months: count });
      budgetEdited = false;
      saved(detail.category.name + ' budget set to ' + money(amount, amount % 100 !== 0) + (count > 1 ? ' for ' + count + ' months' : ''));
      retry++;
    } catch (e) {
      budgetError = errorText(e);
    } finally {
      saving = false;
    }
  }
  let budget: Category[] = [];
  let income: {
    income: number;
    saved: number;
    goal: number;
    nextPayday: string | null;
    rows: Row[];
  } | null = null;
  let recurring: { paid: number; due: number; monthly: number; yearly: number; items: Bill[] } | null =
    null;
  let inbox: Row[] = [];
  let recap: Recap | null = null;
  async function update(page: string, m: string, id: string | undefined, version: number, attempt: number) {
    const check = ++n;
    // Show the last answer straight away when there is one, then refresh behind it.
    const seenBudget = page === 'budgets' ? peek<{ categories: Category[] }>('budgets', { month: m }) : undefined;
    const seenDetail = page === 'category' ? peek<CategoryDetail>('categories/' + encodeURIComponent(id ?? ''), { month: m }) : undefined;
    if (seenBudget) budget = seenBudget.categories;
    if (page === 'category') {
      detail = seenDetail ?? null;
      if (seenDetail) fill(seenDetail, m);
      else budgetFor = '';
    }
    busy = !(seenBudget || seenDetail);
    error = '';
    try {
      const query = { month: m };
      if (page === 'budgets') {
        const data = await get<{ categories: Category[] }>('budgets', query);
        if (check === n) budget = data.categories;
      } else if (page === 'bills' || page === 'subscriptions') {
        const data = await get<NonNullable<typeof recurring>>(page, page === 'bills' ? query : {});
        if (check === n) recurring = data;
      } else if (page === 'category') {
        const data = await get<CategoryDetail>('categories/' + encodeURIComponent(id ?? ''), query);
        if (check === n) {
          detail = data;
          fill(data, m);
        }
      } else if (page === 'income') {
        const data = await get<NonNullable<typeof income>>(page, query);
        if (check === n) income = data;
      } else if (page === 'recap') {
        const data = await get<Recap>(page, query);
        if (check === n) recap = data;
      } else if (page === 'inbox') {
        const data = await get<{ items: Row[] }>('inbox');
        if (check === n) inbox = data.items;
      }
    } catch (e) {
      if (check === n) error = errorText(e);
    } finally {
      if (check === n) busy = false;
    }
  }
  $: update(route, month, filters.categoryId, revision, retry);
  $: everyday = budget.filter((c) => !c.fixed && !c.income);
  $: allocated = everyday.reduce((n, c) => n + c.budget, 0);
  $: spent = everyday.reduce((n, c) => n + c.spent, 0);
</script>

{#if ['budgets', 'bills', 'category', 'income', 'recap'].includes(route)}
  <Month bind:month max={route === 'bills' ? shift(max, 'month', 12) : max} />
{/if}
{#if error}
  <p role="alert" class="error">{error}</p>
  <button class="secondary" on:click={() => retry++}>Retry</button>
{:else if busy}<div class="skel" aria-busy="true" role="status"><span></span><span></span><span></span><span class="sr">Loading</span></div>
{:else if route === 'budgets'}
  <div class="summary">
    {#if allocated > 0}
      {@const reviewed = month === o.month ? o.reserved : 0}
      {@const left = allocated - spent - reviewed}
      <h3 class="blt">{money(Math.abs(left), true)} {left >= 0 ? 'left' : 'over'} <span>of {money(allocated, true)}</span></h3>
      <div class="bmeter" role="img" aria-label={money(spent, true) + ' spent of ' + money(allocated, true)}>
        <span class="bs" style:width={ratio(spent, allocated) * 100 + '%'}></span>
        {#if reviewed > 0}<span class="br" style:width={Math.min(ratio(reviewed, allocated), 1 - ratio(spent, allocated)) * 100 + '%'}></span>{/if}
      </div>
      <span class="bcap">{money(spent, true)} spent{reviewed > 0 ? ', ' + money(reviewed, true) + ' waiting for review' : ''}</span>
    {:else}
      <small>Everyday spending</small>
      <h3>{money(spent, true)}</h3>
      <span>No budgets set yet. Open a category below and set its budget.</span>
    {/if}
  </div>
  {#each [false, true] as fixed}
    <div class="heading">
      <h2>{fixed ? 'Bills & fixed costs' : 'Everyday'}</h2>
      {#if fixed}<button class="text" on:click={() => go('bills', { month })}>
          Schedules <Icon name="chevron" size={15} />
        </button>{/if}
    </div>
    {#if !fixed && month === o.month && o.budget > 0}
      <RulerTape r={rulerData({ ...o, categories: budget }, 'month')} {go} today={b.today} />
    {:else}
    <div class="card">
      {#each budget.filter((c) => c.fixed === fixed && !c.income).sort((a, b) => b.spent - a.spent) as c}
        <BudgetRow {c} {go} {month} />
      {:else}<p class="empty">No categories.</p>{/each}
    </div>
    {/if}
  {/each}
  <small>Edit amounts and categories in Actual Budget.</small>
{:else if route === 'category' && detail}
  {@const c = detail.category}
  <div class="summary">
    <small>{c.name}{c.budget > 0 ? ' · ' + pace(c) : ''}</small>
    <h3>{money(c.spent, true)}</h3>
    <span>{c.budget > 0 ? 'of ' + money(c.budget, true) + ' · ' + money(Math.abs(c.left), true) + (c.left < 0 ? ' over' : ' left') : 'No budget set'}</span>
    <div class="meter">
      <span
        style:width={ratio(c.spent, c.budget) * 100 + '%'}
        style:background={categoryStyle(c.name).color}
      ></span>
    </div>
  </div>
  {#if !b.readOnly && month >= b.today.slice(0, 7)}
    <section class="card pad setbudget" aria-label="Set budget">
      <h2>Budget for {monthName(month)}</h2>
      <label>Amount in £<input bind:value={budgetText} on:input={() => (budgetEdited = true)} inputmode="decimal" placeholder="400" /></label>
      {#if budgetError}<p class="error" role="alert">{budgetError}</p>{/if}
      <div class="duo">
        <button class="primary" disabled={saving} on:click={() => saveBudget(1)}>Save for {monthName(month)}</button>
        <button class="secondary" disabled={saving} on:click={() => saveBudget(12)}>Keep for 12 months</button>
      </div>
      <small>Changes the budget in Actual Budget. Past months can't be changed.</small>
    </section>
  {/if}
  <div class="heading"><h2>Last six months</h2></div>
  <div class="card histogram">
    {#each detail.history as h}
      <button
        on:click={() => (month = h.month)}
        aria-label={monthName(h.month, true) + ' · ' + money(h.amount, true)}
      >
        <b>{money(h.amount)}</b>
        <span
          style:height={Math.max(
            2,
            85 * ratio(h.amount, Math.max(...detail.history.map((x) => x.amount))),
          ) + 'px'}
          class:current={h.month === month}
        ></span>
        <small>{fmtDate(h.month, { month: 'short' })}</small>
      </button>
    {/each}
  </div>
  {#each [detail.merchants, detail.methods] as group, i}
    <div class="heading"><h2>{i ? 'How you paid' : 'Merchants'}</h2></div>
    <div class="card">
      {#each group as part}
        <button
          class="row"
          disabled={i === 1}
          on:click={() => go('activity', { categoryId: c.id, q: part.name, month })}
        >
          <span class="grow">{part.name}</span><b>{money(part.amount, true)}</b>{#if !i}<Icon
              name="chevron"
              size={14}
            />{/if}
        </button>
      {:else}<p class="empty">Nothing this month.</p>{/each}
    </div>
  {/each}
  <div class="heading">
    <h2>Activity</h2>
    <button class="text" on:click={() => go('activity', { categoryId: c.id, month })}>
      All <Icon name="chevron" size={14} />
    </button>
  </div>
  <div class="card"><Rows rows={detail.rows.slice(0, 10)} {open} /></div>
{:else if (route === 'bills' || route === 'subscriptions') && recurring}
  {@const subs = route === 'subscriptions'}
  <div class="summary">
    <small>{subs ? 'Monthly recurring cost' : 'Still due'}</small>
    <h3>{money(subs ? recurring.monthly : recurring.due, true)}</h3>
    <span>
      {money(subs ? recurring.yearly : recurring.paid, true)}
      {subs ? 'per year' : 'paid this month'}
    </span>
  </div>
  <div class="heading"><h2>{subs ? 'Recurring costs' : 'Payment schedule'}</h2></div>
  <div class="card">
    {#each recurring.items as item}
      <details>
        <summary class="row">
          <Glyph icon={subs ? 'repeat' : 'calendar'} color="var(--calendar)" />
          <span class="grow">
            <strong>{item.name}</strong><small>{fmtDate(item.date)} · {item.account || 'Not linked'}</small>
          </span>
          <span class="right">
            <b>{money(item.amount, true)}</b><small
              class:good={item.status === 'Paid'}
              class:warn={item.status === 'Over'}
            >
              {item.status}
            </small>
          </span>
          <Icon name="down" size={16} />
        </summary>
        <div class="pad">
          {#if subs}<p>{money(item.monthly, true)} monthly · {money(item.yearly, true)} annually</p>{/if}
          {#if item.note}<p>{item.note}</p>{/if}
          <button
            class="text"
            on:click={() => go('activity', { q: item.name, month: month > o.month ? o.month : month })}
          >
            View merchant activity <Icon name="chevron" size={16} />
          </button>
        </div>
      </details>
    {:else}<p class="empty">No payments scheduled.</p>{/each}
  </div>
  {#if !subs}<button class="secondary" on:click={() => go('subscriptions')}>
      Subscriptions & recurring
    </button>{/if}
{:else if route === 'income' && income}
  <div class="summary">
    <small>Income received</small>
    <h3>{money(income.income, true)}</h3>
    <span>
      Next payday · {income.nextPayday
        ? fmtDate(income.nextPayday, { weekday: 'short', day: 'numeric', month: 'short' })
        : 'Not scheduled'}
    </span>
  </div>
  <div class="card pad">
    <h2>{month === o.month ? 'Projected savings' : 'Saved'}</h2>
    <h3 class="big">{money(income.saved, true)}</h3>
    <div class="meter"><span style:width={ratio(income.saved, income.goal) * 100 + '%'}></span></div>
    <small>
      {income.goal
        ? Math.round((income.saved * 100) / income.goal) + '% of ' + money(income.goal, true) + ' goal'
        : 'No savings target'}
    </small>
    <p>
      {month === o.month
        ? 'After paid and scheduled bills and the full everyday budget.'
        : 'Income less everyday spending and fixed costs.'}
    </p>
  </div>
  <div class="heading">
    <h2>Payments</h2>
    <button
      class="text"
      on:click={() => entry({ kind: 'income', categoryId: b.categories.find((c) => c.income)?.id })}
    >
      Add income <Icon name="plus" size={17} />
    </button>
  </div>
  <div class="card"><Rows rows={income.rows} {open} /></div>
{:else if route === 'inbox' || route === 'drafts'}
  {#if route === 'inbox'}
    <p class="description">
      Captured entries stay out of Actual until confirmed. External proposals require separate confirmation.
    </p>
    <div class="card"><Rows rows={inbox} {open} /></div>
  {/if}
  <div class="heading"><h2>Saved drafts</h2></div>
  {#if local}<p class="notice">{local} on this device. Reconnect to upload for review.</p>{/if}
  <div class="card">
    {#each drafts as d}
      <button class="row" on:click={() => entry(d, d.id)}>
        <Glyph icon="edit" color="var(--draft)" /><span class="grow">
          <strong>{d.merchant}</strong><small>{fmtDate(d.date)} · Preview draft</small>
        </span>
        <strong>{money(d.amount, true)}</strong><Icon name="chevron" size={16} />
      </button>
    {:else}<p class="empty">No saved drafts on the server.</p>{/each}
  </div>
{:else if route === 'giftcards' || route === 'accounts'}
  {#if route === 'giftcards'}<p class="description">
      Top-ups move money between accounts. Only purchases count as spending.
    </p>{/if}
  {#each o.accounts.filter((a) => route === 'accounts' || a.gift) as a, i}
    <section class={'account card pad g' + (i % 3)}>
      <div class="bar">
        <h2>{a.name}</h2>
        <Icon name={a.gift ? 'gift' : a.cash ? 'wallet' : 'card'} />
      </div>
      <h3 class="big">{money(a.balance, true)}</h3>
      <div class="actions">
        <button class="secondary" on:click={() => go('activity', { accountId: a.id })}>History</button>
        {#if a.gift}
          <button class="secondary" on:click={() => entry({ kind: 'transfer', toAccountId: a.id })}>
            Top up
          </button>
        {/if}
        <button
          class="primary"
          on:click={() => entry({ accountId: a.id, merchant: a.gift ? categoryName(a.name) : '' })}
        >
          Spend
        </button>
      </div>
    </section>
  {:else}<p class="empty">No linked accounts.</p>{/each}
{:else if route === 'streaks'}
  <div class="card pad">
    <Glyph icon="flame" color="var(--ring-red)" />
    <h3 class="big">{days(o.streaks.noTakeaway)}</h3>
    <h2>No takeaway</h2>
    <p>Consecutive days without a booked takeaway purchase, including today.</p>
  </div>
  <div class="card pad">
    <Glyph icon="target" color="var(--target)" />
    <h3 class="big">{days(o.streaks.underSafe)}</h3>
    <h2>Within daily spend</h2>
    <p>
      Days when spending stayed within the monthly everyday budget divided by days in the month. Safe today
      adjusts for your remaining budget instead.
    </p>
  </div>
  <button class="secondary" on:click={() => go('trends')}>Explore trends</button>
{:else if route === 'recap' && recap}
  <div class="summary">
    <small>{monthName(month)} in a minute</small>
    <h3>{money(recap.saved, true)}</h3>
    <span>Saved · {recap.savingsRate}% of income</span>
  </div>
  <div class="card pad">
    <dl>
      <dt>Income</dt>
      <dd>{money(recap.income, true)}</dd>
      <dt>Everyday</dt>
      <dd>{money(recap.spent, true)}</dd>
      <dt>Bills paid</dt>
      <dd>{money(recap.billsPaid, true)}</dd>
    </dl>
  </div>
  <Moves {month} rows={recap.movers} {go} />
  <div class="heading"><h2>Top merchants</h2></div>
  <div class="card">
    {#each recap.merchants as m}
      <button class="row" on:click={() => go('activity', { month, q: m.name })}>
        <span class="grow">{m.name}</span><strong>{money(m.amount, true)}</strong><Icon
          name="chevron"
          size={16}
        />
      </button>
    {:else}<p class="empty">No spending this month.</p>{/each}
  </div>
{/if}
