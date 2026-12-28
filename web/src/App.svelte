<script lang="ts">
  import DemoNote from './DemoNote.svelte';
  import { onMount, tick } from 'svelte';
  import { authStatus, authenticate, logout, get, errorText } from './api';
  import { fmtDate, monthName } from './format';
  import { uploadDrafts, localCount } from './offline';
  import type { Status, Boot, Overview, Draft, Row, Route, Filters } from './types';
  import Icon from './Icon.svelte';
  import Home from './Home.svelte';
  import Activity from './Activity.svelte';
  import Entry from './Entry.svelte';
  import Transaction from './Transaction.svelte';
  import Details from './Details.svelte';
  import Trends from './Trends.svelte';
  import Pots from './Pots.svelte';
  import NetWorth from './NetWorth.svelte';
  let status: Status | null = null;
  let b: Boot | null = null,
    o: Overview | null = null;
  import { period, below } from './period';
  let route: Route = 'home',
    filters: Filters = {};
  let trail: { route: Route; filters: Filters; y: number }[] = [];
  let revision = 0,
    nonce = 0;
  let drafts: (Draft & { id: string })[] = [];
  let local = 0,
    warning = '',
    authError = '',
    busy = false,
    code = '';
  type View = 'ruler' | 'rings' | 'pocket';
  let view: View = 'ruler';
  $: pocket = view === 'pocket';
  let offline = !navigator.onLine;
  let seed: Partial<Draft> | null = null,
    resumeId = '',
    row: Row | null = null;
  let toast = '',
    latest: Row | undefined,
    timeout: ReturnType<typeof setTimeout>;
  let title: HTMLHeadingElement;
  const labels: Record<Route, string> = {
    home: 'Home',
    activity: 'Activity',
    budgets: 'Budgets',
    trends: 'Reports',
    pots: 'Savings pots',
    networth: 'Net worth',
    inbox: 'Drafts',
    bills: 'Bills & tax',
    subscriptions: 'Subscriptions',
    giftcards: 'Gift cards',
    accounts: 'Accounts',
    income: 'Income & savings',
    category: 'Category',
    recap: 'Monthly recap',
    settings: 'Settings',
    streaks: 'Streaks',
    drafts: 'Drafts',
  };
  import { applyTheme, paletteFor, themes, type Palette } from './themes';
  let potSheetOpen = false;
  const standalone = import.meta.env.MODE === 'demo';
  let palette = paletteFor(document.documentElement.dataset.palette);
  function setPalette(value: Palette) {
    palette = value;
    applyTheme(value);
    try {
      localStorage.setItem('ruler-palette', value);
    } catch {}
  }
  const tabs = ['home', 'trends', 'activity', 'budgets'] as const;
  function change(value: View) {
    view = value;
    try {
      localStorage.setItem('ruler-view', value);
    } catch {}
  }
  let navBack = false;
  function go(next: Route, params: Filters = {}, tab = false) {
    if (tab) {
      trail = [];
    } else {
      trail = [...trail, { route, filters, y: window.scrollY }];
      history.pushState({ ruler: trail.length }, '');
    }
    navBack = false;
    route = next;
    filters = params;
    void tick().then(() => {
      title?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }
  function back() {
    if (trail.length) history.back();
    else restore();
  }
  // The Add sheet takes one history entry so the back swipe closes it first.
  let sheetEntry = false,
    skip = 0;
  function syncSheet(open: boolean) {
    if (open && !sheetEntry) {
      history.pushState({ sheet: 1 }, '');
      sheetEntry = true;
    } else if (!open && sheetEntry) {
      sheetEntry = false;
      if (history.state?.sheet) {
        skip++;
        history.back();
      }
    }
  }
  $: syncSheet(!!seed || !!row);
  function popped() {
    if (skip) {
      skip--;
      return;
    }
    if (seed || row) {
      sheetEntry = false;
      seed = null;
      row = null;
      return;
    }
    if (document.documentElement.dataset.pot) return;
    if (trail.length) restore();
  }
  function restore() {
    navBack = true;
    const last = trail.at(-1);
    trail = trail.slice(0, -1);
    route = last?.route ?? 'home';
    filters = last?.filters ?? {};
    void tick().then(() => {
      title?.focus({ preventScroll: true });
      window.scrollTo(0, last?.y ?? 0);
    });
  }
  function entry(draft: Partial<Draft> = {}, id = '') {
    seed = draft;
    resumeId = id;
  }
  let startUndo = false;
  function open(r: Row, undo = false) {
    startUndo = undo;
    row = r;
  }
  function close() {
    row = null;
    seed = null;
    resumeId = '';
  }
  function done(text: string, r?: Row) {
    close();
    toast = text;
    latest = r;
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      toast = '';
      latest = undefined;
    }, 9000);
    revision++;
    void refresh();
  }
  function lock() {
    nonce++;
    b = null;
    o = null;
    status = null;
    drafts = [];
    code = '';
    row = null;
    seed = null;
    filters = {};
    route = 'home';
    trail = [];
    warning = '';
    toast = '';
    latest = undefined;
  }
  async function refresh() {
    const id = ++nonce;
    try {
      local = await localCount().catch(() => 0);
      if (local && navigator.onLine) await uploadDrafts().catch(() => {});
      const [boot, data, pending] = await Promise.all([
        get<Boot>('bootstrap'),
        get<Overview>('overview'),
        get<{ items: (Draft & { id: string })[] }>('drafts'),
      ]);
      if (id !== nonce) return;
      b = boot;
      o = data;
      drafts = pending.items;
      offline = false;
      warning = '';
      local = await localCount().catch(() => 0);
      if (local) warning = 'Some drafts are still on this device. Retry to upload them for review.';
    } catch (e) {
      if (id !== nonce) return;
      warning = errorText(e);
      offline = !navigator.onLine;
    }
  }
  async function init() {
    authError = '';
    busy = true;
    try {
      status = await authStatus();
      if (status.authenticated) await refresh();
      else if (b) {
        const s = status;
        lock();
        status = s;
      }
    } catch (e) {
      authError = errorText(e);
    } finally {
      busy = false;
    }
  }
  async function login() {
    if (!status || busy) return;
    busy = true;
    authError = '';
    try {
      await authenticate(status.registered, code.trim());
      code = '';
      await init();
    } catch (e) {
      authError =
        e instanceof DOMException
          ? 'Passkey cancelled or unavailable. Try again on the configured HTTPS address.'
          : errorText(e);
    } finally {
      busy = false;
    }
  }
  async function signout() {
    busy = true;
    try {
      await logout();
      lock();
      await init();
    } catch (e) {
      warning = errorText(e);
    } finally {
      busy = false;
    }
  }
  function expired() {
    lock();
    void init();
  }
  function resume() {
    offline = false;
    void init();
    revision++;
  }
  function visible() {
    if (document.visibilityState === 'visible' && navigator.onLine && !seed && !row) resume();
  }
  function disconnected() {
    offline = true;
  }
  onMount(() => {
    try {
      const saved = localStorage.getItem('ruler-view');
      if (saved === 'rings' || saved === 'pocket') view = saved;
    } catch {}
    void init();
    if (standalone) return;
    const timer = setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        status?.authenticated &&
        !seed &&
        !row &&
        navigator.onLine
      ) {
        void refresh();
        revision++;
      }
    }, 60000);
    window.addEventListener('online', resume);
    window.addEventListener('offline', disconnected);
    window.addEventListener('sessionexpired', expired);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      clearTimeout(timeout);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('sessionexpired', expired);
      document.removeEventListener('visibilitychange', visible);
    };
  });
</script>

{#snippet picker()}
  <div class="themes" role="group" aria-label="Theme">
    {#each themes as theme}
      <button aria-pressed={palette === theme.id} on:click={() => setPalette(theme.id)}>
        <span aria-hidden="true" data-preview={theme.id}></span>{theme.name}
      </button>
    {/each}
  </div>
{/snippet}

<svelte:window on:popstate={popped} />
<svelte:head><title>{labels[route]} · Ruler</title></svelte:head>
{#if status?.authenticated && b && o}
  {#if standalone && !seed && !row && !potSheetOpen}<DemoNote />{/if}
  <main class:dashboard={route === 'home'}>
    {#if route !== 'pots'}<header class="top">
      {#if route !== 'home' && (!tabs.some((t) => t === route) || trail.length)}
        <button class="iconbutton" aria-label="Back" on:click={back}><Icon name="back" /></button>
      {/if}
      <div class="grow">
        <div class="eyebrow">
          {route === 'home'
            ? fmtDate(b.today, { weekday: 'long', day: 'numeric', month: 'short' })
            : 'Ruler'}{#if b.demo && !standalone}<span class="sample">Sample data</span>{/if}
        </div>
        <h1 tabindex="-1" bind:this={title}>
          {route === 'home'
            ? monthName(b.today)
            : route === 'category'
              ? (b.categories.find((c) => c.id === filters.categoryId)?.name ?? 'Category')
              : labels[route]}
        </h1>
      </div>
      {#if route === 'home' && view === 'ruler'}
        <div class="seg period" role="group" aria-label="Period">
          <button aria-pressed={$period === 'month'} on:click={() => ($period = 'month')}>Month</button><button aria-pressed={$period === 'week'} on:click={() => ($period = 'week')}>Week</button>
        </div>
      {/if}
      {#if route !== 'inbox'}
        <button
          class="iconbutton"
          aria-label={'Drafts · ' + o.inboxCount}
          on:click={() => go('inbox')}
        >
          <Icon name="inbox" />{#if o.inboxCount}<b class="count">{o.inboxCount}</b>{/if}
        </button>
      {/if}
      {#if route !== 'settings' && route !== 'home'}<button
          class="iconbutton"
          aria-label="Settings"
          on:click={() => go('settings')}
        >
          <Icon name="settings" />
        </button>{/if}
    </header>{/if}
    {#if offline || warning}
      <div class="notice" role="status">
        {offline ? 'Offline · Showing last synced figures. Save drafts only.' : warning}
        {#if !offline}<button class="text" on:click={resume}>Retry</button>{/if}
      </div>
    {/if}
    {#key route + '|' + JSON.stringify(filters)}
    <div class="page" class:back={navBack}>
      {#if route === 'home'}
        {#if standalone}
          <div class="seg" role="group" aria-label="Home layout">
            <button aria-pressed={view === 'ruler' && $below === 'bars'} on:click={() => { change('ruler'); $below = 'bars'; }}>Ruler</button>
            <button aria-pressed={view === 'ruler' && $below === 'bands'} on:click={() => { change('ruler'); $below = 'bands'; }}>Bands</button>
            <button aria-pressed={view === 'rings'} on:click={() => change('rings')}>Rings</button>
            <button aria-pressed={view === 'pocket'} on:click={() => change('pocket')}>Pocket</button>
          </div>
          {@render picker()}
        {/if}
        <Home {o} {go} {entry} {pocket} ruler={view === 'ruler'} today={b.today} {revision} draftCount={drafts.length + local} hidden={b.notLive ?? []} />
      {:else if route === 'activity'}
        <Activity {b} {filters} {open} {revision} />
      {:else if route === 'trends'}
        <Trends {go} today={b.today} {revision} />
      {:else if route === 'pots'}
        <Pots bind:potSheetOpen today={b.today} leave={back} />
      {:else if route === 'networth'}
        <NetWorth {o} {go} />
      {:else if route === 'settings'}
        <section class="card pad">
          <h2>Theme</h2>
          {@render picker()}
          <p>Teal and Classic follow your device’s light and dark modes. Your choice stays on this device.</p>
        </section>
        <section class="card pad">
          <h2>Home screen</h2>
          <div class="seg">
            <button aria-pressed={view === 'ruler'} on:click={() => change('ruler')}>Ruler</button><button
              aria-pressed={view === 'rings'}
              on:click={() => change('rings')}
            >
              Rings
            </button><button aria-pressed={view === 'pocket'} on:click={() => change('pocket')}>
              Pocket
            </button>
          </div>
          {#if view === 'ruler'}
            <h3>Under the graph</h3>
            <div class="seg">
              <button aria-pressed={$below === 'bars'} on:click={() => ($below = 'bars')}>Thin bars</button><button aria-pressed={$below === 'bands'} on:click={() => ($below = 'bands')}>Coloured bands</button>
            </div>
          {/if}
          <p>
            Changing the view doesn’t change your budget. All views keep bills and recurring costs separate
            from everyday spending.
          </p>
        </section>
        <section class="card pad">
          <h2>Ruler</h2>
          {#if !standalone}
            <p>
              {b.demo
                ? 'Demo · Sample data only. This is not your Actual budget.'
                : 'Private · Connected to your Actual budget.'}
            </p>
            <p>Open in Safari and choose Share → Add to Home Screen.</p>
          {/if}
          <button class="secondary" on:click={() => go('drafts')}>
            Saved drafts ({drafts.length + local})
          </button>
          <button class="secondary" on:click={resume}>Refresh data</button>
          {#if !b.demo}
            {#if local}<p>
                Unsent drafts stay encrypted on this device and sync after your next sign-in.
              </p>{/if}
            {#if offline}<p>Reconnect to sign out of the server.</p>{/if}
            <button class="warn secondary" disabled={busy || offline} on:click={signout}>
              Sign out
            </button>{/if}
        </section>
      {:else}
        <Details {b} {o} {route} {go} {filters} {entry} {open} {drafts} {local} {revision} saved={(t) => done(t)} />
      {/if}
    </div>
    {/key}
  </main>
  <nav aria-label="Main">
    {#each tabs as tab, i}
      {#if i === 2 && !b?.readOnly}<button class="add" aria-label="Add entry" on:click={() => entry()}>
          <Icon name="plus" size={23} stroke={2.1} /><span>Add</span>
        </button>{/if}
      <button aria-current={route === tab ? 'page' : undefined} on:click={() => go(tab, {}, true)}>
        <Icon
          name={tab === 'home' ? (pocket ? 'wallet' : view === 'ruler' ? 'home' : 'rings') : tab}
          size={23}
          stroke={route === tab ? 2.2 : 1.8}
        />
        <span>{tab === 'home' ? (pocket ? 'Pocket' : view === 'ruler' ? 'Home' : 'Rings') : labels[tab]}</span>
      </button>
    {/each}
  </nav>
  {#if seed}<Entry {seed} {resumeId} {b} {close} {done} />{/if}
  {#if row}<Transaction {row} {b} {close} {done} {startUndo} />{/if}
  {#if toast}
    <div class="toast" role="status">
      <Icon name="check" size={18} /><span class="grow">{toast}</span>
      {#if latest}<button
          on:click={() => {
            if (latest) open(latest);
            toast = '';
          }}
        >
          View
        </button>{/if}
      {#if latest?.canUndo}<button
          on:click={() => {
            if (latest) open(latest, true);
            toast = '';
          }}
        >
          Undo
        </button>{/if}
    </div>
  {/if}
{:else}
  <main class="login">
    {#if !standalone}<img src="/icon.svg" alt="" width="76" height="76" />{/if}
    <h1>Ruler</h1>
    {#if status && !status.authenticated}
      <form class="card pad" on:submit|preventDefault={login}>
        {#if !status.registered}
          <label>
            One-time setup code<input
              type="password"
              bind:value={code}
              required
              maxlength="240"
              autocomplete="one-time-code"
            />
          </label>
          <p>Enter the code from your server to register your passkey.</p>
        {:else}<p>Unlock your private budget with your passkey.</p>{/if}
        <button class="primary" disabled={busy}>
          <Icon name="lock" size={18} />{busy
            ? 'Please wait…'
            : status.registered
              ? 'Use passkey'
              : 'Create passkey'}
        </button>
      </form>
    {:else if !authError && !warning}<p role="status">Opening your budget…</p>{/if}
    {#if authError || warning}
      <p class="error" role="alert">{authError || warning}</p>
      <button class="secondary" disabled={busy} on:click={init}>Try again</button>
    {/if}
  </main>
{/if}
