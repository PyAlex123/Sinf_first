import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  JoinResponseSchema,
  SessionResponseSchema,
  StudentFilesResponseSchema,
  type StudentFile,
} from '@sinf/shared';
import { REPO_ROOT } from '../src/config.js';
import { schema } from '../src/db/index.js';
import { loginTeacher, testApp, type TestApp } from './helpers.js';

/** Stage 13, L5: the files of the author's lessons — into the child's folder, or only saved. */

let t: TestApp;
let cookie: string;

beforeEach(async () => {
  t = await testApp({ CLASSROOM_MODE: '1' });
  cookie = await loginTeacher(t.app);
});

afterEach(async () => {
  for (const id of t.app.sessions.liveSessionIds()) t.app.sessions.end(id);
  await t.close();
});

async function start(lessonId: string): Promise<string> {
  const created = await t.app.inject({
    method: 'POST',
    url: '/api/sessions',
    headers: { cookie },
    payload: { classId: 'class-1a', lessonId },
  });
  return SessionResponseSchema.parse(created.json()).session.id;
}

async function enter(sessionId: string): Promise<Record<string, string>> {
  const student = t.database.db.select().from(schema.students).all()[0];
  if (!student) throw new Error('no student');
  const joined = await t.app.inject({
    method: 'POST',
    url: '/api/join',
    payload: { sessionId, studentId: student.id, code: student.codePublic.split('+') },
  });
  const { token } = JoinResponseSchema.parse(joined.json());
  return { 'x-session-id': sessionId, 'x-participant-token': token };
}

const folder = async (headers: Record<string, string>): Promise<StudentFile[]> =>
  StudentFilesResponseSchema.parse(
    (await t.app.inject({ method: 'GET', url: '/api/my/files', headers })).json(),
  ).files;

describe('the files of a lesson', () => {
  it('are in the child’s folder after login, and the child’s own version stays', async () => {
    const session = await start('5-g8');
    const child = await enter(session);
    const first = await folder(child);
    expect(first.map((f) => [f.name, f.origin]).sort()).toEqual([
      ['Bees.docx', 'задание'],
      ['Proofread_Me.docx', 'задание'],
    ]);

    const bees = first.find((f) => f.name === 'Bees.docx');
    const work = readFileSync(
      join(REPO_ROOT, 'content/5-klass-1-chetvert/files/Proofread_Me.docx'),
    );
    const saved = await t.app.inject({
      method: 'PUT',
      url: `/api/my/files?${new URLSearchParams({ name: 'Bees.docx', base: bees?.sha256 ?? '' }).toString()}`,
      headers: { ...child, 'content-type': 'application/octet-stream' },
      payload: work,
    });
    expect(saved.statusCode).toBe(200);
    const again = await folder(await enter(session));
    expect(again).toHaveLength(2);
    expect(again.find((f) => f.name === 'Bees.docx')?.size).toBe(work.length);
  });

  it('leave out the teacher’s, archives and pages', async () => {
    expect((await folder(await enter(await start('8-g5')))).map((f) => f.name)).toEqual([
      '5_Dino.sb3',
    ]);
    for (const id of t.app.sessions.liveSessionIds()) t.app.sessions.end(id);
    const names = (await folder(await enter(await start('9-g33')))).map((f) => f.name);
    expect(names).toContain('33_Priyut.xlsx');
    expect(names).not.toContain('33_Besporyadok.zip');
  });

  it('do not keep a child out of the lesson when one cannot be read', async () => {
    vi.spyOn(t.app.ctx.content, 'childFiles').mockReturnValue([
      { name: 'Bee.png', path: join(REPO_ROOT, 'content/no-such-file.png') },
    ]);
    expect(await folder(await enter(await start('5-g13')))).toEqual([]);
  });
});

describe('/content', () => {
  const get = (url: string) => t.app.inject({ method: 'GET', url });

  it('gives files only to be saved, also the teacher’s and with a name in Russian', async () => {
    for (const url of [
      '/content/5-klass-1-chetvert/files/Bees.docx',
      '/content/6-klass-1-chetvert/files/%D0%9E%D0%B2%D0%BE%D1%89%D0%B8.jpg',
      '/content/8-klass-2-chetvert/files/Bees_Homepage.html',
    ]) {
      const res = await get(url);
      expect(res.statusCode, url).toBe(200);
      expect(res.headers['content-disposition'], url).toBe('attachment');
      expect(res.headers['x-content-type-options'], url).toBe('nosniff');
    }
  });

  it('keeps scenarios and finished works for a signed-in teacher, however the address is spelled', async () => {
    const mine = [
      '/content/7-klass-1-chetvert/files/teacher/08_Primer_bukleta.docx',
      '/content/7-klass-1-chetvert/scenarios/7-g1.json',
      '/content/1-klass-2-chetvert/scenarios/g10.json',
    ];
    for (const url of mine) {
      expect((await get(url)).statusCode, url).toBe(404);
      expect(
        (await t.app.inject({ method: 'GET', url, headers: { cookie } })).statusCode,
        url,
      ).toBe(200);
    }
    for (const url of [
      '/content/7-klass-1-chetvert/FILES/Teacher/08_Primer_bukleta.docx',
      '/content/7-klass-1-chetvert/files/%74eacher/08_Primer_bukleta.docx',
      '/content/7-klass-1-chetvert/files%2Fteacher%2F08_Primer_bukleta.docx',
      '/content/7-klass-1-chetvert/files%5Cteacher%5C08_Primer_bukleta.docx',
      '/content/7-klass-1-chetvert/files//teacher/08_Primer_bukleta.docx',
      '/content/7-klass-1-chetvert/files/./teacher/08_Primer_bukleta.docx',
      '/content/7-klass-1-chetvert/media/../files/teacher/08_Primer_bukleta.docx',
    ]) {
      expect((await get(url)).statusCode, url).not.toBe(200);
    }
  });

  it('shuts the author’s pages in a sandbox, wherever they are opened', async () => {
    const frame = await get('/content/1-klass-1-chetvert/frames/lessons.html');
    expect(frame.statusCode).toBe(200);
    expect(frame.headers['content-security-policy']).toMatch(
      /default-src 'none'.*form-action 'none'.*sandbox allow-scripts allow-downloads$/,
    );
    const site = await get('/content/6-klass-4-chetvert/pages/uchebnyy-internet/index.html');
    expect(site.statusCode).toBe(200);
    const policy = String(site.headers['content-security-policy']);
    expect(policy).toMatch(
      /default-src 'none'.*sandbox allow-scripts allow-forms allow-downloads$/,
    );
    expect(policy).not.toContain('allow-same-origin');
    expect((await get('/content/1-klass-2-chetvert/course.json')).headers).not.toHaveProperty(
      'content-security-policy',
    );
  });
});
