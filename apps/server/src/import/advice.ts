/**
 * "Перед уроком" was written for lessons that are files on a disk: put the children's file on every
 * computer, open it at lesson 9, press F11. The platform does all that by itself, and a teacher who
 * reads it here would look for a file that is nowhere — such advice is left out (stage 13).
 */
const ABOUT_FILES = [
  /\d_klass_\d_chetvert\.html|urok_\d+_deti\.html|тот же (?:урок|файл)|клавиша F11|счёт стоит на нуле/i,
  /^Детский файл (?:в Chrome|откры(?:т|ть)(?: на уроке \d+| в браузере| в Chrome)?(?: на каждом ПК)?)[.,:]?(?: редактор внутри него)?(?:,? интернет не нужен)?\.?$/i,
];
/** "Детский файл открыт на уроке 9, лист учёта, Word": the rest of the line is still needed. */
const OPENED = /^Детский файл открыт на уроке \d+, /i;

/** One line of advice as the platform shows it: itself, a shorter one, or none. */
export function adviceForPlatform(html: string): string[] {
  const item = html.trim();
  if (ABOUT_FILES.some((about) => about.test(item))) return [];
  const rest = item.replace(OPENED, '');
  return [rest === item ? item : rest.charAt(0).toUpperCase() + rest.slice(1)];
}
