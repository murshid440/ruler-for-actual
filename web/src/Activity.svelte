<script lang="ts">
  import type { Boot, Filters, Row, Transactions } from './types';
  import { get, errorText } from './api';
  import { money, delta, shift, monthName } from './format';
  import Icon from './Icon.svelte';
  import Rows from './Rows.svelte';
  import Month from './Month.svelte';
  import { onDestroy } from 'svelte';
  export let b: Boot;
  export let filters: Filters;
  export let open: (r: Row) => void;
  export let revision: number;
  let q = filters.q ?? '',
    accountId = filters.accountId ?? '',
    categoryId = filters.categoryId ?? '',
    kind = filters.kind ?? '';
  let month = filters.month || b.today.slice(0, 7);
  let all = false,
    expanded = !!(accountId || categoryId || kind),
    loading = false,
    err = '';
  let data: Transactions | null = null;
  let timer: ReturnType<typeof setTimeout>;
  let series = 0;
  const update = (query: Filters, version: number) => {
    clearTimeout(timer);
    series++;
    loading = true;
    err = '';
    data = null;
    timer = setTimeout(() => void fetchRows(query, series), query.q ? 220 : 0);
  };
  async function fetchRows(query: Filters, at: number, offset = 0) {
    loading = true;
    err = '';
    try {
      const result = await get<Transactions>(!query.month ? 'transactions' : 'search', {
        ...query,
        offset,
        limit: 40,
      });
      if (at === series)
        data = offset && data ? { ...result, rows: data.rows.concat(result.rows) } : result;
    } catch (e) {
      if (at === series) err = errorText(e);
    } finally {
      if (at === series) loading = false;
    }
  }
  $: query = { q: q.trim(), month: all ? '' : month, accountId, categoryId, kind };
  $: update(query, revision);
  onDestroy(() => {
    series++;
    clearTimeout(timer);
  });
</script>

<div class="bar">
  <label class="search">
    <Icon name="search" size={19} /><input
      type="search"
      bind:value={q}
      placeholder="Merchant, category or account"
      maxlength="100"
      aria-label="Search activity"
    />
  </label>
  <button
    aria-label="Filters"
    class="iconbutton"
    aria-expanded={expanded}
    class:selected={expanded || accountId || categoryId || kind || all}
    on:click={() => (expanded = !expanded)}
  >
    <Icon name="settings" />
  </button>
</div>
{#if expanded}
  <div class="card pad">
    <div class="fieldpair">
      <label>
        Account<select bind:value={accountId}>
          <option value="">All accounts</option>{#each b.accounts as a}<option value={a.id}>
              {a.name}
            </option>{/each}
        </select>
      </label>
      <label>
        Category<select bind:value={categoryId}>
          <option value="">All categories</option>{#each b.categories as c}<option value={c.id}>
              {c.name}
            </option>{/each}
        </select>
      </label>
    </div>
    <label>
      Type<select bind:value={kind}>
        <option value="">All entries</option><option value="expense">Spending</option><option
          value="income"
        >
          Income
        </option><option value="transfer">Transfers</option><option value="pending">In review</option>
      </select>
    </label>
    <div class="bar">
      <label class="check"><input type="checkbox" bind:checked={all} />All time</label>
      <button
        class="text"
        on:click={() => {
          q = accountId = categoryId = kind = '';
          all = false;
          month = b.today.slice(0, 7);
        }}
      >
        Clear filters
      </button>
    </div>
  </div>
{/if}
{#if !all}<Month bind:month max={b.today.slice(0, 7)} />{:else}<h2>All time</h2>{/if}
{#if data}
  <div class="summary">
    <small>
      {data.count}
      {data.count === 1 ? 'result' : 'results'}{!['transfer', 'pending'].includes(kind)
        ? ' · ' + (kind === 'income' ? 'Income' : 'Net spending')
        : ''}
    </small>
    {#if !['transfer', 'pending'].includes(kind)}
      <h3>{money(data.total, true)}</h3>
      {#if !all}<span>
          {delta(data.total, data.previous)} vs {month === b.today.slice(0, 7)
            ? 'the same days in '
            : ''}{monthName(shift(month, 'month', -1))}
        </span>{/if}
    {:else}<span>
        {kind === 'transfer' ? 'Transfers do not count as spending.' : 'Not included in booked spending.'}
      </span>{/if}
  </div>
  <div class="card activity">
    <Rows rows={data.rows} {open} grouped />
  </div>
  {#if data.rows.length < data.count}<button
      class="secondary"
      disabled={loading}
      on:click={() => fetchRows(query, series, data?.rows.length)}
    >
      Show more
    </button>{/if}
{/if}
{#if err}<p role="alert" class="error">{err}</p>
  <button class="secondary" on:click={() => update(query, revision)}>Retry</button>{/if}
{#if loading}<div class="skel" aria-busy="true" role="status"><span></span><span></span><span></span><span class="sr">Loading activity</span></div>{/if}
