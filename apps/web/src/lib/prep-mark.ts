import { PREP_STEPS, type PrepListResponse } from '@sinf/shared';
import { t } from './i18n/index.svelte.js';

/** "подготовка просмотрена / 2 из 5 / не просмотрена" for a lesson in a list (stage 9, L2). */
export function prepMark(
  states: PrepListResponse['lessons'] | null,
  lessonId: string,
): { text: string; done: boolean } | null {
  // Not loaded (or the request failed): no mark is better than a wrong one.
  if (!states) return null;
  const state = states.find((s) => s.lessonId === lessonId);
  if (state?.done) return { text: t('prep.mark.done'), done: true };
  return {
    text:
      state && state.opened > 0
        ? t('prep.mark.some', { n: state.opened, total: PREP_STEPS.length })
        : t('prep.mark.none'),
    done: false,
  };
}
