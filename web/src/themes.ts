export const themes = [
  { id: 'teal', name: 'Teal' },
  { id: 'classic', name: 'Classic' },
  { id: 'midnight', name: 'Midnight' },
  { id: 'paper', name: 'Paper' },
  { id: 'gold', name: 'Gold' },
] as const;
export type Palette = (typeof themes)[number]['id'];
export function paletteFor(value?: string | null): Palette {
  return themes.find(theme => theme.id === value)?.id ?? 'teal';
}

export function applyTheme(value: Palette) {
  const root = document.documentElement;
  root.dataset.palette = value;
  const style = getComputedStyle(root);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', style.getPropertyValue('--bg').trim());
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', style.colorScheme);
}
