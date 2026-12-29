import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join, posix } from 'node:path';
import { zipSync } from 'fflate';
import { courseUrl, type LessonFile } from '@sinf/shared';

/**
 * Files that go with the lessons (stage 13, L5): blanks, pictures, tables, broken projects to mend.
 * The author keeps them in `fayly_dlya_urokov` beside the lessons and finished works for the teacher
 * in `gotovye_…`; most begin with the number of their lesson, and the rest are named in the notes
 * "CHITAT_SNACHALA" and in the scenarios — that is the table below. A file that is in neither stops
 * the import: nobody would find it on the platform.
 */
export interface CourseFiles {
  /** By the lesson's own part of its id: "g12", "k12", "g24a". */
  byLesson: ReadonlyMap<string, LessonFile[]>;
  /** Path inside the course folder → bytes. */
  files: ReadonlyMap<string, Buffer>;
}

/** Entry of the folder → lessons; a number is a lesson of the programme, "k12" of the club. */
const LESSONS: Readonly<Record<string, Readonly<Record<string, readonly (number | string)[]>>>> = {
  '2-klass-2-chetvert': { 'Картинки животных': ['k12', 'k15'] },
  '5-klass-1-chetvert': { 'Bees.docx': [8], 'Letter.docx': [6, 7], 'Proofread_Me.docx': [8] },
  '5-klass-2-chetvert': {
    'Bee.png': [13],
    'Face.png': [11],
    'House.png': [14],
    'Shapes.png': [11],
  },
  '5-klass-4-chetvert': { 'Zhivotnye.docx': [33] },
  '6-klass-1-chetvert': {
    'Holiday_Memories.docx': [1],
    'Info_about_vegetables.docx': [2],
    'Menu.docx': [2, 3],
    'Memo.docx': [2, 4],
    'Овощи.jpg': [3, 4, 5],
    'Healthy_Eating_Letter.docx': [4],
    'Healthy_Eating_Guide.docx': [4],
    'Фрукты.jpg': [5],
    'Bear.jpg': [6, 7],
    'Flower.png': [7],
    'Beachball.jpg': [8],
    'BeachUmbrella.jpg': [8],
    'Boat.jpg': [8],
  },
  '6-klass-2-chetvert': { '14_supergeroi.accdb': [14, 15], '14_supergeroi.xlsx': [14, 15] },
  '6-klass-4-chetvert': {
    Uchebnyy_internet: [27, 28, 31, 34],
    'Uchebnaya_pochta.html': [29, 30, 31],
    'My_Report.docx': [28],
    // Loose copy of an attachment of the training mail.
    'Tablica.txt': [30],
    'Poisk_faktov.docx': [31],
    'Storyboard_Template.docx': [32],
    'Adding_images.pptx': [32],
    'Adding_sound.pptx': [32],
    'Робин.jpg': [32],
    'Введение.mp3': [32],
    'Improve_me.pptx': [33],
    'Birds.pptx': [33],
    'Testing_Table.docx': [33, 34],
    'Bees.docx': [34],
    'All_About_Space.docx': [33],
    'Space_1.jpg': [33],
    'Space_2.jpg': [33],
    'Space_3.jpg': [33],
    'Space_4.jpg': [33],
    'Обратный отсчёт.mp3': [33],
  },
  '7-klass-1-chetvert': {
    '06_School_News_Article.docx': [6, 7],
    '08_Internet_Leaflet.docx': [8, 9],
    'Nartsiss.png': [2],
    'Tyulpan.png': [2],
    'Romashka.png': [2],
    // Named nowhere; the wall newspaper of lesson 1 is about a football tournament.
    'Sport.png': [1],
    'Internet1.png': [8],
    'Internet2.png': [9],
    'Internet3.png': [9],
  },
  '7-klass-2-chetvert': { '12_My_Favourite_Things_v2.pptx': [12, 13, 14] },
  '7-klass-3-chetvert': { '20_Modeli.xlsx': [20, 21] },
  '9-klass-3-chetvert': {
    '35_Foto_Barsik.jpg': [35, 36],
    '35_Lapka.png': [35, 36],
    '40_Zarplata.xlsx': [40, 41],
    '42_Firmennyi_stil.txt': [42, 51],
  },
  '8-klass-2-chetvert': { Bees: [11, 12, 13], Heroes: [14], 'Website_Image.jpg': [12] },
  '8-klass-3-chetvert': {
    'Fon_kosmos.png': ['g24a'],
    'Raketa.png': ['g24a'],
    gotovye_multfilmy_uchitelyu: ['g24a'],
  },
};

/** Keys and examples that lie among the children's files. */
const TEACHER_ONLY = new Set([
  '08_Primer_bukleta.docx',
  '09_Primer_rukovodstva.docx',
  '21_Anketa_primer.docx',
  '27_Plan_bazy_otvety.docx',
]);

/** Folders whose order inside is the point: they are given as one archive, the rest file by file. */
const AS_ARCHIVE = new Set(['33_Besporyadok', 'Heroes', '64_66_Sait']);

/** Sites the children work in: opened on the platform, not downloaded. */
const PAGES: Readonly<Record<string, { name: string; path: string; start: string }>> = {
  Uchebnyy_internet: { name: 'Учебный интернет', path: 'uchebnyy-internet', start: 'index.html' },
  // The author's mail opens the letters of the lesson named after "#".
  'Uchebnaya_pochta.html': { name: 'Учебная почта', path: 'uchebnaya-pochta', start: '#' },
};

const NOTES = /^(CHITAT_SNACHALA\.txt|desktop\.ini|thumbs\.db)$/i;
/** Every archive is written with one date, or the same files would make a new archive each time. */
const ARCHIVE_DATE = new Date(2026, 0, 1);

/** `dir` — the quarter's folder with the lessons. */
export async function readLessonFiles(courseId: string, dir: string): Promise<CourseFiles> {
  const table = LESSONS[courseId] ?? {};
  const byLesson = new Map<string, LessonFile[]>();
  const files = new Map<string, Buffer>();

  const add = (lessons: readonly string[], own: string, bytes: Buffer, teacher: boolean): void => {
    const place = teacher ? 'files/teacher/' : 'files/';
    const same = (name: string): boolean => files.get(place + name)?.equals(bytes) ?? true;
    // "Foto_enot.jpg" of lesson 34 and of lesson 51 differ, and a child has one folder for both.
    const name = same(own) ? own : `${lessons[0]?.slice(1) ?? ''}_${own}`;
    if (!same(name)) throw new Error(`Two different files are named "${name}"`);
    const path = place + name;
    files.set(path, bytes);
    for (const lesson of lessons) {
      push(byLesson, lesson, {
        name,
        url: courseUrl(courseId, path),
        size: bytes.length,
        for: teacher ? 'teacher' : 'all',
        kind: 'file',
      });
    }
  };

  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const folder = join(dir, entry.name);
    const teacher = entry.name.startsWith('gotovye_');
    const whole = table[entry.name];
    if (whole) {
      // A folder that belongs to its lessons as it is: pictures of the club, finished cartoons.
      const inside = await readTree(folder);
      if (teacher) add(whole.map(lessonKey), `${entry.name}.zip`, archive(inside), true);
      else
        for (const [path, bytes] of inside) add(whole.map(lessonKey), basename(path), bytes, false);
    } else if (teacher || entry.name === 'fayly_dlya_urokov') {
      for (const item of await readdir(folder, { withFileTypes: true })) {
        if (NOTES.test(item.name)) continue;
        const path = join(folder, item.name);
        const inside = item.isDirectory()
          ? await readTree(path)
          : new Map([[item.name, await readFile(path)]]);
        const page = PAGES[item.name];
        if (page) {
          for (const lesson of lessonsOf(item.name, table)) {
            push(byLesson, lesson, {
              name: page.name,
              url:
                page.start === '#'
                  ? `${courseUrl(courseId, `pages/${page.path}.html`)}#${lesson.slice(1)}`
                  : courseUrl(courseId, `pages/${page.path}/${page.start}`),
              size: [...inside.values()].reduce((sum, bytes) => sum + bytes.length, 0),
              for: 'all',
              kind: 'page',
            });
          }
          for (const [name, bytes] of inside) {
            files.set(
              page.start === '#' ? `pages/${page.path}.html` : `pages/${page.path}/${name}`,
              bytes,
            );
          }
        } else if (item.isDirectory() && (teacher || AS_ARCHIVE.has(item.name))) {
          add(lessonsOf(item.name, table), `${item.name}.zip`, archive(inside, item.name), teacher);
        } else {
          for (const [name, bytes] of inside) {
            const own = basename(name);
            // Pictures of a folder may be of different lessons ("kartinki"); else the folder says.
            const lessons = lessonsOf(own in table || !item.isDirectory() ? own : item.name, table);
            add(lessons, own, bytes, teacher || TEACHER_ONLY.has(own));
          }
        }
      }
    }
  }
  for (const list of byLesson.values()) {
    list.sort(
      (a, b) =>
        Number(a.for === 'teacher') - Number(b.for === 'teacher') ||
        Number(b.kind === 'page') - Number(a.kind === 'page') ||
        a.name.localeCompare(b.name, 'ru', { numeric: true }),
    );
  }
  return { byLesson, files };
}

const lessonKey = (lesson: number | string): string =>
  typeof lesson === 'number' ? `g${lesson}` : lesson;

/** "05_My_Flowers.docx" → lesson 5; "48_50_Diagrammy.xlsx" → 48–50; "25_1_Dino.sb3" → 25. */
export function lessonsOf(
  name: string,
  table: Readonly<Record<string, readonly (number | string)[]>> = {},
): string[] {
  const listed = table[name];
  if (listed) return listed.map(lessonKey);
  const match = /^(\d{1,2})_(?:(\d{1,2})_)?/.exec(name);
  if (!match?.[1]) throw new Error(`"${name}": no lesson is known for this file`);
  const first = Number(match[1]);
  const last = Math.max(first, Number(match[2] ?? first));
  return Array.from({ length: last - first + 1 }, (_, i) => `g${first + i}`);
}

function push(map: Map<string, LessonFile[]>, key: string, file: LessonFile): void {
  const list = map.get(key);
  if (list) list.push(file);
  else map.set(key, [file]);
}

/** Every file under a folder by its path there, with forward slashes. */
async function readTree(folder: string): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  const visit = async (dir: string, prefix: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const path = prefix ? posix.join(prefix, entry.name) : entry.name;
      if (entry.isDirectory()) await visit(join(dir, entry.name), path);
      else if (!NOTES.test(entry.name)) result.set(path, await readFile(join(dir, entry.name)));
    }
  };
  await visit(folder, '');
  return result;
}

/** Things already compressed are only stored. */
const PACKED = new Set([
  '.jpg',
  '.png',
  '.gif',
  '.docx',
  '.xlsx',
  '.pptx',
  '.sb3',
  '.zip',
  '.pclx',
]);

function archive(files: ReadonlyMap<string, Buffer>, folder = ''): Buffer {
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        [...files].map(([path, bytes]) => [
          folder ? `${folder}/${path}` : path,
          [
            new Uint8Array(bytes),
            { level: PACKED.has(extname(path).toLowerCase()) ? 0 : 9, mtime: ARCHIVE_DATE },
          ],
        ]),
      ),
    ),
  );
}
