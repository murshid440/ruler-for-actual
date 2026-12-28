<script lang="ts">
  export let name: string;
  export let size = 21;
  export let stroke = 1.8;
  const d: Record<string, string> = {
    home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
    rings: 'M12 2a10 10 0 1 1-6.9 2.76M12 6a6 6 0 1 1-6 6M12 10a2 2 0 1 1-1 3.73',
    activity: 'M4 6h16m-4-4 4 4-4 4M20 18H4m4 4-4-4 4-4',
    trends: 'M4 20V12m6 8V8m6 12v-6m5 6V4',
    budgets: 'M10 3a9 9 0 1 0 11 11H10zM14 2v8h8a9 9 0 0 0-8-8Z',
    inbox: 'M3 13h5l2 3h4l2-3h5M3 13l3-9h12l3 9v7H3z',
    settings:
      'M3 7h3m4 0h11M3 17h11m4 0h3M6 7a2 2 0 1 1 4 0 2 2 0 1 1-4 0M14 17a2 2 0 1 1 4 0 2 2 0 1 1-4 0',
    where: 'M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z',
    vs: 'M3 18l5-6 4 3 8-10m0 0h-5m5 0v5',
    inout: 'M8 3v18m0 0-4-4m4 4 4-4M16 21V3m0 0-4 4m4-4 4 4',
    chevron: 'm9 6 6 6-6 6',
    back: 'm15 5-7 7 7 7',
    down: 'm5 9 7 7 7-7',
    plus: 'M5 12h14m-7-7v14',
    bank: 'M3 10 12 4l9 6M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18',
    close: 'm5 5 14 14M19 5 5 19',
    check: 'm4 13 5 5L20 6',
    wallet: 'M20 8H5a2.5 2.5 0 0 1-.5-5H18v5M2 6v13a2 2 0 0 0 2 2h16V8m1 5h-5a2 2 0 0 0 0 4h5Z',
    card: 'M3 5h18v14H3ZM3 10h18M6 15h4',
    gift: 'M3 8h18v4H3zm2 4v9h14v-9M12 8v13M12 8C2 8 4 1 8 3q3 1 4 5c10 0 8-7 4-5q-3 1-4 5',
    basket: 'M3 10h18l-3 10H6ZM6 10l4-6m8 6-4-6m-5 9 1 4m5-4-1 4',
    bag: 'M5 7h14l2 14H3ZM9 10V6a3 3 0 0 1 6 0v4',
    shop: 'M4 8h16v13H4Zm4 3V6a4 4 0 0 1 8 0v5',
    food: 'M4 3v5a3 3 0 0 0 6 0V3M7 3v18m11 0V3c-3 2-4 6-4 10h4',
    cup: 'M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6Zm13 1h2a3 3 0 0 1 0 6h-2M7 3v1m4-1v1m4-1v1',
    train: 'M5 6q0-3 3-3h8q3 0 3 3v9q0 3-3 3H8q-3 0-3-3zM5 11h14m-7 0V3M9 14h.1m6 0h.1M8 18l-3 3m11-3 3 3',
    tag: 'M3 4h9l9 9-8 8L3 11Zm5 4h.1',
    flame:
      'M12 2c.2 7-8 8-8 13a8 8 0 1 0 16 0c0-3-1-5-3-7 0 2-.6 3-2 4 1-4 0-7-3-10Zm0 12q-6 6 0 9 6-3 0-9Z',
    star: 'M12 2l2.6 7.3L22 12l-7.4 2.7L12 22l-2.6-7.3L2 12l7.4-2.7Z',
    target: 'M20 10a9 9 0 1 1-6-6M16 11a5 5 0 1 1-4-4m0 5 8-9m-3 0v3h4',
    heart: 'M12 21 4 13C-2 7 6-1 12 6c6-7 14 1 8 7Z',
    calendar: 'M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16m-12 4h1m3 0h1m3 0h1m-9 3h1m3 0h1',
    income: 'M12 3v13m-5-5 5 5 5-5M3 16v5h18v-5',
    bill: 'M5 3h14v18l-4-2-3 2-3-2-4 2ZM9 8h6m-6 4h6',
    repeat: 'M5 10a7 7 0 0 1 12-3l2 2m0-5v5h-5m5 5a7 7 0 0 1-12 3l-2-2m0 5v-5h5',
    search: 'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14Zm5 12 6 6',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Zm0 8v5m0-9v.2',
    lock: 'M5 10h14v11H5Zm3 0V7a4 4 0 1 1 8 0v3m-4 5v2',
    arrow: 'M5 19 19 5M8 5h11v11',
    undo: 'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 0 12',
    edit: 'M4 16 17 3l4 4L8 20l-5 1Zm10-10 4 4',
    del: 'M9 5h12v14H9l-6-7zM12 9l6 6m0-6-6 6',
    list: 'M8 6h12M8 12h12M8 18h12M3 6h.5M3 12h.5M3 18h.5',
  };
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={d[name] ?? d.tag} />
</svg>
