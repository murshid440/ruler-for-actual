<script lang="ts">
  import DemoNote from './DemoNote.svelte';
  import { onMount } from 'svelte';
  import type { Boot, Draft, Proposal, Row } from './types';
  import { ApiError, errorText, post } from './api';
  import { hold } from './offline';
  import { money, pence, categoryName, categoryStyle, fmtDate } from './format';
  import Icon from './Icon.svelte';
  export let b: Boot;
  export let seed: Partial<Draft>;
  export let resumeId: string;
  export let close: () => void;
  export let done: (text: string, row?: Row) => void;
  let { categories, accounts, merchants } = b;
  let dialog: HTMLDialogElement;
  let closeButton: HTMLButtonElement;
  let kind = seed.kind ?? 'expense';
  let raw = seed.amount ? (seed.amount / 100).toFixed(2) : '';
  let accountId = seed.accountId ?? accounts.find((a) => !a.gift)?.id ?? accounts[0]?.id ?? '';
  let toAccountId = seed.toAccountId ?? accounts.find((a) => a.gift && a.id !== accountId)?.id ?? '';
  let merchant = seed.merchant ?? '';
  let date = seed.date ?? b.today;
  let note = seed.note ?? '';
  let curve = !!seed.curve;
  let categoryId = seed.categoryId ?? '';
  let busy = false,
    error = '',
    uncertain = false,
    confirmDup = false;
  let proposal: Proposal | null = null;
  let advanced = false;
  let allowCapture = false;
  let shortcut = '';
  let moreCats = false;
  let keypad = kind === 'expense';
  let previewNode: HTMLHeadingElement;
  $: amount = pence(raw);
  $: account = accounts.find((a) => a.id === accountId);
  $: target = accounts.find((a) => a.id === toAccountId);
  $: eligible = categories.filter((c) => c.income === (kind === 'income'));
  $: over = kind !== 'income' && account?.gift && amount > account.balance;
  $: ready =
    amount > 0 &&
    !!account &&
    !!date &&
    (kind === 'transfer'
      ? !!toAccountId && accountId !== toAccountId
      : !!categoryId && !!merchant.trim()) &&
    !over;
  $: chips = merchants
    .filter((m) => categories.some((c) => c.id === m.categoryId && c.income === (kind === 'income')))
    .slice(0, 12);
  $: selected = categories.find((c) => c.id === categoryId);
  function choose(m: Boot['merchants'][number], setAccount = true) {
    merchant = m.name;
    categoryId = m.categoryId;
    if (setAccount && !account?.gift && accounts.some((a) => a.id === m.accountId)) accountId = m.accountId;
  }
  function guess() {
    const m = merchants.find(
      (m) =>
        m.name.toLowerCase() === merchant.trim().toLowerCase() &&
        eligible.some((c) => c.id === m.categoryId),
    );
    if (m) choose(m, false);
  }
  function pickAccount(id: string) {
    accountId = id;
    const gift = accounts.find((a) => a.id === id && a.gift);
    if (gift && kind === 'expense') {
      curve = false;
      const key = categoryName(gift.name).toLowerCase();
      const m = merchants.find((m) => m.name.toLowerCase().startsWith(key));
      if (m) choose(m, false);
      else if (!merchant) merchant = categoryName(gift.name);
    }
  }
  function parse() {
    const match = shortcut.trim().match(/^£?(\d+(?:[.,]\d{1,2})?)\s+(.+?)(?:\s+(gc|gift card|cash))?$/i);
    if (!match) {
      error = 'Try “20 fern gc” or “8.50 Bean Cup”.';
      return;
    }
    raw = match[1].replace(',', '.');
    const key = match[2].toLowerCase(),
      method = match[3]?.toLowerCase();
    const m =
      merchants.find((m) => m.name.toLowerCase() === key) ??
      merchants.find((m) => m.name.toLowerCase().startsWith(key));
    merchant = match[2];
    categoryId = '';
    if (m) choose(m, false);
    if (method) {
      const a = accounts.find((a) =>
        method === 'cash'
          ? a.cash
          : a.gift &&
            (a.name.toLowerCase().includes(key) || key.includes(categoryName(a.name).toLowerCase())),
      );
      if (!a) {
        error = 'Could not match that wallet. Choose one before continuing.';
        accountId = '';
        return;
      }
      pickAccount(a.id);
    }
    error = '';
    shortcut = '';
  }
  function key(digit: string) {
    if (digit === '←') {
      raw = raw.slice(0, -1);
      return;
    }
    let next = (raw === '' && digit === '.' ? '0' : raw) + digit;
    if (/^\d{1,8}(?:\.\d{0,2})?$/.test(next)) raw = next.replace(/^0(?=\d)/, '');
  }
  function buildDraft(): Draft {
    return {
      kind,
      amount,
      accountId,
      date,
      merchant: kind === 'transfer' ? ('Transfer to ' + target?.name).slice(0, 120) : merchant.trim(),
      ...(kind === 'transfer' ? { toAccountId } : { categoryId }),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(kind === 'expense' && curve && !account?.gift && !account?.cash ? { curve: true } : {}),
    };
  }
  async function run(action: 'propose' | 'commit' | 'drafts' | 'resume' | 'capture') {
    if (busy) return;
    busy = true;
    error = '';
    try {
      if (action === 'commit' && proposal) {
        const { row } = await post<{ row: Row }>('commit', {
          proposalId: proposal.proposalId,
          allowDuplicate: confirmDup,
        });
        done('Booked · ' + money(row.amount, true), row);
      } else if (action === 'drafts' || action === 'capture') {
        const draft = buildDraft();
        try {
          await post(action, draft);
          done(action === 'capture' ? 'Added to Drafts. Not booked.' : 'Draft saved. Not booked.');
        } catch (e) {
          if (action === 'drafts' && e instanceof ApiError && e.code === 'NETWORK') {
            try {
              await hold(draft);
              done('Saved on this phone. Reconnect to review.');
            } catch {
              error = 'Draft could not be stored on this device. Stay here and retry online.';
            }
          } else throw e;
        }
      } else {
        const next =
          resumeId
            ? await post<Proposal>('drafts/' + encodeURIComponent(resumeId) + '/resume',
                action === 'resume' ? {} : buildDraft())
            : await post<Proposal>('propose', buildDraft());
        proposal = next;
        confirmDup = false;
        uncertain = false;
        setTimeout(() => previewNode?.focus(), 0);
      }
    } catch (e) {
      if (action === 'commit' && e instanceof ApiError && (e.code === 'NETWORK' || e.status >= 500))
        uncertain = true;
      if (
        action === 'commit' &&
        proposal &&
        e instanceof ApiError &&
        /duplicate/i.test(e.code + ' ' + e.message)
      )
        proposal = { ...proposal, duplicate: true };
      error = uncertain
        ? 'Booking not confirmed. Retry here using the same reference, or check Activity before trying again.'
        : errorText(e);
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    if (import.meta.env.MODE === 'demo') closeButton.autofocus = true;
    dialog.showModal();
    if (!categoryId && merchant) pickAccount(accountId);
    if (resumeId) void run('resume');
    return () => dialog?.close();
  });
</script>

{#snippet accountChips()}
  <div class="scrollchips" role="group" aria-label="Account">
    {#each accounts as a}
      <button
        type="button"
        class="chip"
        aria-pressed={accountId === a.id}
        on:click={() => pickAccount(a.id)}
      >
        <Icon name={a.gift ? 'gift' : a.cash ? 'wallet' : 'card'} size={16} />{a.name}
      </button>
    {/each}
  </div>
{/snippet}

<dialog
  bind:this={dialog}
  aria-label="Add entry"
  on:cancel={(e) => {
    e.preventDefault();
    if (!busy) close();
  }}
>
  {#if import.meta.env.MODE === 'demo'}<DemoNote />{/if}
  <header class="dialoghead">
    {#if proposal && !uncertain}<button
        class="iconbutton"
        aria-label="Edit preview"
        disabled={busy}
        on:click={() => {
          proposal = null;
          error = '';
        }}
      >
        <Icon name="back" />
      </button>{/if}
    <h2 class="grow" tabindex="-1" bind:this={previewNode}>
      {proposal ? 'Review entry' : resumeId ? 'Saved draft' : 'Add entry'}
    </h2>
    <button bind:this={closeButton} class="iconbutton" disabled={busy} aria-label="Close" on:click={close}>
      <Icon name="close" />
    </button>
  </header>
  <div class="dialogbody">
    {#if proposal}
      {@const d = proposal.draft}
      <div class="summary">
        <small>
          {d.kind === 'transfer' ? 'Transfer' : d.kind === 'expense' ? 'Spending' : 'Income'} · {fmtDate(
            d.date,
            { day: 'numeric', month: 'short', year: 'numeric' },
          )}
        </small>
        <h3>{money(d.amount, true)}</h3>
        <strong>{d.merchant}</strong>
      </div>
      <dl>
        <dt>Account</dt>
        <dd>{accounts.find((a) => a.id === d.accountId)?.name}{d.curve ? ' via Curve' : ''}</dd>
        {#if d.kind === 'transfer'}<dt>To</dt>
          <dd>{accounts.find((a) => a.id === d.toAccountId)?.name}</dd>
          <dt>Spending</dt>
          <dd>£0.00</dd>
        {:else}<dt>Category</dt>
          <dd>{categories.find((c) => c.id === d.categoryId)?.name}</dd>{/if}
        {#if d.note}<dt>Note</dt>
          <dd>{d.note}</dd>{/if}
      </dl>
      <p class="notice">{proposal.preview}</p>
      {#if proposal.duplicate}
        <label class="check warn">
          <input type="checkbox" bind:checked={confirmDup} />A similar entry exists. Book this as a separate
          entry.
        </label>
      {/if}
      {#if error}<p role="alert" class="error">{error}</p>{/if}
      <button
        class="primary"
        disabled={busy || (proposal.duplicate && !confirmDup)}
        on:click={() => run('commit')}
      >
        {busy ? 'Booking…' : uncertain ? 'Retry booking' : 'Book ' + money(d.amount, true)}
      </button>
    {:else}
      <form
        on:submit|preventDefault={() => {
          if (ready) void run(allowCapture ? 'capture' : 'propose');
        }}
        autocomplete="off"
      >
        <div class="seg">
          {#each [['expense', 'Spend'], ['income', 'Income'], ['transfer', 'Transfer']] as k}
            <button
              type="button"
              aria-pressed={kind === k[0]}
              on:click={() => {
                kind = k[0] as Draft['kind'];
                categoryId = kind === 'income' ? (categories.find((c) => c.income)?.id ?? '') : '';
                merchant = '';
                keypad = kind === 'expense';
                error = '';
                allowCapture = false;
                if (kind === 'transfer') {
                  accountId = accounts.find((a) => !a.gift)?.id ?? '';
                  toAccountId = accounts.find((a) => a.gift)?.id ?? '';
                }
              }}
            >
              {k[1]}
            </button>
          {/each}
        </div>
        <label class="amount">
          <span>£</span><input
            aria-label="Amount"
            inputmode={keypad ? 'none' : 'decimal'}
            placeholder="0.00"
            maxlength="11"
            bind:value={raw}
            on:focus={() => (keypad = false)}
          />
        </label>
        {#if kind !== 'transfer' && selected && !selected.income && selected.budget > 0 && kind === 'expense' && date.slice(0, 7) === b.today.slice(0, 7)}
          {@const spentNow = selected.spent}
          {@const after = spentNow + amount}
          <div class="effect" role="status" style:--c={categoryStyle(selected.name).color}>
            <span class="etrack" aria-hidden="true">
              <span class="esolid" style:width={Math.min(spentNow / selected.budget, 1) * 100 + '%'}></span>
              <span class="eadd" class:eover={after > selected.budget} style:left={Math.min(spentNow / selected.budget, 1) * 100 + '%'} style:width={(Math.min(after / selected.budget, 1) - Math.min(spentNow / selected.budget, 1)) * 100 + '%'}></span>
            </span>
            <span class="etext"><b>{selected.name}</b><small class:warn={after > selected.budget}>{after > selected.budget ? money(after - selected.budget, true) + ' over ' + money(selected.budget, true) : money(selected.budget - after, true) + ' left of ' + money(selected.budget, true) + (amount > 0 ? ' after this' : '')}</small></span>
          </div>
        {/if}
        {#if kind !== 'transfer'}
          <div class="scrollchips" role="group" aria-label="Recent places">
            {#each chips as m}<button type="button" class="chip" aria-pressed={merchant === m.name} on:click={() => choose(m, false)}>{m.name}</button>{/each}
          </div>
          <div class="cattiles" role="group" aria-label="Category">
            {#each (moreCats ? eligible : eligible.filter((c, i) => i < 5 || c.id === categoryId)) as c}
              <button type="button" aria-pressed={categoryId === c.id} style:--c={categoryStyle(c.name).color} on:click={() => (categoryId = c.id)}>{c.name}</button>
            {/each}
            {#if eligible.length > 6}<button type="button" class="more" aria-expanded={moreCats} on:click={() => (moreCats = !moreCats)}>{moreCats ? 'Fewer' : 'More…'}</button>{/if}
          </div>
          <label>
            {kind === 'expense' ? 'Where' : 'From'}<input bind:value={merchant} on:change={guess} placeholder="Shop or person" required maxlength="120" />
          </label>
          {@render accountChips()}
          {#if account?.gift}<small class:warn={over}>
              {account.name} · {money(account.balance, true)} → {money(account.balance + (kind === 'income' ? amount : -amount), true)}
            </small>{/if}
        {:else}
          {@render accountChips()}
          <label>
            From<select bind:value={accountId}>
              {#each accounts as a}<option value={a.id}>{a.name}</option>{/each}
            </select>
          </label>
          <label>
            To<select bind:value={toAccountId}>
              <option value="">Choose an account</option>{#each accounts.filter((a) => a.id !== accountId) as a}<option value={a.id}>{a.name}</option>{/each}
            </select>
          </label>
          <p class="notice">
            This is a transfer. Spending: £0.00{target?.gift ? ' · ' + target.name + ': ' + money(target.balance, true) + ' → ' + money(target.balance + amount, true) : ''}
          </p>
        {/if}
        {#if over}<p class="error">Not enough on this gift card. Choose another account or top up first.</p>{/if}
        {#if keypad}
          <div class="keypad">
            {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '←'] as n}
              <button type="button" on:click={() => key(n)} aria-label={n === '←' ? 'Backspace' : n}>
                {#if n === '←'}<Icon name="del" />{:else}{n}{/if}
              </button>
            {/each}
          </div>
        {:else}
          <button type="button" class="text" on:click={() => (keypad = true)}>Show keypad</button>
        {/if}
        <button type="button" class="text" aria-expanded={advanced} on:click={() => (advanced = !advanced)}>
          {fmtDate(date)} · Note & options <Icon name="down" size={15} />
        </button>
        {#if advanced}
          {#if kind === 'expense'}
            <div class="shortcut">
              <input placeholder="Quick text · 20 fern gc" aria-label="Quick text" bind:value={shortcut} maxlength="140"
                on:keydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); parse(); } }} />
              <button type="button" class="iconbutton" aria-label="Apply shortcut" on:click={parse}><Icon name="arrow" size={19} /></button>
            </div>
          {/if}
          <label>Date<input type="date" max={b.today} bind:value={date} required /></label>
          <label>Note<textarea maxlength="500" bind:value={note}></textarea></label>
          {#if kind === 'expense' && !account?.gift && !account?.cash}<label class="check">
              <input type="checkbox" bind:checked={curve} />Paid via Curve
            </label>{/if}
          {#if kind === 'expense'}<label class="check">
              <input type="checkbox" bind:checked={allowCapture} />Apple Pay capture · save to Drafts instead
            </label>{/if}
        {/if}
        {#if error}<p role="alert" class="error">{error}</p>{/if}
        <div class="actions">
          <button type="button" disabled={!ready || busy} class="secondary" on:click={() => run('drafts')}>
            Save draft
          </button>
          <button type="submit" disabled={!ready || busy} class="primary">
            {busy ? 'Checking…' : allowCapture ? 'Send to Drafts' : amount > 0 ? 'Review ' + money(amount, true) + (selected ? ' · ' + selected.name : '') : 'Review'}
          </button>
        </div>
      </form>
    {/if}
  </div>
</dialog>

<style>
  .effect { display: grid; gap: 6px; padding: 10px 12px; border-radius: 12px; background: var(--low); }
  .etrack { position: relative; display: block; height: 10px; border-radius: 5px; background: var(--paper); overflow: hidden; }
  .esolid, .eadd { position: absolute; top: 0; bottom: 0; }
  .esolid { background: var(--c, var(--accent)); }
  .eadd { background: repeating-linear-gradient(135deg, var(--accent) 0 4px, transparent 4px 7px); box-shadow: inset 0 0 0 1px var(--accent); }
  .eadd.eover { background: repeating-linear-gradient(135deg, var(--rose) 0 4px, transparent 4px 7px); box-shadow: inset 0 0 0 1px var(--rose); }
</style>
