<script lang="ts">
  import type { Screen } from '@sinf/shared';
  import { fitSlide } from '../lib/fit.js';

  let { screen }: { screen: Extract<Screen, { kind: 'slide' | 'step' }> } = $props();
  const cls = $derived(screen.kind === 'step' ? (screen.layout ?? 'step') : screen.layout);
</script>

<!-- Slide HTML comes from the import, sanitized (ADR-005); pictures are lazy-loaded /content URLs. -->
<section class="slide {cls}" use:fitSlide>{@html screen.html}</section>
