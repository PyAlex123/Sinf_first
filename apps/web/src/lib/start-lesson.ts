import { PREP_STEPS } from '@sinf/shared';
import { api, ApiError } from './api.js';
import { t } from './i18n/index.svelte.js';
import { licenseError } from './license.js';
import { router } from './router.svelte.js';
import { dialogs } from './ui/dialogs.svelte.js';

/**
 * "Начать урок", from wherever it is pressed (stage 9, L2). Before a teacher's first lesson with
 * this material the page asks whether they have read its preparation: "Подготовиться" opens it,
 * "Всё равно начать" starts. A lesson held before, or prepared, starts at once.
 *
 * @returns true when the lesson started and its panel is opening; false when the teacher chose to
 * prepare or closed the question. Errors of starting are the caller's to show.
 */
export async function startLesson(
  classId: string,
  lessonId: string,
  options: { from?: 'prep' } = {},
): Promise<boolean> {
  // The question is a courtesy: when the state cannot be read, the lesson simply starts.
  const state = await api.prepState(lessonId).catch(() => null);
  if (state && !state.done && !state.ranBefore) {
    const way = await dialogs.choose({
      title: t('prep.ask.title'),
      text:
        state.steps.length === 0
          ? t('prep.ask.none')
          : t('prep.ask.some', { n: state.steps.length, total: PREP_STEPS.length }),
      options: [
        { id: 'start', label: t('prep.ask.start') },
        {
          id: 'prep',
          label: options.from === 'prep' ? t('prep.ask.stay') : t('prep.ask.prepare'),
          variant: 'primary',
        },
      ],
    });
    if (way === 'prep' && options.from !== 'prep') {
      router.navigate(
        `/teacher/lesson/${encodeURIComponent(lessonId)}/prep?class=${encodeURIComponent(classId)}`,
      );
    }
    if (way !== 'start') return false;
  }
  // The lesson opens in its waiting room (L7): the children come in, the teacher starts it.
  const { session } = await api.createSession({ classId, lessonId, lobby: true });
  router.navigate(`/teacher/session/${session.id}`);
  return true;
}

/** Why a postponed lesson cannot go on, in the teacher's words (stage 9, L1). */
export function resumeError(e: unknown): string {
  if (e instanceof ApiError && e.code === 'conflict') return t('session.resume.busy');
  return licenseError(e) ?? (e instanceof Error ? e.message : t('common.error'));
}

/** "Продолжить" of a postponed lesson: back to its panel, on the screen it stopped at (L1). */
export async function resumeLesson(sessionId: string): Promise<void> {
  try {
    await api.resumeSession(sessionId);
    router.navigate(`/teacher/session/${sessionId}`);
  } catch (e) {
    dialogs.toast(resumeError(e), 'error');
  }
}

/**
 * "Завершить" of a postponed lesson, from a list: it will not go on, the journal gets what there
 * is. True when it was ended.
 */
export async function endPostponed(sessionId: string): Promise<boolean> {
  const sure = await dialogs.confirm({
    title: t('dash.postponed.endTitle'),
    text: t('dash.postponed.endText'),
    confirm: t('teacher.session.end'),
    danger: true,
  });
  if (!sure) return false;
  try {
    await api.endSession(sessionId);
    return true;
  } catch (e) {
    dialogs.toast(e instanceof Error ? e.message : t('common.error'), 'error');
    return false;
  }
}
