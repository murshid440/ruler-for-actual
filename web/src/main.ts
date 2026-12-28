import { mount } from 'svelte';
import App from './App.svelte';
import { applyTheme, paletteFor } from './themes';
import './app.css';

let stored = null;
try {
  stored = localStorage.getItem('ruler-palette');
} catch {}
applyTheme(paletteFor(stored));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () =>
  applyTheme(paletteFor(document.documentElement.dataset.palette)),
);
mount(App, { target: document.querySelector('#app')! });
if (import.meta.env.MODE !== 'demo' && import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {
    // Storage may be disabled; the online app remains fully usable.
  });
}
