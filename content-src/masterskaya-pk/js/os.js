// Экран монитора: проверка при включении, BIOS, установка системы с флешки и рабочий стол.
import { report, itemById } from './catalog.js';
import { sfx } from './audio.js';

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createOS({ root, screen, draw, onMistake, removeFlash, speed = 1 }) {
  let run = 0, keyHandler = null;
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000 / speed));
  const show = (html, cls) => { screen.className = `screen ${cls}`; screen.innerHTML = html; screen.scrollTop = 0; };
  const q = (s) => screen.querySelector(s);
  // Ждёт нажатия на элемент с data-act (или клавиши) и возвращает его значение.
  const act = (keys = {}) => new Promise((res) => {
    const done = (v) => { screen.onclick = null; keyHandler = null; sfx.key(); res(v); };
    screen.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) done(b.dataset.act); };
    keyHandler = (e) => { if (keys[e.key]) { e.preventDefault(); done(keys[e.key]); } };
    q('[data-focus]')?.focus({ preventScroll: true });
  });
  document.addEventListener('keydown', (e) => { if (!root.hidden) keyHandler?.(e); });

  async function start(cart, { exam }) {
    const my = ++run, alive = () => my === run, info = report(cart), os = itemById[cart.os], ssd = itemById[cart.ssd];
    const theme = os.theme, dead = new Promise(() => {});
    const step = async (p) => { const v = await p; return alive() ? v : dead; };
    root.hidden = false;
    let order = ['ssd', 'usb'], first = true;

    const post = async () => {
      show(`<pre class="post"><b>САМОПРОВЕРКА ПРИ ВКЛЮЧЕНИИ</b>\n\n</pre><p class="hint"><button type="button" data-act="bios">Войти в BIOS (Del)</button></p>`, 'bios-text');
      draw('post', info);
      sfx.beep();
      const pressed = act({ Delete: 'bios', F2: 'bios', Backspace: 'bios' });
      let hit = false; pressed.then(() => { hit = true; });
      const pre = q('.post');
      for (const [k, v] of info.lines) {
        await step(wait(0.32)); if (hit) return 'bios';
        pre.append(`${k.padEnd(13, ' ')}${v}\n`);
      }
      await step(wait(0.4)); if (hit) return 'bios';
      pre.append(`\nТемпература процессора ${info.idle} °C\nКлавиатура, мышь: подключены\n`);
      await step(Promise.race([pressed, wait(first ? 6 : 2.2)]));
      return hit ? 'bios' : 'boot';
    };

    const bios = async () => {
      draw('bios', info);
      const NAMES = { ssd: ssd.name, usb: `USB: ${os.name}, установщик` };
      for (;;) {
        show(`<header><b>BIOS</b><span>${esc(itemById[cart.mobo].name)}</span></header>
          <div class="cols"><section><h3>Система</h3><dl>${info.lines.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}
            <div><dt>Температура</dt><dd>${info.idle} °C</dd></div></dl></section>
          <section><h3>Порядок загрузки</h3><ol class="boot">${order.map((id, i) => `<li><i>${i + 1}</i><span>${esc(NAMES[id])}</span>
            ${i ? `<button type="button" data-act="up" ${i === 1 && order[0] === 'ssd' ? 'data-focus' : ''}>Выше</button>` : ''}</li>`).join('')}</ol>
            <p>${exam ? 'Компьютер загружается с первого устройства в списке.' : 'SSD ещё пустой. Поднимите флешку на первое место, чтобы загрузиться с установщика.'}</p></section></div>
          <footer><button type="button" class="main" data-act="save" ${order[0] === 'usb' ? 'data-focus' : ''}>Сохранить и выйти (F10)</button></footer>`, 'bios');
        const a = await step(act({ F10: 'save' }));
        if (a === 'up') order = [...order].reverse();
        else return;
      }
    };

    // --- загрузка с флешки ---
    for (;;) {
      const r = await post();
      if (r === 'bios') await bios();
      if (order[0] === 'usb') break;
      if (r === 'bios') onMistake('SSD пустой — загружаться с него нечему.');
      draw('error', info); sfx.error();
      show(`<div class="center"><h3>Операционная система не найдена</h3><p>На первом устройстве загрузки нет системы. Войдите в BIOS и поставьте флешку первой.</p>
        <button type="button" class="main" data-act="retry" data-focus>Перезагрузить</button></div>`, 'bios-text');
      await step(act()); first = false;
    }

    // --- установщик ---
    draw('install', info, theme);
    const frame = (n, body, foot) => show(`<aside><b>${esc(os.name)}</b><ol>${['Начало', 'Диск', 'Копирование', 'Перезагрузка'].map((t, i) => `<li class="${i < n ? 'done' : i === n ? 'now' : ''}">${t}</li>`).join('')}</ol></aside><main>${body}<div class="foot">${foot}</div></main>`, `setup ${theme}`);
    show('<div class="center"><div class="spin"></div><p>Загрузка установщика с флешки</p></div>', `setup-load ${theme}`);
    await step(wait(1.8));
    frame(0, `<h3>Установка системы</h3><p>Программа скопирует ${esc(os.name)} на накопитель компьютера. Это займёт несколько секунд.</p>`, '<button type="button" class="main" data-act="go" data-focus>Начать установку</button>');
    await step(act());
    for (;;) {
      frame(1, `<h3>Куда установить систему?</h3><p>Выберите накопитель. Он будет отформатирован.</p><div class="disks">
        <button type="button" data-act="usb"><b>Диск 0: съёмный</b><small>Флешка с установщиком · 16 ГБ</small></button>
        <button type="button" data-act="ssd"><b>Диск 1: ${esc(ssd.name)}</b><small>Незанятое пространство · ${ssd.look.label}</small></button></div>`, '');
      if (await step(act()) === 'ssd') break;
      onMistake('Это флешка, с которой идёт установка. Систему ставят на SSD.');
    }
    frame(2, `<h3>Копирование файлов</h3><p id="os-file">Форматирование накопителя</p><div class="bar2"><i id="os-bar"></i></div><p><span id="os-pct">0</span> %</p>`, '');
    const FILES = ['Разметка диска', 'Копирование ядра системы', 'Распаковка файлов', 'Установка драйверов видео', 'Установка драйверов сети', 'Настройка загрузчика'];
    for (let p = 0; p <= 100; p += 2) {
      q('#os-bar').style.width = `${p}%`; q('#os-pct').textContent = p; q('#os-file').textContent = FILES[Math.min(5, Math.floor(p / 17))];
      if (p % 10 === 0) draw('install', info, theme, p / 100);
      await step(wait(0.1));
    }
    sfx.usb();
    frame(3, '<h3>Файлы скопированы</h3><p>Извлеките флешку, иначе после перезагрузки снова запустится установщик.</p>', '<button type="button" class="main" data-act="go" data-focus>Извлечь флешку</button>');
    await step(act());
    root.hidden = true;
    await step(removeFlash());
    root.hidden = false;

    // --- первый запуск ---
    draw('logo', info, theme);
    show(`<div class="center"><h3>${esc(os.name)}</h3><div class="spin"></div></div>`, `setup-load ${theme}`);
    await step(wait(2.2));
    let pc = 'Мой компьютер';
    show(`<form class="center" id="os-form"><h3>Как назвать компьютер?</h3><p>Имя будет видно в локальной сети.</p>
      <input id="os-name" maxlength="24" autocomplete="off" value="${pc}" aria-label="Имя компьютера"><button class="main" type="submit">Продолжить</button></form>`, `setup-load ${theme}`);
    await step(new Promise((res) => q('#os-form').addEventListener('submit', (e) => { e.preventDefault(); pc = q('#os-name').value.trim() || pc; sfx.key(); res(); })));
    draw('desktop', info, theme);
    sfx.win();
    show(`<div class="desk"><div class="icons"><span class="i1">Компьютер</span><span class="i2">Документы</span><span class="i3">Корзина</span></div>
      <section class="win"><header>О компьютере</header><div><h3>${esc(pc)}</h3><dl><div><dt>Система</dt><dd>${esc(os.name)}</dd></div>
      ${info.lines.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}<div><dt>Под нагрузкой</dt><dd>${info.load} °C</dd></div></dl>
      <button type="button" class="main" data-act="done" data-focus>Сдать заказ</button></div></section>
      <div class="task"><i></i><i></i><i></i><time>${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</time></div></div>`, `desktop ${theme}`);
    await step(act());
    root.hidden = true;
  }

  return { start, stop() { run++; root.hidden = true; screen.onclick = null; keyHandler = null; } };
}
