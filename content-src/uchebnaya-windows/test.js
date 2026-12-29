// node test.js [тема]: проходит все задания мышью и клавиатурой, как ученик
const {chromium}=require((process.env.NM||'../node_modules')+'/playwright-core');
const U='file://'+require('path').resolve(__dirname,'../uchebnaya_windows.html');
const only=process.argv[2];
const S={
okna:[async h=>{await h.open('Этот компьютер','desk')},
 async h=>{for(const c of['max','max','min'])await h.p.click(`.win [data-c=${c}]`);await h.p.click('.tb.run')},
 async h=>{for(let i=0;i<3;i++)await h.p.locator('.win.foc .x').click()},
 async h=>{await h.app('note');await h.p.keyboard.type('Аня')},
 async h=>{await h.p.click('#startb');await h.p.click('[data-app=off]');await h.m('Завершение работы');await h.p.waitForTimeout(1400);await h.p.click('#pwr');await h.p.waitForTimeout(1900)}],
papki:[async h=>{await h.neu('desk','Папку','Моя папка')},
 async h=>{await h.open('Моя папка','desk');await h.neu('w','Текстовый документ','Привет')},
 async h=>{await h.open('Моя папка');await h.open('Привет');await h.p.keyboard.type('Привет, мой друг!');await h.p.keyboard.press('Control+s');await h.p.click('.win.note .x')},
 async h=>{await h.ren('Новая папка','Рассказы')},
 async h=>{await h.neu('w','Папку','Школа');await h.open('Школа');for(const x of['Математика','Русский язык','Рисование'])await h.neu('w','Папку',x)}],
put:[async h=>{for(const x of['Локальный диск (C:)','Пользователи','Ученик','Музыка'])await h.open(x)},
 async h=>{for(const x of['Замок','Второй этаж','Башня','Сундук','Ключ'])await h.open(x);await h.ans(0,'Проводник')},
 async h=>{for(const x of['Путешествия','Самарканд'])await h.open(x);await h.gap();const v=await h.p.inputValue('.pathin');if(v.split('\\').length-1!==5)throw Error(v);await h.ans(0,'Самарканд');await h.ans(1,'5')},
 async h=>{await h.neu('w','Папку','Школьная работа');await h.neu('w','Папку','Личные');await h.open('Школьная работа');for(const x of['Математика','Естественные науки','Бизнес','ИКТ'])await h.neu('w','Папку',x);await h.p.click('[data-a=back]');await h.open('Личные');await h.neu('w','Папку','Заявления')},
 async h=>{await h.gap();await h.p.fill('.pathin','C:\\Пользователи\\Общие');await h.p.keyboard.press('Enter');await h.open('Расписание');await h.ans(0,'15:00')}],
perenos:[async h=>{await h.ctx('Котик','Вырезать');await h.nav('pics');await h.bg('Вставить')},
 async h=>{await h.it('Открытка').click();await h.key('Control+c');await h.open('Для друга');await h.key('Control+v')},
 async h=>{await h.drag('Арбуз','Фрукты');await h.drag('Яблоко','Фрукты');await h.it('Собака').click();await h.it('Енот').click({modifiers:['Control']});await h.drag('Енот','Животные')},
 async h=>{await h.it('Весна').click();await h.it('Осень').click({modifiers:['Shift']});await h.key('Control+x');await h.open('Рассказы');await h.key('Control+v')},
 async h=>{await h.it('Доклад').click();await h.key('Control+c');await h.p.click('#port');await h.key('Control+v');await h.p.click('#eject');await h.m('Извлечь')}],
korzina:[async h=>{await h.it('Мусор','desk').click();await h.key('Delete')},
 async h=>{await h.open('Корзина','desk');await h.it('Сочинение').click();await h.p.click('[data-a=rest]')},
 async h=>{await h.it('Фото').click();await h.key('Delete');await h.key('Control+z')},
 async h=>{await h.it('Билет — копия').first().click();await h.it('Билет — копия (2)').click({modifiers:['Control']});await h.it('Песня — копия').click({modifiers:['Control']});await h.key('Delete');await h.nav('bin');await h.p.click('[data-a=empty]');await h.dlg('Да')}],
imena:[async h=>{await h.app('note');await h.p.keyboard.type('Я люблю шахматы');await h.key('Control+s');await h.p.fill('.fn','Моё хобби');await h.p.click('[data-sok]')},
 async h=>{await h.open('Сказка_v1');await h.key('Control+End');await h.p.keyboard.type(' Она дружила с диском.');await h.p.click('[data-nf]');await h.m('Сохранить как');await h.p.fill('.fn','Сказка_v2');await h.p.click('[data-sok]')},
 async h=>{await h.ren('1','План праздника');await h.ren('ааа','Письмо родителям');await h.ren('Новый текстовый документ (3)','Список покупок')},
 async h=>{await h.ren('Отчёт','2026-09-05_Отчёт');await h.ren('Отчёт (2)','2026-10-14_Отчёт');await h.ren('Отчёт (3)','2026-12-03_Отчёт')},
 async h=>{await h.it('Вопрос').click();await h.key('F2');await h.p.keyboard.type('Кто там?');await h.key('Enter');await h.dlg('ОК');await h.ren('Вопрос','Кто там')}],
tipy:[async h=>{await h.p.click('[data-a=view]');await h.p.hover('.menu >> text=Показать');await h.m('Расширения');await h.open('Приют');await h.p.click('[data-a=view]');await h.m('Таблица');await h.ans(0,'.xlsx')},
 async h=>{await h.open('Приют');for(const x of['Тексты','Таблицы','Картинки'])await h.neu('w','Папку',x);for(const[d,l]of[['Тексты',['Документ1.docx','новый новый.docx','заметка.txt']],['Таблицы',['Книга1.xlsx','данные.csv']],['Картинки',['IMG_0012.jpg','IMG_0013.jpg','1.png']]])for(const f of l)await h.drag(f,d)},
 async h=>{await h.ren('Енот','Енот.jpg');await h.open('Енот.jpg')},
 async h=>{await h.p.click('.q');await h.p.keyboard.type('*.jpg');await h.p.waitForTimeout(60);await h.p.locator('.body .row').last().click();await h.key('Control+a');await h.key('Control+c');await h.nav('pics');await h.key('Control+v')},
 async h=>{await h.open('Улики');await h.p.click('[data-a=view]');await h.m('Таблица');await h.p.click('[data-s=size]');await h.ans(0,await h.p.locator('.tab .nm').first().innerText());await h.ans(1,'письмо');await h.ans(2,'csv')}],
zip:[async h=>{await h.ctx('Журнал кормления.txt','Свойства');console.log('   свойства:',(await h.p.innerText('.dlg dl')).replace(/\n/g,' '));await h.dlg('ОК');await h.ans(0,'2')},
 async h=>{for(const x of['Журнал.txt','Енот.jpg']){await h.ctx(x,'Сжать');await h.key('Enter')}console.log('   размеры:',(await h.p.locator('.tab .r').allInnerTexts()).join(', '));await h.ans(0,'журнал')},
 async h=>{await h.ans(0,'25');await h.neu('w','Текстовый документ','Вывод.txt',1);await h.open('Вывод.txt');await h.p.keyboard.type('В 25 раз');await h.key('Control+s')},
 async h=>{await h.ctx('Посылка','Извлечь');await h.dlg('Извлечь');await h.it('Посылка').last().click();await h.key('Delete')},
 async h=>{await h.it('Титул').click();for(const x of['Текст','Расчёты'])await h.it(x).click({modifiers:['Control']});await h.ctx('Текст','Сжать');await h.p.keyboard.type('Проект');await h.key('Enter')}],
yarlyk:[async h=>{await h.neu('desk','Точечный рисунок','Моё солнце');await h.open('Моё солнце','desk');const r=await h.p.locator('canvas').boundingBox();await h.p.click('[data-pt=oval]');await h.p.mouse.move(r.x+80,r.y+60);await h.p.mouse.down();await h.p.mouse.move(r.x+200,r.y+160,{steps:4});await h.p.mouse.up();await h.p.click('[data-pt=bucket]');await h.p.click('[data-cl="#ffcf48"]');await h.p.mouse.click(r.x+140,r.y+110);await h.p.waitForTimeout(80);await h.p.screenshot({path:'/tmp/pg/paint.png'});await h.key('Control+s')},
 async h=>{for(const x of['Чтение','Сказки'])await h.open(x);await h.ctx('Золотая рыбка','дополнительные');await h.p.hover('.menu.old >> text=Отправить');await h.m('Рабочий стол');await h.p.click('.win [data-c=min]');await h.open('Золотая рыбка — ярлык','desk')},
 async h=>{await h.it('План — ярлык','desk').click();await h.key('Delete')},
 async h=>{for(const x of['Спорт','Шахматы'])await h.open(x);await h.ctx('Турнир','Копировать как путь');await h.p.click('.win [data-c=min]');await h.p.mouse.click(1000,300,{button:'right'});await h.p.hover('.menu button:has-text("Создать")');await h.m('Ярлык');await h.p.click('[data-pp]');await h.dlg('Готово')},
 async h=>{await h.open('Сюрприз');await h.p.click('[data-a=view]');await h.p.hover('.menu >> text=Показать');await h.m('Скрытые');await h.ans(0,'невидимка');await h.ctx('Подарок','Свойства');await h.p.check('.dlg input');await h.dlg('ОК')}],
nastroyka:[async h=>{for(const[t,x]of[['Документы',345],['Изображения',1355]]){const w=h.p.locator('.win',{has:h.p.locator('.tabx',{hasText:t})});await w.evaluate(e=>focusW(cont(e.dataset.w)));const r=await w.locator('.cap').boundingBox();await h.p.mouse.move(r.x+400,r.y+15);await h.p.mouse.down();await h.p.mouse.move(700,300,{steps:3});await h.p.mouse.move(x,330,{steps:3});await h.p.mouse.up()}await h.p.waitForTimeout(80);await h.p.screenshot({path:'/tmp/pg/snap.png'})},
 async h=>{await h.p.click('[data-tadd]');await h.nav('down');await h.it('Реферат').click();await h.key('Control+x');await h.p.click('[data-tab="0"]');await h.key('Control+v')},
 async h=>{await h.p.mouse.click(1000,500,{button:'right'});await h.m('Персонализация');await h.p.click('[data-wl="1"]');await h.p.click('.sw');await h.p.waitForTimeout(80);await h.p.screenshot({path:'/tmp/pg/pers.png'})},
 async h=>{await h.p.click('#startb');await h.p.keyboard.type('кальк');await h.key('Enter');for(const k of'28*35=')await h.key(k);await h.ans(0,(await h.p.innerText('output')).trim())},
 async h=>{await h.p.locator('.win.view .x').click();await h.dlg('ОК');await h.p.click('#startb',{button:'right'});await h.m('Диспетчер задач');await h.p.click('.tr:has-text("Видеоплеер")');await h.p.click('[data-kill]')}],
terminal:[async h=>{await h.cmd('cd Документы','dir');await h.p.screenshot({path:'/tmp/pg/term.png'});await h.ans(0,'3')},
 async h=>{await h.cmd('mkdir site','cd site','mkdir css img js')},async h=>{await h.cmd('copy report.txt backup','ren report.txt report_v2.txt')},
 async h=>{await h.cmd('tree','cd maze','cd south\\gate','type klad.txt');await h.ans(0,'4096')},
 async h=>{await h.cmd('move photo.jpg img','del old.txt','echo готово > log.txt')}],
poryadok:[async h=>{await h.p.click('#exb');await h.p.evaluate(()=>{const w=W[0];w.x=330;w.y=40;w.w=620;w.h=440;place(w)});for(const[f,t]of[['Кот','pics'],['Робот','pics'],['Песня','music'],['Стих','docs'],['Задача','docs']])await h.drag(f,null,t,'desk');const x=await h.it('Мусор','desk').boundingBox(),y=await h.it('Корзина','desk').boundingBox();await h.p.mouse.move(x.x+30,x.y+20);await h.p.mouse.down();await h.p.mouse.move(x.x+45,x.y+40,{steps:2});await h.p.mouse.move(y.x+45,y.y+40,{steps:4});await h.p.mouse.up()},
 async h=>{await h.open('Магазин');for(const[g,l]of[['Группа принтеров',['Лазерные принтеры','Струйные принтеры','Портативные принтеры']],['Компьютеры',['Настольные компьютеры','Ноутбуки']],['Программы',['Антивирусы','Прикладные программы','Вспомогательные программы']]]){await h.neu('w','Папку',g);for(const x of l)await h.drag(x,g)}},
 async h=>{await h.it('IMG_0012 — копия.jpg').click();await h.key('Delete');await h.ren('Документ1.docx','План.docx');await h.ren('IMG_0012.jpg','Барсик.jpg');await h.ren('Книга1.xlsx','Вес.xlsx');await h.key('Control+a');await h.key('Control+x');await h.nav('docs');await h.neu('w','Папку','День хвостиков');await h.open('День хвостиков');await h.key('Control+v');await h.p.click('[data-a=up]');await h.ctx('День хвостиков','Сжать');await h.key('Enter')}]};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});let bad=0,n=0;
await Promise.all(Object.keys(S).filter(k=>!only||k===only).map(async id=>{const cx=await b.newContext({viewport:{width:1366,height:700}}),p=await cx.newPage();p.setDefaultTimeout(4000);p.on('pageerror',e=>{bad++;console.log('ОШИБКА',id,e.message)});
 const box=s=>s==='desk'?'#desk':'.win.foc .body',rx=t=>new RegExp('^'+t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$');
 const h={p,cmd:async(...l)=>{for(const c of l){await p.keyboard.type(c);await p.keyboard.press('Enter');await p.waitForTimeout(30)}},it:(t,s)=>p.locator(box(s)+' .it',{has:p.locator('.nm',{hasText:rx(t)})}),key:async k=>{await p.keyboard.press(k);await p.waitForTimeout(25)},
  open:async(t,s)=>{await h.it(t,s).first().dblclick();await p.waitForTimeout(25)},m:async t=>{await p.locator('.menu button',{hasText:t}).last().click();await p.waitForTimeout(25)},
  ctx:async(t,m)=>{await h.it(t).first().click({button:'right'});await h.m(m)},bg:async m=>{const r=await p.locator('.win.foc .body').boundingBox();await p.mouse.click(r.x+r.width-14,r.y+r.height-12,{button:'right'});await h.m(m)},
  neu:async(s,k,name,ext)=>{if(s!=='desk')await p.locator('.win.foc .body').evaluate(e=>e.scrollTop=9999);if(s==='desk')await p.mouse.click(1000,560,{button:'right'});else{const r=await p.locator('.win.foc .body').boundingBox();await p.mouse.click(r.x+r.width-14,r.y+r.height-12,{button:'right'})}await p.hover('.menu button:has-text("Создать")');await h.m(k);if(ext)await p.keyboard.press('Control+a');await p.keyboard.type(name);await h.key('Enter')},
  ren:async(a,n)=>{await h.it(a).first().click();await h.key('F2');await p.keyboard.press('Control+a');await p.keyboard.type(n);await h.key('Enter')},
  nav:async i=>{await p.locator(`.win.foc [data-nav=${i}]`).first().click();await p.waitForTimeout(25)},app:async a=>{await p.click('#startb');await p.click(`[data-app=${a}]`)},
  dlg:async t=>{await p.locator('.dlg footer button',{hasText:rx(t)}).click();await p.waitForTimeout(25)},gap:async()=>{await p.click('.gap');await p.waitForTimeout(25)},
  ans:async(i,v)=>{const f=p.locator('[data-ask]').nth(i);await f.locator('input').fill('неверно');await f.locator('button').click();await f.locator('input').fill(v);await f.locator('button').click()},
  drag:async(a,d,nav,s)=>{const x=await h.it(a,s).first().boundingBox(),y=await(nav?p.locator(`.win.ex [data-nav=${nav}]`).first():h.it(d).first()).boundingBox();await p.mouse.move(x.x+20,x.y+18);await p.mouse.down();await p.mouse.move(x.x+40,x.y+30,{steps:2});await p.mouse.move(y.x+40,y.y+14,{steps:4});await p.mouse.up();await p.waitForTimeout(40)}};
 await p.goto(U+'#'+id);const tn=await p.evaluate(()=>CUR.th.length);for(let t=0;t<tn;t++){const ok=await p.evaluate(()=>CUR.th[TI].q.ok);await p.click(`[data-q="${ok}"]`);await p.click('[data-thn]')}
 for(let i=0;i<S[id].length;i++){n++;await p.evaluate(i=>task(i),i);await p.waitForTimeout(60);const pre=await p.evaluate(()=>CUR.tasks[TI].g.filter((g,k)=>goalOK(g,k)).map(g=>g.t));if(pre.length)console.log('уже выполнено до начала',id,i+1,pre);
  try{await S[id][i](h);await p.waitForTimeout(80);if(!await p.locator('.won').count())throw Error('не засчитано: '+await p.evaluate(()=>CUR.tasks[TI].g.filter((g,k)=>!goalOK(g,k)).map(g=>g.t||g.ask).join(' | ')));console.log('ok',id,i+1)}catch(e){bad++;console.log('НЕТ',id,i+1,e.message.split('\n').slice(0,3).join(' '));await p.screenshot({path:`/tmp/pg/bad_${id}${i+1}.png`})}}
 if(await p.evaluate(id=>MODS.find(m=>m.id===id).tasks.length,id)!==S[id].length){bad++;console.log('число заданий',id)}
}));console.log('заданий',n,'ошибок',bad);await b.close()})();
