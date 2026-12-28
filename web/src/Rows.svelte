<script lang="ts">
  import { money, fmtDate } from './format';
  import Glyph from './Glyph.svelte';
  import type { Row } from './types';
  export let rows: Row[];
  export let open: (r: Row) => void;
  export let grouped = false;
</script>

{#each rows as r, i}
  {#if grouped && (i === 0 || r.date !== rows[i - 1].date)}<h3 class="datebar">
      {fmtDate(r.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
    </h3>{/if}
  <button class="row" class:undone={r.undone} on:click={() => open(r)}>
    <Glyph
      name={r.category}
      icon={r.kind === 'income' ? 'income' : r.kind === 'transfer' ? 'activity' : ''}
    />
    <span class="grow">
      <strong>{r.merchant}</strong><small>
        {r.kind === 'transfer' ? r.account + ' → ' + r.toAccount : r.category + ' · ' + r.account}{r.curve
          ? ' via Curve'
          : ''}
      </small>
    </span>
    <span class="right">
      <strong class:good={r.kind === 'income' || r.amount < 0}>
        {r.kind === 'income' || r.amount < 0 ? '+' : r.kind === 'transfer' ? '' : '−'}{money(
          Math.abs(r.amount),
          true,
        )}
      </strong>
      <small class:warn={r.pending}>
        {r.undone
          ? 'Undone'
          : r.pending
            ? 'In review'
            : r.kind === 'transfer'
              ? 'Transfer'
              : fmtDate(r.date)}
      </small>
    </span>
  </button>
{:else}
  <p class="empty">No entries to show.</p>
{/each}
