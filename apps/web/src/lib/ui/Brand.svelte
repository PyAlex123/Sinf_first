<script lang="ts">
  import { t } from '../i18n/index.svelte.js';

  /**
   * The Sinf mark and name for the pages without the cabinet's menu: the child's way in, the
   * lesson, "Мои работы" (ADR-027). A link only where there is somewhere to go: a classroom
   * computer has no home page (H3), so there it is plain text.
   */
  let { href, class: extra = '' }: { href?: string | undefined; class?: string } = $props();
</script>

{#if href}
  <a class="brand {extra}" {href}>
    <span class="mark" aria-hidden="true"></span>
    <span class="name">{t('app.name')}</span>
  </a>
{:else}
  <span class="brand {extra}">
    <span class="mark" aria-hidden="true"></span>
    <span class="name">{t('app.name')}</span>
  </span>
{/if}

<style>
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: var(--control);
    color: var(--c-dark);
    text-decoration: none;
    font-weight: 800;
    font-size: var(--text-lg);
  }
  a.brand:hover {
    color: var(--c-dark);
  }
  /* The eight-pointed star of the Registan tiles, as in the cabinet's menu. */
  .mark {
    flex: none;
    width: 28px;
    height: 28px;
    background: var(--c-accent);
    clip-path: polygon(
      50% 0%,
      61% 25%,
      85% 15%,
      75% 39%,
      100% 50%,
      75% 61%,
      85% 85%,
      61% 75%,
      50% 100%,
      39% 75%,
      15% 85%,
      25% 61%,
      0% 50%,
      25% 39%,
      15% 15%,
      39% 25%
    );
  }
</style>
