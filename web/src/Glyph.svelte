<script lang="ts">
  import Icon from './Icon.svelte';
  import { categoryStyle } from './format';
  export let name = '';
  export let icon = '';
  export let color = '';
  $: style = categoryStyle(name);
</script>

<span class="glyph" style:--tint={color || style.color}><Icon name={icon || style.icon} size={19} /></span>
