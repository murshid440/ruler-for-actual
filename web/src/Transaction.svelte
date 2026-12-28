<script lang="ts">
  import DemoNote from './DemoNote.svelte';
  import { onMount } from 'svelte';
  import { post, errorText, ApiError } from './api';
  import { money, fmtDate } from './format';
  import type { Boot, Row } from './types';
  import Icon from './Icon.svelte';
  export let row: Row;
  export let b: Boot;
  export let close: () => void;
  export let done: (text: string, row?: Row) => void;
  export let startUndo = false;
  let dialog: HTMLDialogElement;
  let closeButton: HTMLButtonElement;
  let note = row.note ?? '',
    categoryId = row.categoryId ?? '';
  let busy = false,
    error = '',
    mode: 'detail' | 'edit' | 'rule' | 'undo' = startUndo && row.canUndo ? 'undo' : 'detail';
  let duplicate = false,
    allowDuplicate = false;
  const external = row.pending && row.source === 'external';
  const categories = b.categories.filter((c) => c.income === (row.kind === 'income'));
  const editable = !row.undone && !external && row.kind !== 'transfer';
  async function save(matchExisting = false) {
    if (busy) return;
    error = '';
    busy = true;
    try {
      if (mode === 'rule') {
        await post('rules', { merchant: row.merchant, categoryId });
        done('Merchant rule created.');
      } else if (mode === 'undo') {
        await post('undo', { id: row.id });
        done('Undone. An opposite entry cancels it out.');
      } else if (row.pending) {
        const r = await post<{ row: Row }>(
          'inbox/' + encodeURIComponent(row.id) + '/confirm',
          matchExisting
            ? { matchExisting: true }
            : { ...(categoryId ? { categoryId } : {}), allowDuplicate },
        );
        done(matchExisting ? 'Matched to existing entry.' : 'Booked · ' + money(r.row.amount, true), r.row);
      } else {
        await post('edit', {
          id: row.id,
          ...(note !== row.note ? { note } : {}),
          ...(categoryId !== row.categoryId ? { categoryId } : {}),
        });
        done('Entry updated.');
      }
    } catch (e) {
      error = errorText(e);
      if (row.pending && e instanceof ApiError && /duplicate/i.test(e.code + ' ' + error)) duplicate = true;
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    if (import.meta.env.MODE === 'demo') closeButton.autofocus = true;
    dialog.showModal();
    return () => dialog?.close();
  });
</script>

<dialog
  bind:this={dialog}
  aria-label="Entry details"
  on:cancel={(e) => {
    e.preventDefault();
    if (!busy) close();
  }}
>
  {#if import.meta.env.MODE === 'demo'}<DemoNote />{/if}
  <div class="dialoghead">
    {#if mode !== 'detail'}<button
        class="iconbutton"
        aria-label="Back"
        on:click={() => {
          mode = 'detail';
          error = '';
          note = row.note ?? '';
          categoryId = row.categoryId ?? '';
        }}
        disabled={busy}
      >
        <Icon name="back" />
      </button>{/if}
    <h2 class="grow">
      {mode === 'edit'
        ? 'Edit entry'
        : mode === 'rule'
          ? 'Make a rule'
          : mode === 'undo'
            ? 'Undo entry?'
            : row.pending
              ? 'Review entry'
              : 'Entry details'}
    </h2>
    <button bind:this={closeButton} class="iconbutton" aria-label="Close" on:click={close} disabled={busy}>
      <Icon name="close" />
    </button>
  </div>
  <div class="dialogbody">
    <div class="summary" class:undone={row.undone}>
      <small>
        {fmtDate(row.date, { day: 'numeric', month: 'long', year: 'numeric' })} · {row.undone
          ? 'Undone'
          : row.pending
            ? 'Not booked'
            : row.kind}
      </small>
      <h3>{money(row.amount, true)}</h3>
      <strong>{row.merchant}</strong>
    </div>
    {#if mode === 'detail'}
      <dl>
        <dt>Account</dt>
        <dd>{row.account}{row.curve ? ' via Curve' : ''}</dd>
        {#if row.toAccount}<dt>To</dt>
          <dd>{row.toAccount}</dd>{/if}
        <dt>Category</dt>
        <dd>{row.category}</dd>
        <dt>Source</dt>
        <dd>{row.source}</dd>
        {#if row.note}<dt>Note</dt>
          <dd>{row.note}</dd>{/if}
      </dl>
      {#if external}
        <p class="notice">This proposal requires separate confirmation.</p>
      {:else if row.pending}
        {#if duplicate}
          <button class="secondary" on:click={() => save(true)} disabled={busy}>
            Match existing entry instead
          </button>
          <label class="check warn">
            <input type="checkbox" bind:checked={allowDuplicate} />Book separately despite the similar entry
          </label>{/if}
      {:else if !row.undone}
        {#if editable}<button class="secondary" on:click={() => (mode = 'edit')}>
            Edit category or note
          </button>{/if}
        {#if row.kind === 'expense'}<button class="secondary" on:click={() => (mode = 'rule')}>
            Make a rule
          </button>{/if}
        {#if row.canUndo}<button class="secondary warn" on:click={() => (mode = 'undo')}>
            Undo entry
          </button>{:else}<small>
            Undo is only available for eligible Ruler entries booked within seven days.
          </small>{/if}
      {:else}<p class="notice">
          This was undone. An opposite entry cancels it out, and the original stays in your history.
        </p>{/if}
    {:else if mode === 'undo'}
      <p class="notice">
        This adds an opposite {row.kind === 'transfer' ? 'transfer' : 'entry'} that cancels it out. The original
        stays visible in Activity.
      </p>
    {:else if mode === 'rule'}<p class="notice">
        Use this category for future entries with the exact merchant name “{row.merchant}”. Existing entries
        stay as they are.
      </p>
    {/if}
    {#if editable && (row.pending || mode === 'rule' || mode === 'edit')}
      <label>
        Category<select bind:value={categoryId}>
          {#each categories as c}<option value={c.id}>{c.name}</option>{/each}
        </select>
      </label>
    {/if}
    {#if mode === 'edit'}<label>
        Note<textarea rows="3" bind:value={note} maxlength="500"></textarea>
      </label>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#if (mode !== 'detail' || row.pending) && !external}
      <button
        class="primary"
        on:click={() => save()}
        disabled={busy ||
          (duplicate && !allowDuplicate) ||
          (mode === 'edit' && note === row.note && categoryId === row.categoryId)}
      >
        {busy
          ? 'Saving…'
          : mode === 'undo'
            ? 'Undo it'
            : mode === 'rule'
              ? 'Create rule'
              : row.pending
                ? 'Confirm & book'
                : 'Save changes'}
      </button>
    {/if}
  </div>
</dialog>
