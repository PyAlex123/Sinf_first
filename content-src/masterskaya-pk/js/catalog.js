// Магазин: товары, заказы и правила совместимости. Чистые данные и функции без 3D —
// цены, названия и условия заказов меняются здесь.

export const CURRENCY = '$';
export const money = (n) => `${CURRENCY}${n.toLocaleString('ru-RU')}`;

export const CATEGORIES = [
  { id: 'case', name: 'Корпус', icon: 'case', about: 'В корпус должны поместиться видеокарта (по длине), кулер (по высоте) и плата нужного формата.' },
  { id: 'mobo', name: 'Материнская плата', icon: 'mobo', about: 'Сокет платы должен совпадать с сокетом процессора, а тип памяти — с планками.' },
  { id: 'cpu', name: 'Процессор', icon: 'cpu', about: 'Смотрите на сокет, число ядер и тепловыделение: от него зависит выбор кулера.' },
  { id: 'cooler', name: 'Кулер', icon: 'fan', about: 'Кулер должен отводить не меньше тепла, чем выделяет процессор.' },
  { id: 'paste', name: 'Термопаста', icon: 'paste', about: 'Заполняет микрозазоры между процессором и кулером. Без неё процессор перегреется.' },
  { id: 'ram', name: 'Память', icon: 'ram', about: 'DDR4 и DDR5 физически разные: планка встанет только в свой слот.' },
  { id: 'ssd', name: 'SSD', icon: 'ssd', about: 'На накопителе хранятся система, программы и файлы.' },
  { id: 'gpu', name: 'Видеокарта', icon: 'gpu', about: 'Можно обойтись без неё, если в процессоре есть встроенная графика.' },
  { id: 'psu', name: 'Блок питания', icon: 'psu', about: 'Мощность берут с запасом около 30 % от потребления компьютера.' },
  { id: 'os', name: 'Флешка с ОС', icon: 'usb', about: 'С этой флешки вы установите операционную систему после сборки.' },
];

export const ITEMS = [
  // Реальные модели. Характеристики сверены с сайтами производителей и магазинов, цены условные.
  // Корпуса: gpuMax и coolerMax в миллиметрах, form — какие платы помещаются
  { id: 'case-lite', cat: 'case', name: 'DeepCool MATREXX 30', price: 45, form: ['mATX'], gpuMax: 250, coolerMax: 151, look: { body: 0x24272b, inner: 0x3d4349, fans: 0, led: false },
    specs: ['Платы mATX', 'Видеокарта до 250 мм', 'Кулер до 151 мм'] },
  { id: 'case-mesh', cat: 'case', name: 'Corsair 4000D Airflow', price: 95, form: ['mATX', 'ATX'], gpuMax: 360, coolerMax: 170, look: { body: 0x22262b, inner: 0x424950, fans: 1, led: false },
    specs: ['Платы ATX и mATX', 'Видеокарта до 360 мм', 'Кулер до 170 мм'] },
  { id: 'case-rgb', cat: 'case', name: 'Lian Li LANCOOL 216 RGB', price: 110, form: ['mATX', 'ATX'], gpuMax: 392, coolerMax: 180, look: { body: 0xe6e9ec, inner: 0xccd2d8, fans: 2, led: true },
    specs: ['Платы ATX и mATX', 'Видеокарта до 392 мм', 'Кулер до 180 мм', '2 вентилятора 160 мм с подсветкой'] },

  { id: 'mobo-v-base', cat: 'mobo', name: 'MSI PRO B660M-A DDR4', price: 110, socket: 'LGA1700', form: 'mATX', ddr: 4, ramMax: 128, look: { print: 'PRO B660M-A', pcb: '#15181c', trace: '150,165,180', sink: 0x9aa3ac, shroud: 0x23272c, led: false },
    specs: ['Сокет LGA1700, mATX', 'Память DDR4, до 128 ГБ', '2 слота M.2'] },
  { id: 'mobo-v-pro', cat: 'mobo', name: 'ASUS TUF GAMING Z790-PLUS WIFI', price: 230, socket: 'LGA1700', form: 'ATX', ddr: 5, ramMax: 192, look: { print: 'TUF Z790-PLUS WIFI', pcb: '#121418', trace: '150,175,200', sink: 0x3a4149, shroud: 0x16181b, led: true },
    specs: ['Сокет LGA1700, ATX', 'Память DDR5, до 192 ГБ', '4 слота M.2, подсветка'] },
  { id: 'mobo-a-base', cat: 'mobo', name: 'MSI PRO B650M-A WIFI', price: 160, socket: 'AM5', form: 'mATX', ddr: 5, ramMax: 256, look: { print: 'PRO B650M-A WIFI', pcb: '#15181d', trace: '170,170,175', sink: 0xb4bbc2, shroud: 0x2b3036, led: false },
    specs: ['Сокет AM5, mATX', 'Память DDR5, до 256 ГБ', 'Wi-Fi'] },
  { id: 'mobo-a-pro', cat: 'mobo', name: 'ASUS ROG STRIX X670E-A GAMING WIFI', price: 350, socket: 'AM5', form: 'ATX', ddr: 5, ramMax: 192, look: { print: 'STRIX X670E-A', pcb: '#1a1d22', trace: '190,198,208', sink: 0xdfe3e7, shroud: 0xe4e8ec, led: true },
    specs: ['Сокет AM5, ATX', 'Память DDR5', 'Серебристые радиаторы, подсветка'] },

  // tdp — базовая мощность, ghz — максимальная частота
  { id: 'cpu-v3', cat: 'cpu', name: 'Intel Core i3-12100', price: 105, socket: 'LGA1700', cores: 4, ghz: 4.3, tdp: 60, igpu: true, look: { brand: 'INTEL CORE i3', mark: 'i3-12100' },
    specs: ['Сокет LGA1700', '4 ядра, до 4,3 ГГц', 'Тепло 60 Вт', 'Встроенная графика'] },
  { id: 'cpu-v5', cat: 'cpu', name: 'Intel Core i5-12400', price: 150, socket: 'LGA1700', cores: 6, ghz: 4.4, tdp: 65, igpu: true, look: { brand: 'INTEL CORE i5', mark: 'i5-12400' },
    specs: ['Сокет LGA1700', '6 ядер, до 4,4 ГГц', 'Тепло 65 Вт', 'Встроенная графика'] },
  { id: 'cpu-v7', cat: 'cpu', name: 'Intel Core i7-12700KF', price: 210, socket: 'LGA1700', cores: 12, ghz: 5.0, tdp: 125, igpu: false, look: { brand: 'INTEL CORE i7', mark: 'i7-12700KF' },
    specs: ['Сокет LGA1700', '12 ядер (8P + 4E), до 5,0 ГГц', 'Тепло 125 Вт', 'Без встроенной графики'] },
  { id: 'cpu-i5-14600k', cat: 'cpu', name: 'Intel Core i5-14600K', price: 240, socket: 'LGA1700', cores: 14, ghz: 5.3, tdp: 125, igpu: true, look: { brand: 'INTEL CORE i5', mark: 'i5-14600K' },
    specs: ['Сокет LGA1700', '14 ядер (6P + 8E), до 5,3 ГГц', 'Тепло 125 Вт', 'Встроенная графика'] },
  { id: 'cpu-a5', cat: 'cpu', name: 'AMD Ryzen 5 7600', price: 190, socket: 'AM5', cores: 6, ghz: 5.1, tdp: 65, igpu: true, look: { brand: 'AMD RYZEN 5', mark: '7600' },
    specs: ['Сокет AM5', '6 ядер, до 5,1 ГГц', 'Тепло 65 Вт', 'Встроенная графика'] },
  { id: 'cpu-a7', cat: 'cpu', name: 'AMD Ryzen 7 7700X', price: 270, socket: 'AM5', cores: 8, ghz: 5.4, tdp: 105, igpu: true, look: { brand: 'AMD RYZEN 7', mark: '7700X' },
    specs: ['Сокет AM5', '8 ядер, до 5,4 ГГц', 'Тепло 105 Вт', 'Встроенная графика'] },
  { id: 'cpu-9800x3d', cat: 'cpu', name: 'AMD Ryzen 7 9800X3D', price: 470, socket: 'AM5', cores: 8, ghz: 5.2, tdp: 120, igpu: true, look: { brand: 'AMD RYZEN 7', mark: '9800X3D' },
    specs: ['Сокет AM5', '8 ядер, до 5,2 ГГц', 'Тепло 120 Вт', 'Большой кэш 96 МБ — для игр'] },
  { id: 'cpu-a9', cat: 'cpu', name: 'AMD Ryzen 9 7950X', price: 480, socket: 'AM5', cores: 16, ghz: 5.7, tdp: 170, igpu: true, look: { brand: 'AMD RYZEN 9', mark: '7950X' },
    specs: ['Сокет AM5', '16 ядер, до 5,7 ГГц', 'Тепло 170 Вт', 'Встроенная графика'] },

  { id: 'cooler-low', cat: 'cooler', name: 'ARCTIC Alpine 17', price: 15, tdp: 95, height: 77, sockets: ['LGA1700'], pins: true, look: { type: 'low' },
    specs: ['Только LGA1700', 'Отводит до 95 Вт', 'Высота 77 мм', 'Крепится клипсами'] },
  { id: 'cooler-stealth', cat: 'cooler', name: 'AMD Wraith Stealth', price: 12, tdp: 65, height: 54, sockets: ['AM5'], look: { type: 'low' },
    specs: ['Для процессоров AMD (AM5)', 'Отводит до 65 Вт', 'Высота 54 мм'] },
  { id: 'cooler-tower', cat: 'cooler', name: 'DeepCool AK400', price: 35, tdp: 220, height: 155, sockets: ['LGA1700', 'AM5'], look: { type: 'tower', tag: 'AK400', fin: 0xc9ced4, top: 0x1d2126, led: false },
    specs: ['LGA1700 и AM5', 'Отводит до 220 Вт', 'Высота 155 мм', '4 тепловые трубки'] },
  { id: 'cooler-rgb', cat: 'cooler', name: 'ID-COOLING SE-224-XTS ARGB', price: 38, tdp: 220, height: 151, sockets: ['LGA1700', 'AM5'], look: { type: 'tower', tag: 'SE-224-XTS', fin: 0x2a2f35, top: 0x15171a, led: true },
    specs: ['LGA1700 и AM5', 'Отводит до 220 Вт', 'Высота 151 мм', 'Подсветка'] },

  { id: 'paste-std', cat: 'paste', name: 'ARCTIC MX-4', price: 7, k: 8.5, look: { print: 'MX-4', color: 0x9aa1a8, band: '#24507a' }, specs: ['Теплопроводность 8,5 Вт/(м·К)', 'Шприц 4 г'] },
  { id: 'paste-pro', cat: 'paste', name: 'Thermal Grizzly Kryonaut', price: 10, k: 12.5, look: { print: 'KRYONAUT', color: 0x8d9298, band: '#8f2f2f' }, specs: ['Теплопроводность 12,5 Вт/(м·К)', 'Шприц 1 г'] },

  { id: 'ram-4-16', cat: 'ram', name: 'Crucial DDR4-3200 16 ГБ', price: 40, ddr: 4, gb: 16, look: { brand: 'CRUCIAL', bare: true }, specs: ['DDR4-3200', '2 планки по 8 ГБ'] },
  { id: 'ram-4-32', cat: 'ram', name: 'Corsair VENGEANCE LPX 32 ГБ', price: 75, ddr: 4, gb: 32, look: { brand: 'VENGEANCE LPX', color: 0x7d2a2c }, specs: ['DDR4-3200', '2 планки по 16 ГБ', 'Радиаторы'] },
  { id: 'ram-5-16', cat: 'ram', name: 'Kingston FURY Beast 16 ГБ', price: 60, ddr: 5, gb: 16, look: { brand: 'FURY BEAST', color: 0x2b3036 }, specs: ['DDR5-5200', '2 планки по 8 ГБ', 'Радиаторы'] },
  { id: 'ram-5-32', cat: 'ram', name: 'G.Skill Trident Z5 RGB 32 ГБ', price: 115, ddr: 5, gb: 32, look: { brand: 'TRIDENT Z5', color: 0x1c1f23, led: true }, specs: ['DDR5-6000', '2 планки по 16 ГБ', 'Подсветка'] },
  { id: 'ram-5-64', cat: 'ram', name: 'Corsair VENGEANCE RGB 64 ГБ', price: 210, ddr: 5, gb: 64, look: { brand: 'VENGEANCE RGB', color: 0xdde1e5, led: true }, specs: ['DDR5-6000', '2 планки по 32 ГБ', 'Подсветка'] },

  { id: 'ssd-512', cat: 'ssd', name: 'Kingston NV3 500 ГБ', price: 40, gb: 500, look: { print: 'KINGSTON NV3', label: '500 ГБ', band: '#a33a3a' }, specs: ['500 ГБ, PCIe 4.0', 'Чтение 5 000 МБ/с'] },
  { id: 'ssd-1000', cat: 'ssd', name: 'Kingston NV3 1 ТБ', price: 65, gb: 1000, look: { print: 'KINGSTON NV3', label: '1 ТБ', band: '#a33a3a' }, specs: ['1 ТБ, PCIe 4.0', 'Чтение 6 000 МБ/с'] },
  { id: 'ssd-990-1000', cat: 'ssd', name: 'Samsung 990 PRO 1 ТБ', price: 110, gb: 1000, look: { print: 'SAMSUNG 990 PRO', label: '1 ТБ', band: '#24282d' }, specs: ['1 ТБ, PCIe 4.0', 'Чтение 7 450 МБ/с'] },
  { id: 'ssd-2000', cat: 'ssd', name: 'Samsung 990 PRO 2 ТБ', price: 180, gb: 2000, look: { print: 'SAMSUNG 990 PRO', label: '2 ТБ', band: '#24282d' }, specs: ['2 ТБ, PCIe 4.0', 'Чтение 7 450 МБ/с'] },

  // psu — какой блок питания рекомендует производитель карты, pins — контакты доп. питания
  { id: 'gpu-none', cat: 'gpu', name: 'Без видеокарты', price: 0, none: true, watt: 0, length: 0, vram: 0, psu: 0, specs: ['Изображение выводит процессор', 'Нужна встроенная графика'] },
  { id: 'gpu-50', cat: 'gpu', name: 'Palit GeForce RTX 3050 StormX', price: 180, watt: 70, length: 170, vram: 6, psu: 300, look: { print: 'RTX 3050', tag: 'GEFORCE RTX', fans: 1, len: 1.7, color: 0x23272c, back: 0x2c3137 },
    specs: ['6 ГБ', 'Длина 170 мм', '70 Вт, питание от слота'] },
  { id: 'gpu-5060', cat: 'gpu', name: 'MSI GeForce RTX 5060 VENTUS 2X', price: 300, watt: 145, length: 197, vram: 8, psu: 550, power: true, pins: 8, look: { print: 'RTX 5060', tag: 'GEFORCE RTX', fans: 2, len: 1.97, color: 0x2a2e33, back: 0x24282d },
    specs: ['8 ГБ', 'Длина 197 мм', '145 Вт, кабель 8 контактов'] },
  { id: 'gpu-9060xt', cat: 'gpu', name: 'Sapphire PULSE Radeon RX 9060 XT', price: 350, watt: 170, length: 240, vram: 16, psu: 450, power: true, pins: 8, look: { print: 'RX 9060 XT', tag: 'RADEON', fans: 2, len: 2.4, color: 0x1b1d20, back: 0x5a1f22 },
    specs: ['16 ГБ', 'Длина 240 мм', '170 Вт, кабель 8 контактов'] },
  { id: 'gpu-70', cat: 'gpu', name: 'ASUS Dual GeForce RTX 4070', price: 550, watt: 200, length: 267, vram: 12, psu: 650, power: true, pins: 8, look: { print: 'RTX 4070', tag: 'GEFORCE RTX', fans: 2, len: 2.67, color: 0x1a1d21, back: 0x353b42 },
    specs: ['12 ГБ', 'Длина 267 мм', '200 Вт, кабель 8 контактов'] },
  { id: 'gpu-90', cat: 'gpu', name: 'MSI GeForce RTX 5070 Ti VENTUS 3X', price: 750, watt: 300, length: 303, vram: 16, psu: 750, power: true, pins: 16, look: { print: 'RTX 5070 Ti', tag: 'GEFORCE RTX', fans: 3, len: 3.03, color: 0x4d545b, back: 0x1d2024, led: true },
    specs: ['16 ГБ', 'Длина 303 мм', '300 Вт, кабель 16 контактов'] },

  { id: 'psu-450', cat: 'psu', name: 'be quiet! Pure Power 12 M 550W', price: 90, watt: 550, look: { tag: 'PURE POWER 12 M', body: 0x1b1d20 }, specs: ['550 Вт', '80 PLUS Gold, модульный'] },
  { id: 'psu-650', cat: 'psu', name: 'Seasonic FOCUS GX-650', price: 105, watt: 650, look: { tag: 'FOCUS GX', body: 0x24272b }, specs: ['650 Вт', '80 PLUS Gold, модульный'] },
  { id: 'psu-850', cat: 'psu', name: 'Corsair RM850e', price: 125, watt: 850, look: { tag: 'RM850e', body: 0x121416 }, specs: ['850 Вт', '80 PLUS Gold, модульный'] },

  { id: 'os-vega', cat: 'os', name: 'Ubuntu 24.04 LTS', price: 8, look: { color: 0xb5502f }, theme: 'vega', specs: ['Бесплатная система на базе Linux', 'Оплачивается только флешка'] },
  { id: 'os-altair', cat: 'os', name: 'Windows 11 Домашняя', price: 139, look: { color: 0x2d62a8 }, theme: 'altair', specs: ['Лицензия на один компьютер', 'Флешка с установщиком'] },
];

export const itemById = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

export const ORDERS = [
  { id: 'study', name: 'Компьютер для учёбы', text: 'Школьнику нужен недорогой ПК для уроков, текстов и видео. Видеокарта не обязательна.', budget: 600,
    req: { cores: 6, ram: 16, ssd: 500 } },
  { id: 'game', name: 'Игровой компьютер', text: 'Клиент хочет играть в современные игры на высоких настройках.', budget: 1250,
    req: { cores: 6, ram: 32, ssd: 1000, vram: 12 } },
  { id: 'studio', name: 'Станция для 3D и монтажа', text: 'Студии нужна мощная машина: рендер, монтаж видео, большие проекты.', budget: 2100,
    req: { cores: 12, ram: 64, ssd: 2000, vram: 16 } },
  { id: 'free', name: 'Свободная сборка', text: 'Без бюджета и требований. Детали должны только подходить друг к другу.', budget: null, req: {} },
];

const sizeText = (gb) => (gb >= 1000 ? `${gb / 1000} ТБ` : `${gb} ГБ`);

export const total = (cart) => Object.values(cart).reduce((s, id) => s + (itemById[id]?.price ?? 0), 0);
const parts = (cart) => Object.fromEntries(CATEGORIES.map((c) => [c.id, itemById[cart[c.id]]]));

export function powerNeed(cart) {
  const p = parts(cart);
  return Math.max(Math.round(((p.cpu?.tdp ?? 0) + (p.gpu?.watt ?? 0) + 80) * 1.3), p.gpu?.psu ?? 0);
}

// Несовместимости: [{ cats: [...], text }]
export function conflicts(cart) {
  const { case: box, mobo, cpu, cooler, ram, gpu, psu } = parts(cart);
  const out = [], add = (cats, text) => out.push({ cats, text });
  if (mobo && cpu && mobo.socket !== cpu.socket) add(['mobo', 'cpu'], `Процессору нужен сокет ${cpu.socket}, а на плате ${mobo.socket}.`);
  if (box && mobo && !box.form.includes(mobo.form)) add(['case', 'mobo'], `Плата формата ${mobo.form} не поместится: корпус рассчитан на ${box.form.join(' и ')}.`);
  if (mobo && cooler && !cooler.sockets.includes(mobo.socket)) add(['cooler', 'mobo'], `У кулера нет крепления под сокет ${mobo.socket}.`);
  if (mobo && ram && mobo.ddr !== ram.ddr) add(['mobo', 'ram'], `Плата работает с DDR${mobo.ddr}, а выбрана память DDR${ram.ddr}.`);
  if (mobo && ram && ram.gb > mobo.ramMax) add(['mobo', 'ram'], `Плата поддерживает до ${mobo.ramMax} ГБ памяти.`);
  if (cpu && cooler && cooler.tdp < cpu.tdp) add(['cooler', 'cpu'], `Кулер отводит ${cooler.tdp} Вт, а процессор выделяет ${cpu.tdp} Вт.`);
  if (box && cooler && cooler.height > box.coolerMax) add(['case', 'cooler'], `Кулер высотой ${cooler.height} мм не поместится: предел корпуса ${box.coolerMax} мм.`);
  if (box && gpu && gpu.length > box.gpuMax) add(['case', 'gpu'], `Видеокарта длиной ${gpu.length} мм не поместится: предел корпуса ${box.gpuMax} мм.`);
  if (cpu && gpu?.none && !cpu.igpu) add(['gpu', 'cpu'], 'У процессора нет встроенной графики — без видеокарты не будет изображения.');
  if (cpu && gpu && psu && psu.watt < powerNeed(cart)) add(['psu'], `Для этой сборки нужен блок питания от ${powerNeed(cart)} Вт, а выбран на ${psu.watt} Вт.`);
  return out;
}

// Требования заказа: [{ text, ok }]; ok = null, пока деталь не выбрана
export function requirements(order, cart) {
  const p = parts(cart), r = order.req, out = [];
  const add = (text, item, ok) => out.push({ text, ok: item ? ok(item) : null });
  if (r.cores) add(`процессор от ${r.cores} ядер`, p.cpu, (i) => i.cores >= r.cores);
  if (r.ram) add(`память от ${r.ram} ГБ`, p.ram, (i) => i.gb >= r.ram);
  if (r.ssd) add(`накопитель от ${sizeText(r.ssd)}`, p.ssd, (i) => i.gb >= r.ssd);
  if (r.vram) add(`видеокарта от ${r.vram} ГБ`, p.gpu, (i) => i.vram >= r.vram);
  if (order.budget) out.push({ text: `бюджет до ${money(order.budget)}`, ok: total(cart) <= order.budget ? (complete(cart) ? true : null) : false });
  return out;
}

export const complete = (cart) => CATEGORIES.every((c) => cart[c.id]);
export const valid = (order, cart) => complete(cart) && !conflicts(cart).length && requirements(order, cart).every((r) => r.ok);

// Самая дешёвая подходящая сборка — для кнопки «Подобрать за меня».
export function suggest(order) {
  let best = null, bestPrice = Infinity;
  const by = Object.fromEntries(CATEGORIES.map((c) => [c.id, ITEMS.filter((i) => i.cat === c.id).sort((a, b) => a.price - b.price)]));
  const order_ = ['cpu', 'mobo', 'cooler', 'ram', 'ssd', 'gpu', 'case', 'psu', 'paste', 'os'];
  const fails = (cart) => conflicts(cart).length || requirements(order, cart).some((r) => r.ok === false);
  (function go(i, cart, price) {
    if (price >= bestPrice) return;
    if (i === order_.length) { if (valid(order, cart)) { best = { ...cart }; bestPrice = price; } return; }
    for (const item of by[order_[i]]) {
      const next = { ...cart, [order_[i]]: item.id };
      if (!fails(next)) go(i + 1, next, price + item.price);
    }
  })(0, {}, 0);
  return best;
}

// Итоговые показатели собранного компьютера.
export function report(cart) {
  const p = parts(cart);
  const load = p.cpu.tdp / p.cooler.tdp;
  return {
    idle: Math.round(29 + load * 8 + (p.paste.k < 10 ? 2 : 0)),
    load: Math.round(42 + load * 34 + (p.paste.k < 10 ? 5 : 0)),
    lines: [
      ['Процессор', `${p.cpu.name} · ${p.cpu.cores} ${p.cpu.cores === 4 ? 'ядра' : 'ядер'} · ${String(p.cpu.ghz.toFixed(1)).replace('.', ',')} ГГц`],
      ['Память', `${p.ram.gb} ГБ DDR${p.ram.ddr} · 2 канала`],
      ['Накопитель', p.ssd.name],
      ['Графика', p.gpu.none ? 'Встроенная в процессор' : `${p.gpu.name} · ${p.gpu.vram} ГБ`],
      ['Питание', `${p.psu.watt} Вт`],
    ],
  };
}
