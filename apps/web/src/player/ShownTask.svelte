<script lang="ts">
  import type { Show } from '@sinf/shared';
  import type { LessonBundle } from '../lib/content.js';
  import LessonPlayer from './LessonPlayer.svelte';

  /**
   * A task the teacher is showing how to do (STAGE10 S6; ADR-037), as the projector and the
   * children see it: the task's own screen, drawn from the state of the teacher's one. It takes no
   * input, and a new showing starts it from the beginning.
   */
  let { bundle, show }: { bundle: LessonBundle; show: Show } = $props();
</script>

{#key show.run}
  <LessonPlayer
    lesson={bundle.lesson}
    course={bundle.course}
    pics={bundle.pics}
    index={show.index}
    navigation="locked"
    header={false}
    interactive={false}
    show={{ role: 'follow', state: show.state }}
  />
{/key}
