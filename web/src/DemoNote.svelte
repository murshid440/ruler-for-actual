<script lang="ts">
  const standalone = import.meta.env.MODE === 'demo';
</script>

{#if standalone}
  <div class="demo-note" role="note">
    <span>Sample data, nothing is saved</span>
    <a href="https://github.com/murshid440/ruler-for-actual" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
  </div>
{/if}
