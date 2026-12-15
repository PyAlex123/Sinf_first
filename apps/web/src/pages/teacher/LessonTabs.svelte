<script lang="ts">
  import { t } from '../../lib/i18n/index.svelte.js';
  import Tabs from '../../lib/ui/Tabs.svelte';

  /**
   * The tabs of the "Lessons" section (STAGE7 R2, R8): the state programme, my own lessons, the
   * library and the practice tasks — each one a page of its own.
   */
  let { selected }: { selected: 'course' | 'mine' | 'library' | 'practice' } = $props();
</script>

<Tabs
  label={t('nav.lessons')}
  {selected}
  tabs={[
    { id: 'course', label: t('lessons.tab.course'), href: '/teacher/lessons' },
    { id: 'mine', label: t('own.title'), href: '/teacher/lessons/mine' },
    { id: 'library', label: t('library.title'), href: '/teacher/library' },
    { id: 'practice', label: t('lessons.tab.practice'), href: '/teacher/practice' },
  ]}
/>
