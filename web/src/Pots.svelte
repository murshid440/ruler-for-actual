<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { get, post, ApiError, errorText } from './api';
  import { money, fmtDate } from './format';
  import { journeyStatus, potChart, schedule, whatIf, tipFacts, overClaimed, createProposal, moneyProposal, relocateProposal, sampleTransfers, demoView, splitPots, homeText, type Pot, type Action, type Proposal, type Pending, type View, type Suggestion } from './pots';
  import DemoNote from './DemoNote.svelte';
  import Icon from './Icon.svelte';
  export let potSheetOpen = false;
  export let today: string;
  export let leave: () => void;
  // Live pots come from the gateway. If the gateway has no pots route (404) the screen
  // shows clearly labelled sample pots, where changes are only previewed and never saved.
  let view: View = { ...demoView(today), pots: [], places: [], suggestions: [], total_saved: 0 };
  const standalone = import.meta.env.MODE === 'demo';
  let live = false,
    loading = true,
    loadError = '',
    pending: Pending | null = null,
    committed: { id: string; text: string } | null = null,
    busy = false;
  async function load() {
    loading = true;
    loadError = '';
    try {
      view = await get<View>('pots');
      live = !standalone;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        live = false;
        view = demoView(today);
      } else loadError = errorText(e);
    }
    loading = false;
  }
  type Tab = 'pots' | 'places' | 'tips';
  type Mode = 'add' | 'take' | 'move' | 'where' | 'new';
  let tab: Tab = 'pots';
  let done: string[] = [],
    dismissed: string[] = [],
    tipAt = 0,
    gap = '';
  const store = (key: string, value: string[]) => {
    if (standalone) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  };
  const stored = (key: string) => {
    if (standalone) return [];
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };
  onMount(() => {
    done = stored('ruler-pots-done');
    dismissed = stored('ruler-pots-tips-off');
    void load();
    return () => delete document.documentElement.dataset.pot;
  });
  function setDone(id: string, on: boolean) {
    done = on ? [...new Set([...done, id])] : done.filter((x) => x !== id);
    store('ruler-pots-done', done);
    if (open === id) closePot();
  }
  const tipKey = (s: Suggestion) => s.kind + '|' + (s.pot ?? s.place ?? '') + '|' + s.amount;
  function dismiss(s: Suggestion) {
    dismissed = [...dismissed, tipKey(s)];
    store('ruler-pots-tips-off', dismissed);
  }
  const findPot = (ref: string) => view.pots.find((x) => x.id === ref || x.name.toLowerCase() === ref.toLowerCase());
  $: split = splitPots(view.pots, done);
  $: tips = view.suggestions.filter((s) => !dismissed.includes(tipKey(s)));
  $: topTip = tips.length ? tips[tipAt % tips.length] : null;
  $: detailPot = open ? (view.pots.find((p) => p.id === open) ?? null) : null;
  $: sheetPot = sheet ? (findPot(sheet.pot) ?? null) : null;
  $: idle = split.finished.reduce((n, p) => n + p.saved, 0);
  $: addedThisMonth = view.pots.reduce((n, p) => n + p.added_this_month, 0);
  $: ordered = [...split.working].sort((a, b) => rank(a) - rank(b));
  $: behind = ordered.filter((p) => p.status === 'behind' || p.status === 'overdue').length;
  $: monthly = monthlyTotals(view.pots);
  $: warn = overClaimed(view.places);
  $: placeNames = view.places.map((x) => x.place);
  const rank = (p: Pot) => ({ overdue: 0, behind: 0, 'on track': 1, saving: 2, new: 2, reached: 3 })[p.status];
  const monthlyTotals = (pots: Pot[]) => {
    const sum = new Map<string, number>();
    for (const p of pots) for (const m of p.months) sum.set(m.month, (sum.get(m.month) ?? 0) + m.amount);
    return [...sum.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-8);
  };
  const palette = ['var(--pot-leaf)', 'var(--pot-pink)', 'var(--pot-blue)', 'var(--pot-sand)', 'var(--pot-mauve)', 'var(--pot-aqua)'];
  const potColor = (name: string) => palette[[...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % palette.length];
  const monthLong = (ym: string) => fmtDate(ym + '-15', { month: 'long' });
  const avg3 = (p: Pot) => Math.round(p.months.slice(-3).reduce((a, m) => a + m.amount, 0) / Math.max(1, p.months.slice(-3).length));
  const toGo = (p: Pot) => Math.max(0, (p.target ?? 0) - p.saved);
  function sentence(p: Pot) {
    if (p.status === 'reached') return p.target && p.saved > p.target ? 'Full, with ' + money(p.saved - p.target) + ' above its ' + money(p.target) + ' target.' : 'Full, at its target.';
    if (!p.target) return money(p.saved) + ' so far. No target set.';
    if (!p.deadline) return money(toGo(p)) + ' to go. No deadline.';
    return money(toGo(p)) + ' to go. Needs ' + money(p.needed_monthly ?? 0) + ' a month; you average ' + money(avg3(p)) + '.';
  }
  const dueText = (p: Pot) =>
    p.deadline ? 'due ' + fmtDate(p.deadline, { day: 'numeric', month: 'long' }) + (p.expected_by && p.status !== 'reached' ? ', heading for ' + monthLong(p.expected_by) : '') : '';
  const sitsText = (p: Pot) => (p.held.length > 1 ? 'Split: ' + p.held.map((h) => h.place + ' ' + money(h.amount)).join(' + ') : homeText(p));
  const shortAt = (p: Pot) => {
    const h = p.held[0];
    const pl = h && p.held.length === 1 ? view.places.find((x) => x.place === h.place) : null;
    return pl && pl.unallocated !== null && pl.unallocated < 0 ? money(-pl.unallocated) + ' short there' : '';
  };
  const label = (m: string) => fmtDate(m + '-01', { month: 'short' });
  const barMax = (p: Pot) => Math.max(1, ...p.months.slice(-8).map((x) => Math.abs(x.amount)));

  // Screens that sit on top of the list each take one history entry, so the back swipe closes them in turn.
  let open = '';
  let sheet: { mode: Mode; pot: string } | null = null,
    showPreview = false,
    amount = '',
    place = '',
    to = '',
    newPlace = '',
    error = '',
    preview: Proposal | null = null,
    draft = { name: '', target: '', deadline: '', monthly: '' },
    showAll = false,
    wiMonthly = -1;
  function focusSheet(button: HTMLButtonElement) {
    if (!standalone) return;
    potSheetOpen = true;
    button.focus({ preventScroll: true });
    return { destroy() { potSheetOpen = false; } };
  }
  function pushEntry(kind: string) {
    history.pushState({ pots: kind }, '');
    document.documentElement.dataset.pot = '1';
  }
  function openPot(id: string) {
    reset();
    open = id;
    showAll = false;
    wiMonthly = -1;
    pushEntry('pot');
    window.scrollTo(0, 0);
  }
  function closePot() {
    if (history.state?.pots === 'pot') history.back();
    else open = '';
  }
  function openSheet(mode: Mode, potId = '', prefill = '') {
    reset();
    sheet = { mode, pot: potId };
    const p = findPot(potId);
    place = p?.held[0]?.place ?? placeNames[0] ?? '';
    if (mode === 'where') to = placeNames.find((n) => n !== place) ?? '';
    amount = prefill;
    pushEntry('sheet');
  }
  function closeSheet() {
    if (history.state?.pots === 'sheet') history.back();
    else {
      sheet = null;
      reset();
    }
  }
  function popped() {
    const k = history.state?.pots;
    if (sheet && k !== 'sheet') {
      sheet = null;
      reset();
    }
    if (open && k !== 'sheet' && k !== 'pot') open = '';
    if (!k) setTimeout(() => delete document.documentElement.dataset.pot, 0);
  }
  function reset() {
    showPreview = false;
    amount = '';
    error = '';
    preview = null;
    pending = null;
    to = '';
    newPlace = '';
    draft = { name: '', target: '', deadline: '', monthly: '' };
  }
  function key(k: string) {
    if (k === 'del') amount = amount.slice(0, -1);
    else if (k === '.') {
      if (!amount.includes('.')) amount += amount ? '.' : '0.';
    } else if (amount.length < 9 && !/\.\d\d$/.test(amount) && amount !== '0') amount += k;
    else if (amount === '0') amount = k;
  }
  async function propose() {
    const p = sheetPot;
    const mode = sheet?.mode;
    try {
      if (mode === 'new') preview = createProposal(draft);
      else if (mode === 'where') preview = relocateProposal(p!.name, place, to === '__new' ? newPlace : to, amount, p!.saved);
      else preview = moneyProposal(mode as Action, p!.name, amount, place, to);
      error = '';
      if (live) {
        busy = true;
        pending = await post<Pending>('pots/propose', preview);
      }
      showPreview = true;
    } catch (e) {
      preview = null;
      pending = null;
      showPreview = false;
      error = e instanceof Error ? e.message : 'Could not prepare that';
    } finally {
      busy = false;
    }
  }
  async function confirm() {
    if (!pending) return;
    busy = true;
    try {
      await post('pots/commit', { id: pending.id });
      committed = { id: pending.id, text: pending.preview[0] ?? 'Saved' };
      closeSheet();
      await load();
    } catch (e) {
      error = errorText(e);
    }
    busy = false;
  }
  async function undo() {
    if (!committed) return;
    busy = true;
    try {
      await post('pots/undo', { id: committed.id });
      committed = null;
      await load();
    } catch (e) {
      loadError = errorText(e);
    }
    busy = false;
  }
  // Lines for the "What this would do" sheet when pots are sample data and nothing can be saved.
  function sampleLines(p: Pot, pr: Proposal) {
    const n = Number(pr.amount);
    if (pr.action === 'create') return ['Create the pot "' + pr.name + '"' + (pr.target ? ' with a goal of ' + money(Number(pr.target)) : '')];
    if (pr.action === 'relocate' || (pr.action === 'move' && pr.from === pr.to)) return [(pr.action === 'relocate' ? 'All of ' : money(n) + ' of ') + p.name + ' would show as held in ' + pr.to_place];
    if (pr.action === 'add') return ['Add ' + money(n) + ' to ' + p.name, p.name + ' goes from ' + money(p.saved) + ' to ' + money(p.saved + n)];
    if (pr.action === 'take') return ['Take ' + money(n) + ' from ' + p.name, p.name + ' goes from ' + money(p.saved) + ' to ' + money(p.saved - n)];
    return ['Move ' + money(n) + ' from ' + p.name + ' to ' + pr.to];
  }
  const verbs: Record<string, string> = { add: 'Add', take: 'Take out', move: 'Move', where: 'Place' };
  const wiMax = (p: Pot) => Math.max(100000, (p.needed_monthly ?? 50000) * 2);
  const wiValue = (p: Pot) => (wiMonthly >= 0 ? wiMonthly : Math.max(0, Math.round((p.needed_monthly ?? avg3(p)) / 1000) * 1000));
  function prepareTip(s: Suggestion) {
    const target = findPot(s.pot ?? '') ?? ordered.find((p) => p.status === 'behind' || p.status === 'overdue') ?? ordered[0];
    const pounds = (n: number) => String(Math.round(n / 100));
    if (s.kind === 'over') openSheet('where', view.pots.find((p) => p.held.some((h) => h.place === s.place))?.id ?? target?.id ?? '', '');
    else if (s.kind === 'surplus' && target) openSheet('move', target.id, pounds(s.amount));
    else if (target) openSheet('add', target.id, pounds(Math.max(100, s.amount)));
  }
</script>


<svelte:window on:popstate={popped} />

{#snippet card(p: Pot)}
  {@const st = journeyStatus(p, money)}
  {@const sc = schedule(p, today)}
  {@const col = potColor(p.name)}
  <article class="pi-card" class:undated={!p.target}>
    <button class="pi-block" data-pot={p.id} style:--c={col} on:click={() => openPot(p.id)} aria-label={'Open ' + p.name}>
      {#if p.target}
        <span class="pi-fill" style:width={Math.min(100, p.percent ?? 0) + '%'}></span>
        {#if sc && sc.share * 100 > (p.percent ?? 0)}<span class="pi-gap" style:left={Math.min(100, p.percent ?? 0) + '%'} style:width={sc.share * 100 - Math.min(100, p.percent ?? 0) + '%'}></span>{/if}
        {#if sc}<span class="pi-sched" style:left={sc.share * 100 + '%'}></span>{/if}
        {#if p.percent !== null}<b class="pi-pct" class:filled={p.percent >= 85}>{p.percent}%</b>{/if}
      {/if}
      <span class="pi-name"><strong>{p.name}{#if p.protected} <Icon name="lock" size={14} /><span class="sr">Protected</span>{/if}</strong><span><b>{money(p.saved)}</b>{p.target ? ' of ' + money(p.target) : ''}</span></span>
      {#if p.target}<span class="pi-clip" aria-hidden="true" style:width={Math.min(100, p.percent ?? 0) + '%'}><span class="pi-name on"><strong>{p.name}{#if p.protected} <Icon name="lock" size={14} />{/if}</strong><span><b>{money(p.saved)}</b> of {money(p.target)}</span></span></span>{/if}
    </button>
    <p class="pi-state"><span class="jstat" data-tone={st.tone}><Icon name={p.status === 'reached' ? 'check' : p.status === 'behind' || p.status === 'overdue' ? 'flame' : p.status === 'on track' ? 'check' : 'target'} size={15} /> {st.text.split(',')[0]}</span> {dueText(p)}</p>
    <p class="pi-line">{sentence(p)}</p>
    <div class="pi-row">
      <button class="pi-sits" on:click={() => openSheet('where', p.id)}><Icon name="bank" size={16} /><span>{sitsText(p)}{#if shortAt(p)}<small>{shortAt(p)}</small>{/if}</span><u>Change</u></button>
      <button class="pi-add" on:click={() => openSheet('add', p.id)}>Add</button>
    </div>
  </article>
{/snippet}

{#snippet tipCard(s: Suggestion, banner: boolean)}
  {@const f = tipFacts(s, view, money)}
  <section class="pi-tip" class:banner>
    <p class="pi-tiphead"><b>Ruler</b> <span>{f.label}</span>{#if banner && tips.length > 1}<button class="pi-link" on:click={() => (tab = 'tips')}>All {tips.length}</button>{/if}</p>
    <h3>{s.text}</h3>
    <dl class="pi-facts">{#each f.facts as [k, v], i}<div class:last={i === f.facts.length - 1}><dt>{k}</dt><dd>{v}</dd></div>{/each}</dl>
    <div class="pi-tipbtns">
      <button class="pi-dark" on:click={() => prepareTip(s)}>Prepare this move</button>
      <button class="pi-link" on:click={() => dismiss(s)}>Dismiss</button>
      {#if banner && tips.length > 1}<button class="pi-link next" on:click={() => tipAt++}>Next</button>{/if}
    </div>
  </section>
{/snippet}

{#if sheet}
  <div class="pi-sheet" role="dialog" aria-modal="true" aria-label={sheet.mode === 'new' ? 'New pot' : verbs[sheet.mode] + ' money'}>
    {#if standalone}<DemoNote />{/if}
    <div class="pi-top">
      {#if sheet.mode === 'new'}<h2>New pot</h2>{:else}
        <div class="seg pi-seg" role="group" aria-label="What to do">
          {#each ['add', 'take', 'move', 'where'] as m}<button aria-pressed={sheet.mode === m} on:click={() => { if (sheet) { sheet.mode = m as Mode; amount = ''; error = ''; to = m === 'where' ? (placeNames.find((n) => n !== place) ?? '') : ''; } }}>{verbs[m]}</button>{/each}
        </div>
      {/if}
      <button use:focusSheet class="pi-icon" aria-label="Close" on:click={closeSheet}><Icon name="close" size={18} /></button>
    </div>
    {#if sheet.mode === 'new'}
      <div class="pi-form">
        <label>Name<input bind:value={draft.name} maxlength="40" placeholder="Adventure" /></label>
        <label>Goal in £ (optional)<input bind:value={draft.target} inputmode="decimal" placeholder="4500" /></label>
        <label>Deadline (optional)<input bind:value={draft.deadline} placeholder="2027-04-15" /></label>
        <label>Planned per month in £ (optional)<input bind:value={draft.monthly} inputmode="decimal" placeholder="300" /></label>
        {#if error}<p class="pots-error" role="alert">{error}</p>{/if}
        <button class="pi-go" disabled={busy} on:click={propose}>{live ? 'Review new pot' : 'Preview new pot'}</button>
      </div>
    {:else if sheetPot}
      {@const sp = sheetPot}
      {@const after = sheet.mode === 'add' && amount ? sp.saved + Math.round(Number(amount) * 100) : sheet.mode === 'take' && amount ? sp.saved - Math.round(Number(amount) * 100) : sp.saved}
      <p class="pi-amount" aria-live="polite">£{amount || '0'}</p>
      <div class="pi-bar" style:--c={potColor(sp.name)}>
        <span class="pi-fill" style:width={sp.target ? Math.max(0, Math.min(100, (after / sp.target) * 100)) + '%' : '100%'}></span>
        <span class="pi-name"><strong>{sp.name}</strong><span><b>{money(after)}</b>{sp.target ? ' of ' + money(sp.target) + ' after this' : ''}</span></span>
        {#if sp.target}<span class="pi-clip" aria-hidden="true" style:width={Math.max(0, Math.min(100, (after / sp.target) * 100)) + '%'}><span class="pi-name on"><strong>{sp.name}</strong><span><b>{money(after)}</b> of {money(sp.target)} after this</span></span></span>{/if}
      </div>
      <p class="pi-label">{sheet.mode === 'move' ? 'From pot' : 'Pot'}</p>
      <div class="pi-chips">{#each ordered as p}<button aria-pressed={sp.id === p.id} on:click={() => { if (sheet) { sheet.pot = p.id; place = p.held[0]?.place ?? place; } }}><i style:background={potColor(p.name)}></i>{p.name}</button>{/each}</div>
      {#if sheet.mode === 'move'}
        <p class="pi-label">To pot</p>
        <div class="pi-chips">{#each ordered.filter((x) => x.id !== sp.id) as p}<button aria-pressed={to === p.name} on:click={() => (to = p.name)}><i style:background={potColor(p.name)}></i>{p.name}</button>{/each}</div>
      {/if}
      <p class="pi-label">{sheet.mode === 'where' ? 'Now held in' : 'Sits in'}</p>
      <div class="pi-chips">{#each placeNames as n}<button aria-pressed={place === n} on:click={() => (place = n)}>{n}</button>{/each}</div>
      {#if sheet.mode === 'where'}
        <p class="pi-label">Move to</p>
        <div class="pi-chips">{#each placeNames.filter((n) => n !== place) as n}<button aria-pressed={to === n} on:click={() => (to = n)}>{n}</button>{/each}<button aria-pressed={to === '__new'} on:click={() => (to = '__new')}>Another place…</button></div>
        {#if to === '__new'}<label class="pi-new">Name of the place<input bind:value={newPlace} maxlength="40" placeholder="Joint account" /></label>{/if}
        <p class="pi-hint">Enter how much to show as held there. Use all of {money(sp.saved)} to move the whole pot.</p>
      {/if}
      {#if error}<p class="pots-error" role="alert">{error}</p>{/if}
      <div class="pi-keys" role="group" aria-label="Amount">
        {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as k}<button aria-label={k === 'del' ? 'Delete' : k} on:click={() => key(k)}>{#if k === 'del'}<Icon name="back" size={20} />{:else}{k}{/if}</button>{/each}
      </div>
      <button class="pi-go" disabled={busy || !amount} on:click={propose}>{verbs[sheet.mode]}{amount ? ' £' + amount : ''}{sheet.mode === 'move' ? '' : sheet.mode === 'take' ? ' from ' + sp.name : sheet.mode === 'where' ? ' of ' + sp.name : ' to ' + sp.name}</button>
    {/if}
    {#if showPreview}
      <div class="pi-scrim" role="presentation" on:click={() => (showPreview = false)}></div>
      <div class="pi-preview" role="status">
        <div class="pi-top"><h2>What this would do</h2><button class="pi-icon" aria-label="Close preview" on:click={() => (showPreview = false)}><Icon name="close" size={18} /></button></div>
        {#if live && pending}
          {#each pending.preview as line}<p>{line}</p>{/each}
          {#each pending.real_transfers as t}<p class="pi-bank"><b>You would do this in your bank app</b><br />Move {money(t.amount)}: {t.from} to {t.to}.{t.in_actual ? ' Book it in Actual too.' : ''}</p>{/each}
          <button class="pi-go" disabled={busy} on:click={confirm}>Confirm and save</button>
        {:else if preview}
          {#each sampleLines(sheetPot ?? view.pots[0], preview) as line}<p>{line}</p>{/each}
          {#each sampleTransfers(preview, place, sheetPot?.saved ?? 0) as t}<p class="pi-bank"><b>You would do this in your bank app</b><br />Move {money(t.amount)}: {t.from} to {t.to}.</p>{/each}
          <p class="pi-hint">Preview only. Nothing has been saved or moved.</p>
          <button class="pi-go" on:click={() => (showPreview = false)}>Close preview</button>
        {/if}
      </div>
    {/if}
  </div>
{:else if detailPot}
  {@const dj = detailPot}
  {@const st = journeyStatus(dj, money)}
  {@const sc = schedule(dj, today)}
  {@const col = potColor(dj.name)}
  {@const ch = potChart(dj, today, 'far', money)}
  {@const wi = whatIf(dj, wiValue(dj), today)}
  <div class="pi-detail">
    <div class="pi-dtop">
      <button class="pi-icon" aria-label="Back to all pots" on:click={closePot}><Icon name="back" size={18} /></button>
      <h1>{dj.name}</h1>
    </div>
    {#if !live && !standalone}<p class="pi-sample" role="note">Sample pot. Nothing here is your real money and nothing is saved.</p>{/if}
    <p class="pi-big">{money(dj.saved)}</p>
    {#if dj.target}<p class="pi-of">of {money(dj.target)}{dj.deadline ? ' by ' + fmtDate(dj.deadline, { day: 'numeric', month: 'long', year: 'numeric' }) : ''}</p>{/if}
    {#if dj.target}
      <div class="pi-bar tall" style:--c={col}>
        <span class="pi-fill" style:width={Math.min(100, dj.percent ?? 0) + '%'}></span>
        {#if sc && sc.share * 100 > (dj.percent ?? 0)}<span class="pi-gap" style:left={Math.min(100, dj.percent ?? 0) + '%'} style:width={sc.share * 100 - Math.min(100, dj.percent ?? 0) + '%'}></span>{/if}
        {#if sc}<span class="pi-sched" style:left={sc.share * 100 + '%'}></span><span class="pi-flag" style:left={sc.share * 100 + '%'}>On schedule</span>{/if}
        <b class="pi-pct" style:left="14px" style:right="auto">{dj.percent}%</b>
      </div>
    {/if}
    <p class="pi-state"><span class="jstat" data-tone={st.tone}><Icon name={dj.status === 'behind' || dj.status === 'overdue' ? 'flame' : 'check'} size={15} /> {st.text.split(',')[0]}</span> {dueText(dj)}</p>
    <p class="pi-line big">{sentence(dj)}</p>
    {#each [shortAt(dj)] as sh}{#if sh}<p class="jwarn"><Icon name="info" size={15} /> {dj.held[0].place} holds less than pots claim: {sh}.</p>{/if}{/each}
    <button class="pi-sits wide" on:click={() => openSheet('where', dj.id)}><Icon name="bank" size={16} /><span>{sitsText(dj)}{#if shortAt(dj)}<small>{shortAt(dj)}</small>{/if}</span><u>Change</u></button>
    <div class="pi-three">
      <button class="pi-add" on:click={() => openSheet('add', dj.id)}>Add</button>
      <button on:click={() => openSheet('take', dj.id)}>Take out</button>
      <button on:click={() => openSheet('move', dj.id)}>Move</button>
    </div>
    {#if ch}
      <h2 class="pi-h2">In and out, month by month</h2>
      <svg viewBox="0 0 320 178" class="jchart" role="img" aria-label={'Balance of ' + dj.name + ' over time'}>
        <path d={ch.area} fill={col} opacity=".85" />
        {#if ch.sched}<line x1={ch.sched.x1} y1={ch.sched.y1} x2={ch.sched.x2} y2={ch.sched.y2} class="jplan" /><text x={ch.sched.x2 - 4} y={ch.sched.y2 - 6} text-anchor="end" class="jt">{ch.sched.label}</text>{/if}
        {#if ch.open}<text x="14" y={(ch.open.y + ch.baseY) / 2 + 4} class="jt jt-ink">{ch.open.label}</text>{/if}
        {#each ch.cuts as c}<rect x={c.x} y={c.y} width={c.w} height={c.h} fill="var(--bar-red)" opacity=".8" /><text x={c.x - 4} y={c.y - 2} text-anchor="end" class="jt jt-rose">{c.text} out</text>{#if c.note}<text x={c.x - 4} y={c.y + 11} text-anchor="end" class="jt">{c.note}</text>{/if}{/each}
        <line x1="8" x2="312" y1={ch.baseY} y2={ch.baseY} stroke="var(--line)" />
        <line x1={ch.todayX} x2={ch.todayX} y1="20" y2={ch.baseY} class="jtoday" />
        {#each ch.months as m}<text x={m.x + 2} y={ch.baseY + 20} class="jt">{m.label}</text>{/each}
      </svg>
      <div class="pi-months" role="img" aria-label={'Added each month: ' + dj.months.map((a) => label(a.month) + ' ' + money(a.amount)).join(', ')}>
        {#each dj.months.slice(-8) as a}<span><b>{a.amount ? Math.round(a.amount / 100) : 0}</b><i style:height={Math.max(3, (Math.abs(a.amount) / barMax(dj)) * 56) + 'px'} style:background={col}></i><small>{label(a.month)}</small></span>{/each}
      </div>
    {/if}
    {#if dj.target && dj.status !== 'reached'}
      <h2 class="pi-h2">What if</h2>
      <p class="pi-sub">If I add <b>{money(wiValue(dj))}</b> a month</p>
      <input class="pi-slider" type="range" min="0" max={wiMax(dj)} step="1000" value={wiValue(dj)} aria-label="Added each month" on:input={(e) => (wiMonthly = Number(e.currentTarget.value))} />
      {#if wi}<p class="pi-finish">You finish in {fmtDate(wi.when + '-15', { month: 'long', year: 'numeric' })}{#if wi.late !== null}, <span class:warn={wi.late > 0}>{wi.late > 0 ? wi.late + (wi.late === 1 ? ' month late' : ' months late') : wi.late === 0 ? 'on time' : -wi.late + ' months early'}</span>{/if}.</p>{:else}<p class="pi-finish">Move the slider to see when you would finish.</p>{/if}
      {#if dj.needed_monthly}<p class="pi-sub">The plan is {money(dj.needed_monthly)} a month.</p>{/if}
    {/if}
    {#if dj.recent.length}
      <h2 class="pi-h2">Entries</h2>
      <ul class="pi-entries">
        {#each [...dj.recent].reverse().slice(0, showAll ? 50 : 5) as r}
          <li><span><b>{r.opening ? 'Already saved' : r.amount < 0 ? 'Taken out' : 'Added'}</b><small>{fmtDate(r.date)}{r.note ? ', ' + r.note : ''}</small></span><b class:neg={r.amount < 0}>{r.amount < 0 ? '−' : '+'}{money(Math.abs(r.amount))}</b></li>
        {/each}
      </ul>
      {#if dj.recent.length > 5 && !showAll}<button class="pi-link" on:click={() => (showAll = true)}>Show all {dj.recent.length}</button>{/if}
    {/if}
    <button class="pi-close" on:click={() => setDone(dj.id, !done.includes(dj.id))}>{done.includes(dj.id) ? 'Back to working on it' : 'Close this pot'}</button>
  </div>
{:else}
  <div class="pi-top">
    <button class="pi-icon" aria-label="Back" on:click={leave}><Icon name="back" size={18} /></button>
    <div class="seg pi-seg" role="group" aria-label="Pots views">
      <button aria-pressed={tab === 'pots'} on:click={() => (tab = 'pots')}>Pots</button>
      <button aria-pressed={tab === 'places'} on:click={() => (tab = 'places')}>Places</button>
      <button aria-pressed={tab === 'tips'} on:click={() => (tab = 'tips')}>Ruler tips{tips.length ? ' ' + tips.length : ''}</button>
    </div>
    <button class="pi-icon" aria-label="New pot" on:click={() => openSheet('new')}><Icon name="plus" size={18} /></button>
  </div>
  {#if loading}
    <div class="skel" aria-busy="true" role="status"><span></span><span></span><span></span><span class="sr">Loading your pots</span></div>
  {:else if loadError}
    <section class="pi-error" role="alert"><h2>Pots would not load</h2><p>{loadError}</p><button class="pi-dark" on:click={load}>Try again</button></section>
  {:else}
    {#if !live && !standalone}<p class="pi-sample" role="note">Sample pots. Nothing here is your real money and nothing is saved.</p>{/if}
    {#if committed}<p class="pi-saved" role="status">Saved: {committed.text} <button class="pi-link" disabled={busy} on:click={undo}>Undo</button></p>{/if}
    {#if tab === 'pots'}
      <div class="pi-total">
        <div><p class="pi-big">{money(view.total_saved)}</p><p class="pi-sub">saved in {view.pots.length} {view.pots.length === 1 ? 'pot' : 'pots'}{#if !live && !standalone} · sample{/if}</p></div>
        {#if monthly.length > 1}<div class="pi-mini" role="img" aria-label="Added each month"><span>{#each monthly as m, i}<i style:height={Math.max(4, (Math.max(0, m[1]) / Math.max(1, ...monthly.map((x) => x[1]))) * 56) + 'px'} class:now={i === monthly.length - 1}></i>{/each}</span>{#if addedThisMonth > 0}<small><b>{money(addedThisMonth)}</b> added in {fmtDate(today, { month: 'long' })}</small>{/if}</div>{/if}
      </div>
      {#if topTip}{@render tipCard(topTip, true)}{/if}
      {#if !view.pots.length}
        <section class="pi-empty"><h2>No pots yet</h2><p>A pot marks money that is already in an account for something you want. It never moves money.</p><button class="pi-dark" on:click={() => openSheet('new')}>Make the first pot</button></section>
      {:else}
        {#if behind}<p class="pi-group"><b>{behind} {behind === 1 ? 'pot' : 'pots'} behind</b><span>Upright line: on schedule today</span></p>{/if}
        {#each ordered as p (p.id)}{@render card(p)}{/each}
        {#if split.finished.length}
          <p class="pi-group"><b>Done</b><span>{money(idle)} sitting idle</span></p>
          {#each split.finished as p (p.id)}
            <article class="pi-done"><button on:click={() => openPot(p.id)}><strong>{p.name}</strong><span>{money(p.saved)}{p.target ? ' of ' + money(p.target) : ''} · {homeText(p)}</span></button><button class="pi-link" on:click={() => setDone(p.id, false)}>Back to working on it</button></article>
          {/each}
        {/if}
      {/if}
    {:else if tab === 'places'}
      {@const loose = view.places.reduce((n, x) => n + Math.max(0, x.unallocated ?? 0), 0)}
      <h2 class="pi-h1">{money(loose)} is not in any pot.{#if warn.length} {warn[0].place} is short.{/if}</h2>
      {#each view.places as pl}
        {@const claim = Math.max(pl.in_pots, 1)}
        {@const room = Math.max(pl.balance ?? pl.in_pots, claim)}
        <section class="pi-place">
          <p class="pi-phead"><strong>{pl.place}</strong><b>{money(pl.balance ?? pl.in_pots)}</b></p>
          <div class="pi-stack">
            {#each view.pots.filter((p) => p.held.some((h) => h.place === pl.place)) as p}<button style:width={(p.held.find((h) => h.place === pl.place)!.amount / room) * 100 + '%'} style:background={potColor(p.name)} on:click={() => openPot(p.id)}>{p.name}</button>{/each}
            {#if pl.unallocated !== null && pl.unallocated > 0}<span class="free">Not in a pot</span>{:else if pl.unallocated !== null && pl.unallocated < 0}<span class="short" style:width={(-pl.unallocated / room) * 100 + '%'}></span>{/if}
          </div>
          {#if pl.unallocated !== null && pl.unallocated < 0}<p class="pi-over"><Icon name="info" size={16} /> Pots claim {money(-pl.unallocated)} more than it holds</p>
            <button class="pi-outline" on:click={() => (tab = 'tips')}>See the fix</button>
          {:else if pl.unallocated}<p class="pi-line">{money(pl.unallocated)} not in any pot</p>{/if}
        </section>
      {:else}<p class="sub">No places yet. Add money to a pot and say where it sits.</p>{/each}
    {:else}
      <h2 class="pi-h1">{tips.length ? tips.length + (tips.length === 1 ? ' thing' : ' things') + ' Ruler noticed.' : 'Nothing needs a look.'}</h2>
      <p class="pi-sub">Preparing a move only shows you what it would do.</p>
      {#each tips as s (tipKey(s))}{@render tipCard(s, false)}{:else}<section class="pi-empty"><p>Ruler will say here when a pot or an account needs attention.</p></section>{/each}
    {/if}
  {/if}
{/if}
