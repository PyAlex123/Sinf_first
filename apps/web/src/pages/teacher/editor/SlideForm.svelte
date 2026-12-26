<script lang="ts">
  import type { AuthoredBlock } from '@sinf/shared';
  import { api } from '../../../lib/api.js';
  import { t } from '../../../lib/i18n/index.svelte.js';
  import { pictureFromFile } from '../../../lib/images.js';
  import Button from '../../../lib/ui/Button.svelte';

  /** One slide of a stage (stage 4, W2): its title, text, list and picture. */
  type Slide = Extract<AuthoredBlock, { kind: 'slide' }>;
  let {
    block = $bindable(),
    onduplicate,
    onremove,
    onerror,
  }: {
    block: Slide;
    onduplicate: () => void;
    onremove: () => void;
    onerror: (message: string | null) => void;
  } = $props();

  let uploading = $state(false);
  const bulletsText = $derived(block.bullets.join('\n'));

  function setBullets(value: string): void {
    block.bullets = value
      .split('\n')
      .slice(0, 12)
      .map((l) => l.slice(0, 200));
  }

  async function pickImage(file: File | undefined): Promise<void> {
    if (!file) return;
    const target = block;
    uploading = true;
    onerror(null);
    try {
      const picture = await pictureFromFile(file);
      const asset = await api.uploadAsset(picture.blob, 'webp');
      target.image = { sha: asset.sha, ext: 'webp', width: picture.width, height: picture.height };
    } catch {
      onerror(t('editor.imageFailed'));
    } finally {
      uploading = false;
    }
  }
</script>

<h2>{t('editor.slide')}</h2>
<label>
  <span>{t('editor.slideTitle')}</span>
  <input bind:value={block.title} maxlength="120" data-field="slide-title" />
</label>
<label>
  <span>{t('editor.slideText')}</span>
  <textarea bind:value={block.text} maxlength="1500" rows="5" data-field="slide-text"></textarea>
</label>
<label>
  <span>{t('editor.slideBullets')}</span>
  <textarea
    value={bulletsText}
    oninput={(e) => setBullets(e.currentTarget.value)}
    rows="4"
    data-field="slide-bullets"
  ></textarea>
</label>
<div class="image">
  {#if block.image}
    <img
      src={`/content/_assets/${block.image.sha}.${block.image.ext}`}
      alt={t('editor.picture')}
      width={block.image.width}
      height={block.image.height}
    />
    <Button size="sm" variant="ghost" onclick={() => (block.image = null)}>
      {t('editor.removePicture')}
    </Button>
  {/if}
  <label class="file">
    {uploading
      ? t('files.uploading')
      : block.image
        ? t('editor.changePicture')
        : t('editor.addPicture')}
    <input
      type="file"
      accept="image/png,image/jpeg,image/webp"
      disabled={uploading}
      onchange={(e) => void pickImage(e.currentTarget.files?.[0])}
      data-field="slide-image"
    />
  </label>
</div>
<div class="row">
  <Button size="sm" variant="secondary" onclick={onduplicate}>{t('editor.duplicate')}</Button>
  <Button size="sm" variant="ghost" onclick={onremove}>{t('editor.removeSlide')}</Button>
</div>

<style>
  .image {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    flex-wrap: wrap;
  }
  .image img {
    max-width: 240px;
    max-height: 140px;
    width: auto;
    height: auto;
    border-radius: var(--radius-sm);
    border: 1px solid var(--c-field-line);
  }
</style>
