// Магазин: выбор комплектующих под заказ, проверка совместимости и бюджета.
import { CATEGORIES, ITEMS, ORDERS, itemById, money, total, conflicts, requirements, complete, valid, suggest, powerNeed } from './catalog.js';
import { renderThumbs, thumb } from './thumbs.js';
import { ICONS } from './icons.js';
import { sfx } from './audio.js';

const $ = (s) => document.querySelector(s);
const icon = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg>`;

export function createShop({ onBuild, onMistake }) {
  let order, mode, cart = {}, cat = 'case', checked = false;
  const el = { nav: $('#shop-nav'), grid: $('#shop-grid'), about: $('#shop-about'), title: $('#shop-title'), order: $('#shop-order'), req: $('#shop-req'), sum: $('#shop-sum'), issues: $('#shop-issues'), go: $('#shop-go'), auto: $('#shop-auto') };
  const learn = () => mode === 'learn';

  function renderNav() {
    const bad = new Set(learn() || checked ? conflicts(cart).flatMap((c) => c.cats) : []);
    el.nav.innerHTML = CATEGORIES.map((c) => {
      const i = itemById[cart[c.id]];
      return `<button type="button" data-cat="${c.id}" class="cat${c.id === cat ? ' on' : ''}${i ? ' has' : ''}${bad.has(c.id) ? ' bad' : ''}" aria-pressed="${c.id === cat}">
        ${icon(c.icon)}<span><b>${c.name}</b><small>${i ? i.name : 'не выбрано'}</small></span></button>`;
    }).join('');
  }

  function renderGrid() {
    const c = CATEGORIES.find((x) => x.id === cat), left = order.budget ? order.budget - total({ ...cart, [cat]: undefined }) : Infinity;
    el.title.textContent = c.name;
    el.about.textContent = c.about;
    el.grid.innerHTML = ITEMS.filter((i) => i.cat === cat).map((i) => {
      const on = cart[cat] === i.id;
      const clash = learn() ? conflicts({ ...cart, [cat]: i.id }).find((x) => x.cats.includes(cat)) : null;
      const note = clash?.text ?? (learn() && i.price > left ? 'Не помещается в бюджет.' : '');
      const pic = i.none ? `<div class="pic none">${icon('gpu')}</div>` : `<div class="pic"${thumb(i.id) ? ` style="background-image:url(${thumb(i.id)})"` : ''}></div>`;
      return `<button type="button" class="item${on ? ' on' : ''}${note ? ' warn' : ''}" data-item="${i.id}" aria-pressed="${on}">
        ${pic}<b>${i.name}</b><ul>${i.specs.map((s) => `<li>${s}</li>`).join('')}</ul>
        ${note ? `<em>${note}</em>` : ''}<span class="buy"><strong>${i.price ? money(i.price) : 'Бесплатно'}</strong><i>${on ? 'В сборке' : 'Выбрать'}</i></span></button>`;
    }).join('');
  }

  function renderOrder() {
    el.order.innerHTML = `<h2>${order.name}</h2><p>${order.text}</p>`;
    const list = requirements(order, cart);
    el.req.innerHTML = list.map((r) => {
      const known = learn() || checked ? r.ok : null;
      return `<li class="${known === true ? 'ok' : known === false ? 'no' : ''}">${r.text}</li>`;
    }).join('');
    const sum = total(cart), n = CATEGORIES.filter((c) => cart[c.id]).length;
    el.sum.innerHTML = `<strong class="${order.budget && sum > order.budget ? 'over' : ''}">${money(sum)}</strong><small>${order.budget ? `из ${money(order.budget)}` : 'без ограничений'} · выбрано ${n} из ${CATEGORIES.length}</small>`;
    const show = learn() || checked, issues = show ? conflicts(cart).map((c) => c.text) : [];
    if (checked) requirements(order, cart).filter((r) => r.ok === false).forEach((r) => issues.push(`Не выполнено условие заказа: ${r.text}.`));
    el.issues.innerHTML = issues.length ? issues.map((t) => `<li>${t}</li>`).join('') : '';
    if (!issues.length && show && complete(cart)) el.issues.innerHTML = `<li class="fine">Всё совместимо. Блока питания хватает: нужно от ${powerNeed(cart)} Вт.</li>`;
    el.go.textContent = complete(cart) ? 'Купить и собрать' : `Осталось выбрать: ${CATEGORIES.length - n}`;
    el.go.disabled = !complete(cart);
    el.auto.hidden = !learn();
  }
  const render = () => { renderNav(); renderGrid(); renderOrder(); };

  function open(m, orderId, saved) {
    mode = m; order = ORDERS.find((o) => o.id === orderId) ?? ORDERS[0];
    cart = { ...(saved ?? {}) }; cat = 'case'; checked = false;
    render();
    const pics = ITEMS.slice().sort((a, b) => (b.cat === cat) - (a.cat === cat));
    renderThumbs(pics, (i) => {
      const p = el.grid.querySelector(`[data-item="${i.id}"] .pic`);
      if (p) p.style.backgroundImage = `url(${thumb(i.id)})`;
    });
  }

  el.nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    cat = b.dataset.cat; sfx.key(); renderNav(); renderGrid(); el.grid.scrollTop = 0;
    el.nav.querySelector('.on')?.focus({ preventScroll: true });
    el.nav.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  });
  el.grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-item]'); if (!b) return;
    const id = b.dataset.item, first = !cart[cat];
    cart[cat] = id; checked = false; sfx.cash();
    // после первого выбора в разделе переходим к следующему пустому
    const next = first && CATEGORIES.find((c) => !cart[c.id]);
    render();
    if (next) setTimeout(() => { if (cart[cat] === id) { cat = next.id; render(); el.grid.scrollTop = 0; el.nav.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); } }, 420);
    else el.grid.querySelector(`[data-item="${id}"]`)?.focus({ preventScroll: true });
  });
  el.auto.addEventListener('click', () => { cart = suggest(order); sfx.cash(); render(); });
  el.go.addEventListener('click', () => {
    if (valid(order, cart)) { sfx.cash(); onBuild({ ...cart }); return; }
    checked = true; sfx.error(); render();
    if (!learn()) onMistake(conflicts(cart).length + requirements(order, cart).filter((r) => r.ok === false).length);
    el.issues.scrollIntoView({ block: 'nearest' });
  });

  return { open, get cart() { return { ...cart }; } };
}
