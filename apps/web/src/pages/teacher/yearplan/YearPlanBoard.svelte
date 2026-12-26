<script lang="ts">
  import {
    builtChanges,
    courseGrade,
    courseQuarter,
    firstFreeQuarter,
    insertSlot,
    ktpChangesOver,
    lessonDays,
    moveSlot,
    quarterSlots,
    removeSlot,
    type BoardSlot,
    type ClassCalendarResponse,
    type KtpGroup,
    type KtpPlan,
    type KtpSubject,
    type WeekSlot,
  } from '@sinf/shared';
  import { onDestroy, onMount } from 'svelte';
  import { api, ApiError } from '../../../lib/api.js';
  import { loadCourses } from '../../../lib/content.js';
  import { i18n, localeTag, t } from '../../../lib/i18n/index.svelte.js';
  import { router, type PageProps } from '../../../lib/router.svelte.js';
  import { me } from '../../../lib/stores/me.svelte.js';
  import AppShell from '../../../lib/ui/AppShell.svelte';
  import Button from '../../../lib/ui/Button.svelte';
  import Chips from '../../../lib/ui/Chips.svelte';
  import Icon from '../../../lib/ui/Icon.svelte';
  import Modal from '../../../lib/ui/Modal.svelte';
  import Notice from '../../../lib/ui/Notice.svelte';
  import PageHeader from '../../../lib/ui/PageHeader.svelte';
  import { draggable } from '../../../player/lib/drag.js';
  import SchoolCalendarEditor from '../SchoolCalendarEditor.svelte';
  import YearPlanSettings from './YearPlanSettings.svelte';

  /**
   * The board of a plan of the year (stage 11, Y3; ADR-031): four quarters with the lessons of each
   * and their dates, and a palette of ready lessons to drag in — the state programme, the club, the
   * teacher's own, the school's, the library. Every change is saved by itself; what is not of the
   * state programme is counted against what the school allows.
   */
  let { params }: PageProps = $props();
  const id = $derived(params['id'] ?? '');

  const ROMAN = ['I', 'II', 'III', 'IV'] as const;
  const QUARTERS = [1, 2, 3, 4] as const;
  const GROUPS: readonly KtpGroup[] = ['gos', 'krujok', 'own'];
  /** "Past the end": a drop on a quarter, not on a lesson of it. */
  const LAST = 9999;

  type TabId = 'gos' | 'krujok' | 'mine' | 'school' | 'library';
  interface Tile {
    id: string;
    title: string;
    group: KtpGroup;
    tab: TabId;
    grade: number | null;
    /** The quarter the author's course is of, where its name says so. */
    quarter: number | null;
    num: number | null;
  }

  let plan = $state<KtpPlan | null>(null);
  let slots = $state<BoardSlot[]>([]);
  let title = $state('');
  let subject = $state<KtpSubject>('gos');
  let hours = $state<number[]>([0, 0, 0, 0]);
  let week = $state<WeekSlot[]>([]);
  let version = $state(1);
  let allowed = $state(30);
  let calendar = $state<ClassCalendarResponse | null>(null);
  let ownCalendarOpen = $state(false);

  let catalog = $state<Tile[]>([]);
  let library = $state<Tile[]>([]);
  let tab = $state<TabId>('gos');
  let search = $state('');
  let onlyGrade = $state(true);
  let newTopic = $state<string[]>(['', '', '', '']);

  let status = $state<'saved' | 'dirty' | 'saving' | 'conflict'>('saved');
  let error = $state<string | null>(null);
  let saving = false;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;

  const grade = $derived(me.value?.classes.find((c) => c.id === plan?.classId)?.grade ?? null);
  const days = $derived(calendar ? lessonDays(calendar.calendar, week) : [[], [], [], []]);
  const ordered = $derived(QUARTERS.flatMap((q) => quarterSlots(slots, q)));
  const numberOf = $derived(new Map(ordered.map((slot, i) => [slot.key, i + 1])));
  const used = $derived(new Set(slots.flatMap((s) => (s.lessonId ? [s.lessonId] : []))));
  const share = $derived(builtChanges(subject, hours, slots));
  const percent = $derived(share.base > 0 ? Math.round((share.changed * 100) / share.base) : 0);
  const over = $derived(ktpChangesOver({ ...share, allowedPercent: allowed }));
  const yearTotal = $derived(hours.reduce((sum, h) => sum + h, 0));

  const tabs = $derived(
    (['gos', 'krujok', 'mine', 'school', 'library'] as const).map((one) => ({
      id: one,
      label: t(`yearPlan.tab.${one}`),
    })),
  );
  const shown = $derived.by(() => {
    const query = search.trim().toLowerCase();
    const list = tab === 'library' ? library : catalog.filter((tile) => tile.tab === tab);
    return list
      .filter((tile) => !onlyGrade || grade === null || tile.grade === null || tile.grade === grade)
      .filter((tile) => !query || tile.title.toLowerCase().includes(query))
      .slice(0, 80);
  });

  const dayFormat = $derived(
    new Intl.DateTimeFormat(localeTag(i18n.locale), {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }),
  );
  const showDay = (date: string | null | undefined): string =>
    date ? dayFormat.format(new Date(`${date}T00:00:00Z`)) : '';

  // ---------- loading

  function apply(p: KtpPlan): void {
    plan = p;
    title = p.title;
    subject = p.built?.subject ?? 'gos';
    hours = [...(p.built?.hours ?? [0, 0, 0, 0])];
    week = [...(p.built?.week ?? [])];
    version = p.built?.version ?? 1;
    allowed = p.changes.allowedPercent;
    slots = p.items.map((item) => ({
      key: item.id,
      id: item.id,
      quarter: item.quarter ?? 1,
      lessonId: item.lessonId,
      topic: item.topic,
      group: item.group ?? 'gos',
      isDone: item.isDone,
    }));
  }

  async function loadCalendar(): Promise<void> {
    if (!plan?.built) return;
    calendar = await api.classCalendar(plan.classId, plan.built.year);
  }

  async function loadCatalog(): Promise<void> {
    const [courses, mine, school] = await Promise.all([
      loadCourses(),
      api.authoredLessons('mine'),
      api.authoredLessons('school'),
    ]);
    catalog = [
      ...courses.flatMap((course) =>
        course.lessons
          .filter((lesson) => lesson.group !== 'own')
          .map((lesson): Tile => ({
            id: lesson.id,
            title: lesson.title,
            group: lesson.group === 'krujok' ? 'krujok' : 'gos',
            tab: lesson.group === 'krujok' ? 'krujok' : 'gos',
            grade: courseGrade(course.id),
            quarter: courseQuarter(course.id),
            num: lesson.num,
          })),
      ),
      ...mine.lessons.map((l): Tile => ({
        id: l.id,
        title: l.title,
        group: 'own',
        tab: 'mine',
        grade: l.grade,
        quarter: null,
        num: null,
      })),
      ...school.lessons
        .filter((l) => !mine.lessons.some((own) => own.id === l.id))
        .map((l): Tile => ({
          id: l.id,
          title: l.title,
          group: 'own',
          tab: 'school',
          grade: l.grade,
          quarter: null,
          num: null,
        })),
    ];
  }

  // The library is asked only when its tab is open, and again as the teacher types.
  let libraryTimer: ReturnType<typeof setTimeout> | null = null;
  $effect(() => {
    if (tab !== 'library') return;
    const query = search.trim();
    const wanted = onlyGrade ? grade : null;
    if (libraryTimer) clearTimeout(libraryTimer);
    libraryTimer = setTimeout(() => {
      void api
        .library('lesson', wanted, query)
        .then((res) => {
          library = res.items.map((item): Tile => ({
            id: item.id,
            title: item.title,
            group: 'own',
            tab: 'library',
            grade: item.grade,
            quarter: null,
            num: null,
          }));
        })
        .catch(() => (library = []));
    }, 300);
  });

  onMount(() => {
    void (async () => {
      try {
        const [p] = await Promise.all([api.ktp(id), me.load()]);
        if (p.kind !== 'built') {
          router.navigate(`/teacher/ktp/${id}`, { replace: true });
          return;
        }
        apply(p);
        await Promise.all([loadCalendar(), loadCatalog()]);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.navigate('/teacher/login', { replace: true });
        } else {
          error =
            e instanceof ApiError && e.status === 404 ? t('common.notFound') : t('common.error');
        }
      }
    })();
  });

  // ---------- saving: every change, by itself, the whole board

  function changed(): void {
    if (status === 'conflict') return;
    status = 'dirty';
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void save(), 800);
  }

  async function save(): Promise<void> {
    if (!plan || status === 'conflict') return;
    if (saving) {
      again = true;
      return;
    }
    if (timer) clearTimeout(timer);
    timer = null;
    saving = true;
    status = 'saving';
    error = null;
    const sent = QUARTERS.flatMap((q) => quarterSlots(slots, q));
    try {
      const res = await api.saveBuiltKtp(plan.id, {
        version,
        title: title.trim() || plan.title,
        subject,
        hours,
        week,
        slots: sent.map((s) => ({
          id: s.id,
          quarter: s.quarter,
          lessonId: s.lessonId,
          topic: s.topic,
          group: s.group,
        })),
      });
      version = res.built?.version ?? version + 1;
      allowed = res.changes.allowedPercent;
      // What was sent comes back in the same order, now with the rows it is kept in.
      const rows = new Map(sent.map((s, i) => [s.key, res.items[i]]));
      slots = slots.map((s) => {
        const row = rows.get(s.key);
        return row ? { ...s, id: row.id, isDone: row.isDone } : s;
      });
      status = again ? 'dirty' : 'saved';
    } catch (e) {
      if (e instanceof ApiError && e.code === 'version_conflict') status = 'conflict';
      else {
        status = 'dirty';
        error = t('common.error');
      }
    } finally {
      saving = false;
      if (again) {
        again = false;
        if (status !== 'conflict') timer = setTimeout(() => void save(), 300);
      }
    }
  }

  onDestroy(() => {
    if (libraryTimer) clearTimeout(libraryTimer);
    // Leaving with a change not sent yet: it is sent now.
    if (status === 'dirty') void save();
  });

  // ---------- the moves

  const newKey = (): string => `new-${Date.now().toString(36)}-${++seq}`;

  function addTile(tile: Tile, quarter?: number, index = LAST): void {
    if (used.has(tile.id)) return;
    const q = quarter ?? tile.quarter ?? firstFreeQuarter(slots, hours);
    slots = insertSlot(
      slots,
      {
        key: newKey(),
        id: null,
        quarter: q,
        lessonId: tile.id,
        topic: tile.title,
        group: tile.group,
        isDone: false,
      },
      q,
      index,
    );
    changed();
  }

  /** Every lesson of the open tab that is not on the board yet, in the course's order. */
  function fill(): void {
    const tiles = shown
      .filter((tile) => !used.has(tile.id))
      .sort((a, b) => (a.quarter ?? 9) - (b.quarter ?? 9) || (a.num ?? 0) - (b.num ?? 0));
    let next = slots;
    for (const tile of tiles) {
      const q = tile.quarter ?? firstFreeQuarter(next, hours);
      next = insertSlot(
        next,
        {
          key: newKey(),
          id: null,
          quarter: q,
          lessonId: tile.id,
          topic: tile.title,
          group: tile.group,
          isDone: false,
        },
        q,
        LAST,
      );
    }
    if (next !== slots) {
      slots = next;
      changed();
    }
  }

  function addTopic(quarter: number): void {
    const text = (newTopic[quarter - 1] ?? '').trim().slice(0, 300);
    if (!text) return;
    slots = insertSlot(
      slots,
      {
        key: newKey(),
        id: null,
        quarter,
        lessonId: null,
        topic: text,
        // A topic in words is the plan's own subject until the teacher says otherwise.
        group: subject === 'krujok' ? 'krujok' : 'gos',
        isDone: false,
      },
      quarter,
      LAST,
    );
    newTopic[quarter - 1] = '';
    changed();
  }

  function place(el: HTMLElement): { quarter: number; index: number } | null {
    const quarter = Number(el.dataset['q']);
    const index = Number(el.dataset['i']);
    return quarter >= 1 && quarter <= 4 && Number.isInteger(index) ? { quarter, index } : null;
  }

  function dropTile(tile: Tile, el: HTMLElement): void {
    const at = place(el);
    if (at) addTile(tile, at.quarter, at.index);
  }

  function dropSlot(key: string, el: HTMLElement): void {
    const at = place(el);
    if (!at) return;
    slots = moveSlot(slots, key, at.quarter, at.index);
    changed();
  }

  /** One place up or down; past the edge of a quarter — into the next one. */
  function step(slot: BoardSlot, by: -1 | 1): void {
    const list = quarterSlots(slots, slot.quarter);
    const i = list.findIndex((s) => s.key === slot.key);
    if (by === -1) {
      if (i > 0) slots = moveSlot(slots, slot.key, slot.quarter, i - 1);
      else if (slot.quarter > 1) slots = moveSlot(slots, slot.key, slot.quarter - 1, LAST);
      else return;
    } else {
      if (i < list.length - 1) slots = moveSlot(slots, slot.key, slot.quarter, i + 2);
      else if (slot.quarter < 4) slots = moveSlot(slots, slot.key, slot.quarter + 1, 0);
      else return;
    }
    changed();
  }

  function setGroup(key: string, group: KtpGroup): void {
    slots = slots.map((s) => (s.key === key ? { ...s, group } : s));
    changed();
  }

  function remove(key: string): void {
    slots = removeSlot(slots, key);
    changed();
  }
</script>

<AppShell wide>
  <PageHeader
    crumbs={[
      { href: '/teacher/ktp', label: t('ktp.title') },
      { label: title || t('yearPlan.board') },
    ]}
    title={title || t('yearPlan.board')}
    subtitle={plan
      ? `${plan.className} · ${(plan.built?.year ?? '').replace('-', '–')}`
      : undefined}
  >
    {#snippet actions()}
      <span class="status" data-status={status}>{t(`editor.status.${status}`)}</span>
      {#if plan}
        <Button variant="secondary" href={`/teacher/ktp/${plan.id}`}>{t('yearPlan.table')}</Button>
      {/if}
    {/snippet}
  </PageHeader>

  {#if error}<Notice kind="error">{error}</Notice>{/if}
  {#if status === 'conflict'}
    <Notice kind="warn">
      {t('yearPlan.conflict')}
      <Button size="sm" variant="secondary" onclick={() => location.reload()}>
        {t('yearPlan.reload')}
      </Button>
    </Notice>
  {/if}

  {#if plan}
    <section class="top" data-year-board>
      <div class="share" class:over data-share={percent}>
        {#if subject === 'gos'}
          <div class="share-text">
            <strong
              >{t('yearPlan.share', { changed: share.changed, base: share.base, percent })}</strong
            >
            <span>{t('yearPlan.shareAllowed', { percent: allowed })}</span>
          </div>
          <div
            class="bar"
            role="progressbar"
            aria-label={t('yearPlan.shareLabel')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <i style:width={`${Math.min(percent, 100)}%`}></i>
            <b style:left={`${Math.min(allowed, 100)}%`}></b>
          </div>
          {#if over}<span class="warn" data-over>{t('yearPlan.shareOver')}</span>{/if}
        {:else}
          <span class="muted">{t('yearPlan.shareClub')}</span>
        {/if}
      </div>
    </section>

    <details class="setup">
      <summary>{t('yearPlan.setup', { total: yearTotal })}</summary>
      <label class="title">
        <span>{t('yearPlan.title')}</span>
        <input bind:value={title} maxlength="120" oninput={changed} data-field="title" />
      </label>
      <YearPlanSettings
        bind:subject
        bind:week
        bind:hours
        calendar={calendar?.calendar ?? null}
        onchange={changed}
      />
    </details>

    {#if calendar?.source === 'default'}
      <Notice kind="info">
        {#if calendar.schoolId}
          {t('yearPlan.calendar.defaultSchool')}
          {#if calendar.editable}
            <a href={`/school/${calendar.schoolId}#calendar`}>{t('yearPlan.calendar.open')}</a>
          {/if}
        {:else}
          {t('yearPlan.calendar.defaultOwn')}
          <button type="button" class="link" onclick={() => (ownCalendarOpen = true)}>
            {t('yearPlan.calendar.open')}
          </button>
        {/if}
      </Notice>
    {/if}

    <div class="board">
      <aside class="palette" aria-label={t('yearPlan.palette')}>
        <Chips
          items={tabs}
          selected={tab}
          onselect={(one) => (tab = one as TabId)}
          label={t('yearPlan.palette')}
          size="sm"
        />
        <input
          class="search"
          type="search"
          bind:value={search}
          placeholder={t('yearPlan.search')}
          aria-label={t('yearPlan.search')}
        />
        {#if grade !== null}
          <label class="check">
            <input type="checkbox" bind:checked={onlyGrade} />
            {t('yearPlan.onlyGrade', { grade })}
          </label>
        {/if}
        <ul class="tiles" data-palette={tab}>
          {#each shown as tile (tile.id)}
            {@const taken = used.has(tile.id)}
            <li>
              <div
                class="tile {tile.group}"
                class:taken
                data-tile={tile.id}
                use:draggable={{
                  disabled: taken,
                  onDrop: (el) => dropTile(tile, el),
                  onSelect: () => undefined,
                }}
              >
                <span class="tile-title">
                  {#if tile.num !== null}<b>{tile.num}.</b>{/if}
                  {tile.title}
                </span>
                {#if taken}<small>{t('yearPlan.taken')}</small>{/if}
              </div>
              <button
                type="button"
                class="icon"
                disabled={taken}
                aria-label={t('yearPlan.add', { title: tile.title })}
                title={t('yearPlan.addHint')}
                onclick={() => addTile(tile)}
                data-add={tile.id}
              >
                <Icon name="plus" size={16} />
              </button>
            </li>
          {:else}
            <li class="empty muted">{t(`yearPlan.empty.${tab}`)}</li>
          {/each}
        </ul>
        {#if (tab === 'gos' || tab === 'krujok') && shown.some((tile) => !used.has(tile.id))}
          <Button size="sm" variant="secondary" onclick={fill} data-fill>
            {t('yearPlan.fill')}
          </Button>
        {/if}
        <p class="muted hint">{t('yearPlan.paletteHint')}</p>
      </aside>

      <div class="quarters">
        {#each QUARTERS as q (q)}
          {@const list = quarterSlots(slots, q)}
          {@const want = hours[q - 1] ?? 0}
          {@const have = days[q - 1]?.length ?? 0}
          {@const span = calendar?.calendar.quarters[q - 1]}
          <section class="quarter" data-quarter={q}>
            <header>
              <h2>{t('programs.quarter', { n: ROMAN[q - 1] ?? q })}</h2>
              <span class="count" class:full={list.length >= want && want > 0} data-count>
                {t('yearPlan.count', { have: list.length, want })}
              </span>
              {#if span}
                <span class="muted dates">{showDay(span.from)} – {showDay(span.to)}</span>
              {/if}
              {#if want > have && week.length > 0}
                <span class="warn" data-no-days>{t('yearPlan.noDays', { days: have })}</span>
              {/if}
            </header>
            <ol class="slots" data-slot data-q={q} data-i={LAST}>
              {#each list as slot, i (slot.key)}
                <li
                  class="tile placed {slot.group}"
                  class:extra={i >= want}
                  class:plain={!slot.lessonId}
                  data-slot
                  data-q={q}
                  data-i={i}
                  data-lesson={slot.lessonId ?? ''}
                >
                  <div
                    class="grab"
                    use:draggable={{
                      onDrop: (el) => dropSlot(slot.key, el),
                      onSelect: () => undefined,
                    }}
                  >
                    <span class="meta">
                      <b>{numberOf.get(slot.key)}</b>
                      <span data-date>{showDay(days[q - 1]?.[i]) || t('yearPlan.noDate')}</span>
                      {#if slot.isDone}<span class="done">✓</span>{/if}
                      {#if i >= want}<span class="warn">{t('yearPlan.extra')}</span>{/if}
                    </span>
                    <span class="tile-title">{slot.topic}</span>
                    {#if !slot.lessonId}<small>{t('yearPlan.plain')}</small>{/if}
                  </div>
                  <div class="tools">
                    <select
                      value={slot.group}
                      aria-label={t('yearPlan.group')}
                      onchange={(e) => setGroup(slot.key, e.currentTarget.value as KtpGroup)}
                      data-group
                    >
                      {#each GROUPS as g (g)}
                        <option value={g} title={t(`yearPlan.group.${g}`)}>
                          {t(`yearPlan.groupShort.${g}`)}
                        </option>
                      {/each}
                    </select>
                    <button
                      type="button"
                      class="icon"
                      aria-label={t('yearPlan.up')}
                      onclick={() => step(slot, -1)}
                      data-up
                    >
                      <Icon name="up" size={16} />
                    </button>
                    <button
                      type="button"
                      class="icon"
                      aria-label={t('yearPlan.down')}
                      onclick={() => step(slot, 1)}
                      data-down
                    >
                      <Icon name="down" size={16} />
                    </button>
                    <button
                      type="button"
                      class="icon"
                      aria-label={t('yearPlan.remove', { title: slot.topic })}
                      onclick={() => remove(slot.key)}
                      data-remove
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </div>
                </li>
              {/each}
              {#each Array.from({ length: Math.max(0, want - list.length) }, (_, n) => list.length + n) as i (i)}
                <li class="free" data-slot data-q={q} data-i={LAST} data-free>
                  <span>{showDay(days[q - 1]?.[i]) || t('yearPlan.noDate')}</span>
                  <span>{t('yearPlan.free')}</span>
                </li>
              {/each}
            </ol>
            <form
              class="topic"
              onsubmit={(e) => {
                e.preventDefault();
                addTopic(q);
              }}
            >
              <input
                bind:value={newTopic[q - 1]}
                maxlength="300"
                placeholder={t('yearPlan.topic')}
                aria-label={t('yearPlan.topic')}
                data-field="topic"
              />
              <button type="submit" class="icon" aria-label={t('yearPlan.topicAdd')}>
                <Icon name="plus" size={16} />
              </button>
            </form>
          </section>
        {/each}
      </div>
    </div>
  {/if}
</AppShell>

<Modal bind:open={ownCalendarOpen} title={t('schoolCal.title')} width={760}>
  <SchoolCalendarEditor
    onsaved={() => {
      ownCalendarOpen = false;
      void loadCalendar();
    }}
  />
</Modal>

<style>
  .status {
    color: var(--c-muted);
    font-size: var(--text-sm);
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4) var(--space-6);
    align-items: end;
    margin-bottom: var(--space-3);
  }
  .title {
    display: grid;
    gap: var(--space-1);
    max-width: 520px;
    margin-bottom: var(--space-4);
    font-size: var(--text-sm);
    font-weight: 600;
  }
  .title input,
  .search,
  .topic input {
    min-height: var(--control-sm);
    padding: 0 var(--space-3);
    border: 1px solid var(--c-field-line);
    border-radius: var(--radius-sm);
    background: var(--c-surface);
    color: var(--c-dark);
    font: inherit;
    min-width: 0;
  }
  .title input {
    min-height: var(--control);
    border-radius: var(--radius);
  }
  .share {
    flex: 1 1 320px;
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }
  .share-text {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    align-items: baseline;
  }
  .share-text span,
  .muted {
    color: var(--c-muted);
  }
  .bar {
    position: relative;
    height: 10px;
    border-radius: var(--radius-pill);
    background: var(--c-line-soft);
  }
  .bar i {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    background: var(--c-accent);
  }
  .share.over .bar i {
    background: var(--c-danger);
  }
  /* The mark of what the school allows. */
  .bar b {
    position: absolute;
    top: -3px;
    width: 2px;
    height: 16px;
    background: var(--c-dark);
  }
  .warn {
    color: var(--c-danger);
    font-weight: 600;
  }
  .setup {
    margin-bottom: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
  }
  .setup summary {
    cursor: pointer;
    font-weight: 600;
  }
  .setup[open] summary {
    margin-bottom: var(--space-3);
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--c-link);
    text-decoration: underline;
    cursor: pointer;
  }
  .board {
    display: grid;
    grid-template-columns: 280px minmax(0, 1fr);
    gap: var(--space-4);
    align-items: start;
    margin-top: var(--space-3);
  }
  .palette {
    position: sticky;
    top: var(--space-3);
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    max-height: calc(100vh - var(--space-5));
    grid-template-rows: auto auto auto minmax(120px, 1fr) auto auto;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }
  .tiles {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
    align-content: start;
    overflow: auto;
  }
  .tiles li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-1);
    align-items: center;
  }
  .tiles .empty {
    display: block;
    padding: var(--space-3);
    font-size: var(--text-sm);
  }
  .hint {
    margin: 0;
    font-size: var(--text-xs);
  }

  /* A lesson as a tile: in the palette, on the board, and under the pointer while it is dragged. */
  .tile {
    display: grid;
    gap: 2px;
    padding: var(--space-2) var(--space-3);
    background: var(--c-surface);
    border: 1px solid var(--c-line-strong);
    border-left: 5px solid var(--c-accent);
    border-radius: var(--radius-sm);
    font-size: var(--text-sm);
    line-height: var(--leading-tight);
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  .tile.krujok {
    border-left-color: var(--c-sun);
  }
  .tile.own {
    border-left-color: var(--c-teal);
  }
  .tile.taken {
    opacity: 0.5;
    cursor: default;
  }
  .tile small {
    color: var(--c-muted);
    font-size: var(--text-xs);
  }
  .tile-title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }
  /* The copy that follows the pointer (`player/lib/drag.ts` adds `.drag` to it). */
  :global(.tile.drag),
  :global(.grab.drag) {
    position: fixed;
    z-index: 1000;
    pointer-events: none;
    box-shadow: var(--shadow-lg);
    opacity: 0.95;
  }
  :global(.grab.drag) {
    background: var(--c-surface);
    border: 1px solid var(--c-line-strong);
    border-radius: var(--radius-sm);
  }

  .quarters {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-3);
  }
  @media (max-width: 1250px) {
    .quarters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 820px) {
    .board {
      grid-template-columns: 1fr;
    }
    .palette {
      position: static;
      max-height: 50vh;
    }
  }
  .quarter {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    align-content: start;
    padding: var(--space-3);
    background: var(--c-bg-2);
    border-radius: var(--radius-lg);
    min-width: 0;
  }
  .quarter header {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-2);
    align-items: baseline;
    font-size: var(--text-xs);
  }
  .quarter h2 {
    margin: 0;
    font-size: var(--text-md);
  }
  .count {
    font-weight: 700;
    color: var(--c-muted);
  }
  .count.full {
    color: var(--c-ok);
  }
  .dates {
    flex-basis: 100%;
  }
  .slots {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    min-height: 56px;
    border-radius: var(--radius-sm);
  }
  .placed {
    cursor: default;
    touch-action: auto;
    padding: 0;
    gap: 0;
    min-width: 0;
  }
  .placed.plain {
    border-style: dashed;
    border-left-style: solid;
  }
  .placed.extra {
    background: var(--c-warn-soft);
  }
  .grab {
    display: grid;
    gap: 2px;
    padding: var(--space-2) var(--space-2) var(--space-1) var(--space-3);
    cursor: grab;
    touch-action: none;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-2);
    font-size: var(--text-xs);
    color: var(--c-muted);
  }
  .meta b {
    color: var(--c-dark);
  }
  .done {
    color: var(--c-ok);
    font-weight: 700;
  }
  .tools {
    display: flex;
    gap: 0;
    align-items: center;
    padding: 0 2px var(--space-1) var(--space-2);
    min-width: 0;
  }
  .tools select {
    flex: 1;
    min-width: 0;
    height: 26px;
    border: 1px solid var(--c-line);
    border-radius: var(--radius-sm);
    background: var(--c-surface-2);
    color: var(--c-text);
    font: inherit;
    font-size: var(--text-xs);
  }
  .icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 26px;
    height: 28px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--c-muted);
    cursor: pointer;
  }
  .icon:hover:not(:disabled) {
    background: var(--c-surface-2);
    border-color: var(--c-line);
    color: var(--c-dark);
  }
  .icon:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .free {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 40px;
    padding: 0 var(--space-3);
    border: 1px dashed var(--c-line-strong);
    border-radius: var(--radius-sm);
    color: var(--c-muted);
    font-size: var(--text-xs);
  }
  /* Where the tile under the pointer would land. */
  :global([data-slot].hot) {
    outline: 2px solid var(--c-accent);
    outline-offset: 1px;
  }
  .topic {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-1);
  }
  .topic input {
    font-size: var(--text-sm);
  }
</style>
