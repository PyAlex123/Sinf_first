<script lang="ts">
  import type { PageProps } from '../../lib/router.svelte.js';
  import Lessons from './Lessons.svelte';

  /** "Lessons › My lessons" (STAGE7 R8): the same page as the state programme, on its own tab. */
  let props: PageProps = $props();
</script>

<Lessons {...props} tab="mine" />
