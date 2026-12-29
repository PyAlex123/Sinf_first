import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lessonsOf, readLessonFiles } from '../../src/import/lesson-files.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sinf-files-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function put(path: string, text = path): Promise<void> {
  const file = join(dir, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
}
const F = 'fayly_dlya_urokov';

describe('lessonsOf', () => {
  it('knows the lesson from the number in the name, or from the table', () => {
    expect(lessonsOf('05_My_Flowers.docx')).toEqual(['g5']);
    expect(lessonsOf('48_50_Diagrammy.xlsx')).toEqual(['g48', 'g49', 'g50']);
    expect(lessonsOf('25_1_Dino.sb3')).toEqual(['g25']);
    expect(lessonsOf('Bee.png', { 'Bee.png': [13, 'k14'] })).toEqual(['g13', 'k14']);
    expect(() => lessonsOf('Bee.png')).toThrow(/no lesson is known/);
  });
});

describe('readLessonFiles', () => {
  it('gives files to lessons, finished works to the teacher only, and skips the notes', async () => {
    await put(`${F}/CHITAT_SNACHALA.txt`);
    await put(`${F}/5_Dino.sb3`);
    await put(`${F}/34_Szhatie/Foto.jpg`, 'small');
    await put('gotovye_proekty_uchitelyu/5_Dino_gotov.sb3');
    const { byLesson, files } = await readLessonFiles('8-klass-1-chetvert', dir);
    expect(byLesson.get('g5')).toEqual([
      {
        name: '5_Dino.sb3',
        url: '/content/8-klass-1-chetvert/files/5_Dino.sb3',
        size: `${F}/5_Dino.sb3`.length,
        for: 'all',
        kind: 'file',
      },
      expect.objectContaining({
        name: '5_Dino_gotov.sb3',
        url: '/content/8-klass-1-chetvert/files/teacher/5_Dino_gotov.sb3',
        for: 'teacher',
      }),
    ]);
    // A folder is taken apart: "Мои работы" has none.
    expect(byLesson.get('g34')?.map((f) => f.name)).toEqual(['Foto.jpg']);
    expect([...files.keys()].sort()).toEqual([
      'files/5_Dino.sb3',
      'files/Foto.jpg',
      'files/teacher/5_Dino_gotov.sb3',
    ]);
  });

  it('tells two different files of one name apart by the lesson', async () => {
    await put(`${F}/34_Szhatie/Foto.jpg`, 'heavy');
    await put(`${F}/51_Proekt/Foto.jpg`, 'light');
    await put(`${F}/52_Itog/Foto.jpg`, 'heavy');
    const { byLesson } = await readLessonFiles('9-klass-3-chetvert', dir);
    expect(byLesson.get('g34')?.[0]?.name).toBe('Foto.jpg');
    expect(byLesson.get('g51')?.[0]?.name).toBe('51_Foto.jpg');
    expect(byLesson.get('g52')?.[0]?.name).toBe('Foto.jpg');
  });

  it('packs a folder whose order matters, the same bytes every time', async () => {
    await put(`${F}/33_Besporyadok/a.txt`);
    await put(`${F}/33_Besporyadok/in/b.txt`);
    const first = (await readLessonFiles('9-klass-3-chetvert', dir)).files;
    const again = (await readLessonFiles('9-klass-3-chetvert', dir)).files;
    const zip = first.get('files/33_Besporyadok.zip');
    if (!zip) throw new Error('no archive');
    expect(Object.keys(unzipSync(new Uint8Array(zip))).sort()).toEqual([
      '33_Besporyadok/a.txt',
      '33_Besporyadok/in/b.txt',
    ]);
    expect(again.get('files/33_Besporyadok.zip')?.equals(zip)).toBe(true);
  });

  it('makes pages of the training sites, the mail opened at its lesson', async () => {
    await put(`${F}/Uchebnyy_internet/index.html`, '<p>');
    await put(`${F}/Uchebnyy_internet/kartinki/kit.png`, 'png');
    await put(`${F}/Uchebnaya_pochta.html`, '<p>');
    const { byLesson, files } = await readLessonFiles('6-klass-4-chetvert', dir);
    expect(byLesson.get('g31')?.map((f) => [f.kind, f.url])).toEqual([
      ['page', '/content/6-klass-4-chetvert/pages/uchebnaya-pochta.html#31'],
      ['page', '/content/6-klass-4-chetvert/pages/uchebnyy-internet/index.html'],
    ]);
    expect(files.has('pages/uchebnyy-internet/kartinki/kit.png')).toBe(true);
  });

  it('stops at a file that belongs to no lesson', async () => {
    await put(`${F}/Bez_nomera.docx`);
    await expect(readLessonFiles('5-klass-1-chetvert', dir)).rejects.toThrow(/Bez_nomera/);
  });
});
