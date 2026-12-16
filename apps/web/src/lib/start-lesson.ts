import { api, ApiError } from './api.js';
import { t } from './i18n/index.svelte.js';
import { licenseError } from './license.js';
import { router } from './router.svelte.js';
import { dialogs } from './ui/dialogs.svelte.js';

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
