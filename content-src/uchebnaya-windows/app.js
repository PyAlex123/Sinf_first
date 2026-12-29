/* Страница: выбор темы, теория, задания, звёзды. Прогресс хранится в браузере */
const KEY='sim-windows-1';let PR={done:{},th:{},cls:0};try{PR={...PR,...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(PR))}catch(e){}};
/* сообщения для платформы: window.addEventListener('message',e=>e.data.source==='sim-windows') */
const emit=(type,d={})=>{const m={source:'sim-windows',type,...d};dispatchEvent(new CustomEvent('sim-windows',{detail:m}));if(parent!==window)try{parent.postMessage(m,'*')}catch(e){}};
let CUR=null,TI=0,HN=0,ASK={},WON=false,MODE='home';
const doneN=m=>m.tasks.filter((_,i)=>PR.done[m.id+i]).length;
const stars=m=>{const p=doneN(m)/m.tasks.length;return p===1?3:p>=.7?2:p>=.4?1:0};
const starH=n=>`<span class="stars" role="img" aria-label="Звёзд: ${n} из 3">${[1,2,3].map(i=>`<i class="${i<=n?'y':''}">${ic('star',18)}</i>`).join('')}</span>`;
function home(){MODE='home';CUR=null;document.body.className='home';closeMenu();
 const c=PR.cls,L=MODS.filter(m=>!c||m.cls.includes(c));
 $('#homeview').innerHTML=`<div class="top"><div class="wrap"><div><h1>Учебная Windows</h1><p>Папки, файлы, ярлыки, Paint и командная строка. Здесь можно нажимать всё: настоящий компьютер не пострадает.</p><button class="go" data-free>${ic('desktop')}Просто поработать</button></div><div class="art" aria-hidden="true"><div class="a1">${SVG.folder(1,ICO.document.b)}<span>Документы</span></div><div class="a2"><div>${SVG.folder(1,'')}<span>Школа</span></div><div>${SVG.folder(0,ICO.image.b)}<span>Рисунки</span></div></div><div class="a3">${SVG.file('#2b5fb3','W')}${SVG.file('#1d7a45','X')}${SVG.zip}${SVG.file('#0f8a9d','▲')}</div></div></div></div>
 <div class="wrap"><div class="cls" role="group" aria-label="Класс"><button data-cls="0" class="${c?'':'on'}">Все темы</button>${[1,2,3,4,5,6,7,8,9].map(n=>`<button data-cls="${n}" class="${c===n?'on':''}">${n} класс</button>`).join('')}</div>
 <ol class="mods">${L.map(m=>`<li><button data-mod="${m.id}"><span class="n">${MODS.indexOf(m)+1}</span><span class="tx2"><b>${m.name}</b><span>${m.about}</span><small>${m.gos.length?'Гос программа: '+m.gos.join('; ')+'.<br>':''}${m.kr.length?'Кружок: '+m.kr.join('; ')+'.':'Дополнительно: в КТП отдельного занятия нет.'}</small></span><span class="sc">${starH(stars(m))}<em>${doneN(m)} из ${m.tasks.length}</em></span></button></li>`).join('')}</ol>
 <p class="foot">Учебная модель, к компании Microsoft не относится. Значки: Fluent, Microsoft, лицензия MIT. Прогресс хранится в этом браузере. <button data-wipe>Стереть прогресс</button></p></div>`}
function openMod(id,ti){CUR=MODS.find(m=>m.id===id);if(!CUR)return home();document.body.className='work';
 if(ti==null){if(!PR.th[id])return theory(0);const f=CUR.tasks.findIndex((_,i)=>!PR.done[id+i]);ti=f<0?0:f}task(ti)}
const setHash=h=>{try{history.replaceState(null,'',h?'#'+h:location.pathname+location.search)}catch(e){}};
function dots(){return `<div class="dots">${CUR.th.map((_,i)=>`<button data-th="${i}" class="${MODE==='th'&&TI===i?'cur':''}" title="Теория ${i+1}" aria-label="Теория ${i+1}">${ic('document',14)}</button>`).join('')}${CUR.tasks.map((t,i)=>`<button data-ta="${i}" class="${MODE==='task'&&TI===i?'cur':''} ${PR.done[CUR.id+i]?'ok':''}" title="${esc(t.t)}" aria-label="Задание ${i+1}">${PR.done[CUR.id+i]?ic('ok',14):i+1}</button>`).join('')}</div>`}
const head=()=>`<div class="ph1"><button data-home aria-label="К темам" title="К темам">${ic('home')}</button><b>${CUR?CUR.name:'Свободная работа'}</b></div>`;
function theory(i){MODE='th';setHash(CUR.id);TI=i;WON=false;const t=CUR.th[i];$('#panel').innerHTML=head()+dots()+`<h2>Теория</h2><p>Прочитай и ответь на вопрос справа. Потом откроются задания.</p>`;
 const s=$('#sheet');s.hidden=false;s.innerHTML=`<article><h2>${t.h}</h2>${t.b}${t.src?`<p class="src">${t.src}</p>`:''}<div class="qz"><b>${t.q.t}</b><div>${t.q.o.map((o,k)=>`<button data-q="${k}">${esc(o)}</button>`).join('')}</div><p class="fb" role="status"></p></div></article>`;s.scrollTop=0;resetPC({})}
function task(i){MODE='task';setHash(CUR.id+'-'+(i+1));TI=i;HN=0;ASK={};WON=false;$('#sheet').hidden=true;resetPC(CUR.tasks[i].set||{});panel();emit('task_start',{module:CUR.id,task:i+1})}
function free(){MODE='free';CUR=null;TI=0;WON=false;document.body.className='work';$('#sheet').hidden=true;setHash('svobodno');
 resetPC({docs:{Школа:{'Сочинение.docx':{$:1,kb:22,text:'Как я провёл лето'},'Оценки.xlsx':{$:1,kb:12,text:'Математика  5\nРусский язык  4'}},'Список дел.txt':'1. Полить цветы\n2. Сделать уроки'},pics:{'Кот.jpg':pic('cat',240),'Горы.jpg':pic('mountain',800),'Робот.png':pic('robot',70,'#e4e0f7')},down:{'Посылка.zip':{$:1,has:{'Ракета.png':pic('rocket',210),'Письмо.txt':'Держи ракету!'}}},music:{'Песня.mp3':{$:1,kb:3900,text:'Песня'}},usb:{'Доклад.docx':{$:1,kb:64,text:'Доклад'}}});
 $('#panel').innerHTML=head()+`<h2>Делай что хочешь</h2><p>Заданий нет. Рисуй в Paint, меняй фон, создавай папки и ярлыки. Попробуй правую кнопку мыши везде.</p><ul class="keys">${[['Ctrl + C','копировать'],['Ctrl + X','вырезать'],['Ctrl + V','вставить'],['Ctrl + Z','отменить'],['Ctrl + A','выбрать всё'],['F2','переименовать'],['Delete','удалить']].map(k=>`<li><kbd>${k[0]}</kbd>${k[1]}</li>`).join('')}</ul><button class="sec" data-again>Начать заново</button>`}
const goalOK=(g,k)=>{if(g.ask)return !!ASK[k];try{return !!g.c(G)}catch(e){return false}};
function panel(){const t=CUR.tasks[TI];$('#panel').innerHTML=head()+dots()+`<h2>${t.t}</h2><p>${t.d}</p><ul class="goals">${t.g.map((g,k)=>g.ask?`<li data-g="${k}"><i></i><form data-ask="${k}"><label for="a${k}">${g.ask}</label><div><input id="a${k}" autocomplete="off" spellcheck="false" placeholder="${g.ph||'ответ'}"><button>Проверить</button></div><small role="status"></small></form></li>`:`<li data-g="${k}"><i></i><span>${g.t}</span></li>`).join('')}</ul><div id="win" role="status"></div><div class="bt"><button class="sec" data-hint>${ic('bulb')}Подсказка</button><button class="sec" data-again>${ic('refresh')}Начать заново</button></div><ol class="hints"></ol>`;marks()}
function marks(){if(MODE!=='task')return;const t=CUR.tasks[TI];let all=true;t.g.forEach((g,k)=>{const o=goalOK(g,k);if(!o)all=false;const li=$(`[data-g="${k}"]`);if(li&&li.classList.contains('ok')!==o){li.classList.toggle('ok',o);$('i',li).innerHTML=o?ic('ok',14):''}});
 if(all&&!WON){WON=true;const id=CUR.id+TI,first=!PR.done[id];PR.done[id]=1;save();const n=doneN(CUR),l=TI===CUR.tasks.length-1,fin=n===CUR.tasks.length;
  $('#win').innerHTML=`<div class="won"><b>${fin&&l?'Тема пройдена!':'Готово!'}</b>${starH(stars(CUR))}<button class="go" data-next>${l?'К темам':'Дальше'}${ic('next')}</button></div>`;$('.dots').outerHTML=dots();$('#win').scrollIntoView({block:'nearest'});
  emit('task_done',{module:CUR.id,task:TI+1,first,hints:HN,done:n,total:CUR.tasks.length,stars:stars(CUR)});if(fin)emit('module_done',{module:CUR.id,stars:3})}}
onChange=()=>{clearTimeout(marks.t);marks.t=setTimeout(marks,30)};
addEventListener('input',e=>{if(e.target.closest('.win.note,.win.word'))onChange()});
document.addEventListener('click',e=>{const t=e.target,b=s=>t.closest(s);let x;
 if(b('[data-home]')){setHash('');resetPC({});home()}else if(b('[data-free]'))free();
 else if(x=b('[data-cls]')){PR.cls=+x.dataset.cls;save();home();const y=$(`[data-cls="${PR.cls}"]`);if(y)y.focus()}
 else if(x=b('[data-mod]'))openMod(x.dataset.mod);else if(x=b('[data-th]'))theory(+x.dataset.th);else if(x=b('[data-ta]'))task(+x.dataset.ta);
 else if(x=b('[data-wipe]')){if(x.dataset.sure){PR={done:{},th:{},cls:PR.cls};save();home()}else{x.dataset.sure=1;x.textContent='Точно стереть?'}}
 else if(x=b('[data-q]')){const q=CUR.th[TI].q,ok=+x.dataset.q===q.ok;$$('[data-q]').forEach(z=>z.classList.remove('bad'));x.classList.add(ok?'good':'bad');$('#sheet .fb').innerHTML=ok?`Верно! <button class="go" data-thn>${TI<CUR.th.length-1?'Дальше':'К заданиям'}${ic('next')}</button>`:'Не то. Перечитай и попробуй ещё раз.';if(ok){$$('[data-q]').forEach(z=>z.disabled=true);$('[data-thn]').focus();$('[data-thn]').scrollIntoView({block:'nearest'})}}
 else if(b('[data-thn]')){if(TI<CUR.th.length-1)theory(TI+1);else{PR.th[CUR.id]=1;save();const f=CUR.tasks.findIndex((_,i)=>!PR.done[CUR.id+i]);task(f<0?0:f)}}
 else if(b('[data-again]'))MODE==='free'?free():task(TI);
 else if(b('[data-next]')){if(TI<CUR.tasks.length-1)task(TI+1);else{setHash('');resetPC({});home()}}
 else if(b('[data-hint]')){const h=CUR.tasks[TI].h;if(HN<h.length){$('.hints').insertAdjacentHTML('beforeend',`<li>${esc(h[HN++])}</li>`);$('.hints').lastChild.scrollIntoView({block:'nearest'})}if(HN>=h.length)b('[data-hint]').disabled=true}});
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target.closest('[data-ask]');if(!f)return;const k=+f.dataset.ask,g=CUR.tasks[TI].g[k],v=norm($('input',f).value).replace(/[.!]+$/,'');if(!v)return;const ok=g.a.some(a=>norm(a)===v);$('small',f).textContent=ok?'':'Пока не то. Проверь ещё раз.';if(ok){ASK[k]=1;$('input',f).readOnly=true;$('button',f).hidden=true}marks()});
function route(){const h=location.hash.slice(1);if(h==='svobodno')return free();const m=/^([a-z]+)(?:-(\d+))?$/.exec(h);if(m&&MODS.some(x=>x.id===m[1])){const n=m[2]?Math.min(+m[2],MODS.find(x=>x.id===m[1]).tasks.length)-1:null;return openMod(m[1],n!=null&&n>=0?n:null)}home()}
$$('[data-ic]').forEach(e=>e.outerHTML=ic(e.dataset.ic,18));newFS({});initShell();resetPC({});route();addEventListener('hashchange',route);
$('#fs').onclick=()=>{const d=document;d.fullscreenElement?d.exitFullscreen():d.documentElement.requestFullscreen&&d.documentElement.requestFullscreen().catch(()=>{})};
emit('ready',{modules:MODS.map(m=>({id:m.id,name:m.name,classes:m.cls,tasks:m.tasks.length}))});
