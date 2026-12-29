<script lang="ts">
  /**
   * The author's scenario as it is (R4, ADR-027): lines to say, what the children do, figures, steps
   * and tables, already cleaned by the import. Used by "Подготовка к уроку" and by the lesson panel.
   * The author's "на экран" buttons carry the screen's index; without `onOpen` they are hidden.
   */
  let { html, onOpen }: { html: string; onOpen?: ((screen: number) => void) | undefined } =
    $props();

  function click(event: MouseEvent): void {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-open]');
    if (!button || !onOpen) return;
    const n = Number(button.dataset['open']);
    if (Number.isInteger(n) && n >= 0) onOpen(n);
  }
</script>

<!-- The buttons inside are real buttons: a click or Enter on one bubbles up here. -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="scn" class:noopen={!onOpen} onclick={click}>{@html html}</div>

<style>
  .scn {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    line-height: var(--leading-normal);
  }
  .scn :global(p),
  .scn :global(h4),
  .scn :global(ol),
  .scn :global(ul),
  .scn :global(figure) {
    margin: 0;
  }
  .scn :global(h4) {
    margin-top: var(--space-2);
    font-size: var(--text-md);
    color: var(--c-dark);
  }
  .scn :global(.say) {
    margin: 0;
    padding: var(--space-3) var(--space-4);
    border-left: 4px solid var(--c-accent);
    border-radius: 0 var(--radius) var(--radius) 0;
    background: var(--c-accent-softer);
  }
  .scn :global(.say > span),
  .scn :global(.kids > span) {
    display: block;
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--c-accent-ink);
  }
  .scn :global(.say i) {
    font-style: normal;
    font-size: var(--text-lg);
    color: var(--c-dark);
  }
  .scn :global(.kids) {
    padding: var(--space-2) var(--space-4);
    border-left: 4px solid var(--c-sun);
    background: var(--c-sun-softer);
  }
  .scn :global(.kids > span) {
    color: var(--c-sun-ink);
  }
  .scn :global(.note) {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
    background: var(--c-bg);
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .scn :global(.fig) {
    max-width: 640px;
  }
  /* Pictures of the second engine are photographs of the lesson's screens (stage 13). */
  .scn :global(.fig img) {
    display: block;
    max-width: 100%;
    height: auto;
    border-radius: var(--radius-sm);
  }
  .scn :global(.fig-box svg) {
    display: block;
    width: 100%;
    height: auto;
    border-radius: var(--radius-sm);
  }
  .scn :global(figcaption) {
    margin-top: 4px;
    font-size: var(--text-sm);
    color: var(--c-muted);
  }
  .scn :global(.stepcard) {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius);
  }
  .scn :global(.sc-head) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .scn :global(.sc-head h4) {
    margin: 0;
  }
  .scn :global(.sc-n) {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--c-line-soft);
    font-weight: 700;
  }
  .scn :global(.stars) {
    color: var(--c-star-ink);
  }
  .scn :global([data-open]) {
    margin-left: auto;
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-pill);
    background: var(--c-surface);
    color: var(--c-accent-ink);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .scn :global([data-open]:hover) {
    border-color: var(--c-accent);
  }
  .scn :global(ol),
  .scn :global(ul) {
    padding-left: var(--space-5);
  }
  .scn :global(.tbl) {
    width: 100%;
    border-collapse: collapse;
  }
  .scn :global(.tbl th),
  .scn :global(.tbl td) {
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--c-line-soft);
    text-align: left;
    vertical-align: top;
  }
  .scn :global(.tbl th) {
    font-size: var(--text-sm);
    color: var(--c-muted);
  }

  .noopen :global([data-open]) {
    display: none;
  }
</style>
