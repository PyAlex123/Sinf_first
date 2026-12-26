import { parse } from 'parse5';
import { describe, expect, it } from 'vitest';
import { parsePrep } from '../../src/import/prep.js';
import { sanitizeTree } from '../../src/import/sanitize.js';

/** A scenario in the author's shape (ADR-005), cut down to one of each part. */
const SCENARIO = `<!DOCTYPE html><html><body><main>
<h1>Урок 10. Предыдущий — последующий</h1>
<p class="lead">Тренажёр — <b>«По порядку»</b>.</p>
<div class="cards"><div class="card"><div class="k">Длительность</div><div class="v">45 минут</div></div><div class="card"><div class="k">За компьютером</div><div class="v">18 минут: 9 + 9</div></div></div>
<div class="two"><section class="box"><h3>Цель урока</h3><p>Ребёнок говорит «сначала…, потом…».</p><p class="words"><span>сначала</span><span>потом</span></p></section>
<section class="box"><h3>Перед уроком</h3><ul class="check"><li>Скопировать <b>тренажёр</b>.</li><li>Учебник, с. 26.</li></ul></section></div>
<h2>Сценарий занятия 10</h2>
<h3 class="stage " id="stage-1"><span class="st-n">1</span>Приветствие <span class="mins">2 мин · 0–2</span></h3>
<blockquote class="say"><span>Учитель:</span> <i>«Здравствуйте!»</i></blockquote>
<h3 class="stage pc" id="stage-2"><span class="st-n">2</span>Практическая часть <span class="mins">22 мин · 2–24</span></h3>
<div class="stepcard"><div class="sc-head"><span class="sc-n">1</span><h4>Открываем</h4><button class="btn small" data-open="10" onclick="go()">на экран</button></div></div>
<h2>Рекомендации по оцениванию</h2><p>Отметок нет.</p>
<h2>Типичные ошибки</h2><table class="tbl"><tbody><tr><td>Картинка возвращается</td><td>Держать кнопку.</td></tr></tbody></table>
<footer class="foot">Информатика · 1 класс</footer><script>alert(1)</script>
</main></body></html>`;

describe('parsePrep (STAGE7 R4)', () => {
  it('reads the overview, the stages with their lines, grading and mistakes', () => {
    const doc = parse(SCENARIO);
    sanitizeTree(doc);
    const prep = parsePrep(doc);
    expect(prep.lead).toBe('Тренажёр — <b>«По порядку»</b>.');
    expect(prep.facts).toEqual([
      { label: 'Длительность', value: '45 минут' },
      { label: 'За компьютером', value: '18 минут: 9 + 9' },
    ]);
    expect(prep.goal).toBe('<p>Ребёнок говорит «сначала…, потом…».</p>');
    expect(prep.words).toEqual(['сначала', 'потом']);
    expect(prep.before).toEqual(['Скопировать <b>тренажёр</b>.', 'Учебник, с. 26.']);
    expect(prep.stages.map((s) => [s.n, s.title, s.minutes, s.range, s.place])).toEqual([
      [1, 'Приветствие', 2, '0–2', null],
      [2, 'Практическая часть', 22, '2–24', 'computer'],
    ]);
    expect(prep.stages[0]?.html).toContain('«Здравствуйте!»');
    // A stage ends at the next stage; the last one at the next section.
    expect(prep.stages[0]?.html).not.toContain('Открываем');
    expect(prep.stages[1]?.html).toContain('data-open="10"');
    expect(prep.stages[1]?.html).not.toContain('Отметок нет');
    expect(prep.grading).toBe('<p>Отметок нет.</p>');
    expect(prep.mistakes).toContain('Держать кнопку.');
    // Sanitized like the scenario itself, and the footer is not a part of any section.
    const all = JSON.stringify(prep);
    expect(all).not.toContain('onclick');
    expect(all).not.toContain('<script');
    expect(all).not.toContain('Информатика · 1 класс');
  });

  it('leaves out what a scenario does not have, but not its stages', () => {
    const bare = parse(
      `<body><h3 class="stage"><span class="st-n">1</span>Приветствие <span class="mins">2 мин · 0–2</span></h3><p>Привет</p></body>`,
    );
    const prep = parsePrep(bare);
    expect(prep).toMatchObject({
      lead: '',
      facts: [],
      goal: '',
      words: [],
      before: [],
      grading: '',
    });
    expect(prep.stages).toHaveLength(1);
    expect(() => parsePrep(parse('<body><p>Нет этапов</p></body>'))).toThrow();
  });
});
