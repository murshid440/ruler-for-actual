<script lang="ts">
  import { monthName, shift } from './format';
  import Icon from './Icon.svelte';
  export let month: string;
  export let max: string;
</script>

<div class="month">
  <button
    aria-label="Previous month"
    class="iconbutton"
    disabled={month <= '2000-01'}
    on:click={() => (month = shift(month, 'month', -1))}
  >
    <Icon name="back" size={18} />
  </button>
  <strong>{monthName(month, true)}</strong>
  <button
    aria-label="Next month"
    class="iconbutton"
    disabled={month >= max}
    on:click={() => (month = shift(month, 'month', 1))}
  >
    <Icon name="chevron" size={18} />
  </button>
</div>
