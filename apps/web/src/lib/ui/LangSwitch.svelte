<script lang="ts">
  import { i18n, LOCALE_NAMES, t } from '../i18n/index.svelte.js';
  import Icon from './Icon.svelte';
  import MoreMenu from './MoreMenu.svelte';
  import type { MenuItem } from './types.js';

  /**
   * The interface language, as on the STAGE7 canvas: one quiet button with the language in use that
   * opens the choice (author's test, 2026-12-15: three segments with a black one shouted louder than
   * the page's own buttons). `compact` — "RU" on the button, for a phone's header; the list always
   * names the languages in full.
   */
  let { compact = false }: { compact?: boolean } = $props();

  const items = $derived<MenuItem[]>(
    i18n.locales.map((locale) => ({
      label: LOCALE_NAMES[locale],
      selected: i18n.locale === locale,
      onclick: () => void i18n.set(locale),
    })),
  );
</script>

<div class="lang" data-lang>
  <MoreMenu {items} label={t('common.language')} narrow>
    {#snippet button()}
      <span class="current">
        <Icon name="globe" size={18} />
        <span class="visually-hidden">{t('common.language')}:</span>
        <span>{compact ? i18n.locale.toUpperCase() : LOCALE_NAMES[i18n.locale]}</span>
        <Icon name="down" size={16} />
      </span>
    {/snippet}
  </MoreMenu>
</div>

<style>
  .lang {
    display: inline-flex;
    flex: none;
  }
  .current {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    color: var(--c-text);
    font-weight: 600;
    white-space: nowrap;
  }
</style>
