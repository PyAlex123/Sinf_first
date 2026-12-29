/* Оболочка: рабочий стол, окна, Проводник, Блокнот, меню, диалоги */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic=(k,s=20)=>`<svg class="ic" width="${s}" height="${s}" viewBox="0 0 ${ICO[k].w} ${ICO[k].w}" aria-hidden="true">${ICO[k].b}</svg>`;
let W=[],zTop=10,FOC='desk',CLIP=null,DK={id:'desk',kind:'desk',cwd:'desk',sel:new Set},REN=null,POWER='on',onChange=()=>{};
const scr=()=>$('#scr');
const deskAll=()=>[...DK.sel];
const cont=id=>id==='desk'?DK:W.find(w=>w.id===id);
const note=ev=>{LOG.add(ev);onChange()};
/* ---------- значки ---------- */
function icon(n){
 if(n.lnk){const t=get(n.lnk);return `<svg viewBox="0 0 48 48">${t&&!t.lnk?`<svg width="48" height="48">${icon(t)}</svg>`:SVG.file('#9aa5b1','?')}<rect x="1" y="29" width="18" height="18" rx="3" fill="#fff" stroke="#8d99a5"/><path d="M6 42c0-6 3-7 7-7m-3-4 4 4-4 4" fill="none" stroke="#005fb8" stroke-width="2.4"/></svg>`}
 if(n.id==='bin')return ST.bin.ch.length?SVG.binfull:SVG.bin;if(n.id==='pc')return SVG.pc;if(n.id==='c')return SVG.disk;if(n.id==='usb')return SVG.usb;
 if(n.dir){const g={desk:['desktop','#0e8fd8','#5cc3f5'],docs:['document','#4a78a8','#a5c4e4'],down:['download','#0a8a5a','#4fd09a'],pics:['image','#1273c8','#6cb8f5'],music:['music','#cc5a17','#ffa866'],video:['video','#7440b5','#bb90ee']}[n.id];return g?SVG.lib(g[1],g[2],ICO[g[0]].b):SVG.folder((n.ch||[]).length,'')}
 const e=extOf(n.name);if(e==='zip')return SVG.zip;
 if(n.png)return `<svg viewBox="0 0 48 48"><rect x="3" y="7" width="42" height="34" rx="2" fill="#fff" stroke="#b9c2cc"/><image x="5" y="9" width="38" height="30" preserveAspectRatio="xMidYMid slice" href="${n.png}"/></svg>`;
 if(n.img&&(e==='jpg'||e==='png'))return `<svg viewBox="0 0 48 48"><rect x="3" y="7" width="42" height="34" rx="2" fill="#fff" stroke="#b9c2cc"/><rect x="5" y="9" width="38" height="30" fill="${n.bg||'#cfe8f5'}"/><svg x="11" y="11" width="26" height="26" viewBox="0 0 32 32">${PIC[n.img]}</svg></svg>`;
 return SVG.file(TYPES[e]?TYPES[e][2]:'#9aa5b1',TYPES[e]?{docx:'W',doc:'W',rtf:'W',xlsx:'X',csv:'X',pptx:'P',jpg:'▲',png:'▲',bmp:'▲',pdf:'PDF',htm:'</>',mp3:'♪',mp4:'▶',txt:''}[e]:'?')}
/* ---------- список содержимого ---------- */
const vis=n=>SHOWHID||!n.hid;
function items(c){return items0(c).filter(vis)}
function items0(c){const d=get(c.cwd);if(!d)return[];
 if(c.kind==='desk')return PREF.noicons?[]:[get('pc'),get('bin'),...sortN(d.ch,c)];
 if(c.q){const q=norm(c.q),star=q.includes('*'),re=star&&new RegExp('^'+q.split('*').map(x=>x.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$'),r=[];
  const w=n=>(n.ch||[]).forEach(x=>{if(star?re.test(norm(x.name)):norm(x.name).includes(q))r.push(x);if(!isZip(x))w(x)});w(d);return r}
 return c.cwd==='pc'?d.ch:sortN(d.ch,c)}
function sortN(ch,c){const k=c.sort||'name',s=c.desc?-1:1,f={name:n=>norm(n.name),t:n=>n.t,type:n=>typeOf(n),size:n=>n.dir?-1:sizeOf(n)}[k];
 return [...ch].sort((a,b)=>(!!b.dir-!!a.dir)||s*(typeof f(a)==='string'?f(a).localeCompare(f(b),'ru',{numeric:true}):f(a)-f(b)))}
const dt=t=>{const d=new Date(t),z=x=>String(x).padStart(2,'0');return z(d.getDate())+'.'+z(d.getMonth()+1)+'.'+d.getFullYear()+' '+d.getHours()+':'+z(d.getMinutes())};
const isCut=id=>CLIP&&CLIP.cut&&CLIP.ids.includes(id);
function itemHTML(n,c,table){
 const drop=n.dir||isZip(n)?` data-drop="${n.id}"`:'',s=c.sel.has(n.id)?' on':'',cut=(isCut(n.id)?' cut':'')+(n.hid?' hid':'');
 const nm=REN&&REN.id===n.id&&REN.c===c.id?`<textarea class="ren" rows="1" spellcheck="false" aria-label="Новое имя">${esc(shown(n))}</textarea>`:`<span class="nm">${esc(shown(n))}</span>`;
 if(table)return `<div class="it row${s}${cut}" data-id="${n.id}"${drop}><span class="c1"><i class="pi">${icon(n)}</i>${nm}</span><span>${dt(n.t)}</span><span>${esc(typeOf(n))}</span><span class="r">${n.dir?'':kb(sizeOf(n))}</span>${c.q||c.cwd==='bin'?`<span class="pth">${esc(c.cwd==='bin'?n.fromPath||'':pathOf(P.get(n.id)))}</span>`:''}</div>`;
 return `<div class="it tile${s}${cut}" data-id="${n.id}"${drop}><i class="pi">${icon(n)}</i>${nm}</div>`}
/* ---------- отрисовка ---------- */
function refresh(){if(!$('#desk'))return;
 $('#desk').innerHTML=items(DK).map(n=>itemHTML(n,DK)).join('');layDesk();
 W.filter(w=>w.kind==='ex').forEach(drawEx);W.filter(w=>w.kind==='save').forEach(drawSave);W.filter(w=>w.kind==='tm').forEach(drawTM);drawBar();
 const r=$('textarea.ren');if(r&&document.activeElement!==r){r.focus();const n=get(REN.id),v=r.value,e=n.dir?'':extOf(v);r.setSelectionRange(0,SHOWEXT&&e?v.length-e.length-1:v.length);fit(r)}}
const fit=r=>{r.style.height='auto';r.style.height=r.scrollHeight+'px'};
const paintSel=c=>{const box=c.kind==='desk'?$('#desk'):$('.body',c.el);$$('.it',box).forEach(e=>e.classList.toggle('on',c.sel.has(e.dataset.id)));if(c.kind==='ex'){status(c);tools(c);details(c)}};
const winsOf=a=>W.filter(w=>!w.modal&&appOf(w)===a);
function drawBar(){const run=[...new Set(W.filter(w=>!w.modal).map(appOf))],all=[...PREF.pins,...run.filter(a=>!PREF.pins.includes(a))];
 $('#tasks').innerHTML=all.map(a=>{const l=winsOf(a),act=l.some(w=>!w.min&&FOC===w.id);return `<button class="tb${l.length?' run':''}${act?' act':''}${l.length>1?' many':''}" data-appb="${a}"${a==='ex'?' id="exb"':''} title="${esc(l.length?l.map(title).join(', '):APPS[a][0])}" aria-label="${esc(APPS[a][0])}"><i class="pi">${l.length===1&&a==='view'?wicon(l[0]):APPS[a][1]()}</i></button>`}).join('');
 const u=$('#eject');if(u)u.hidden=!ST.usbIn;const p=$('#port');if(p){p.classList.toggle('in',ST.usbIn);p.querySelector('span').textContent=ST.usbIn?'Флешка вставлена':'Вставить флешку'}}
const title=w=>w.kind==='ex'?(get(w.cwd)?w.cwd==='pc'?'Этот компьютер':shown(get(w.cwd)):'Проводник'):DOCS[w.kind]?(w.dirty?'*':'')+(get(w.file)?shown(get(w.file)):'Без имени')+' — '+APPS[w.kind][0]:(w.t||'')+(w.hung?' (Не отвечает)':'');
const wicon=w=>w.kind==='ex'?SVG.folder(1,''):APPS[w.kind]&&w.kind!=='view'?APPS[w.kind][1]():w.icon||SVG.file('#9aa5b1','');
/* ---------- окна ---------- */
function win(o){const s=scr().getBoundingClientRect(),n=W.length%5,small=s.width<720;
 const w={id:'w'+(uid++),x:Math.max(6,Math.min(110+n*34,s.width-(o.w||760)-8)),y:14+n*28,sel:new Set,hist:[],fwd:[],view:'icons',...o};w.w=Math.min(o.w||760,s.width-12);w.h=Math.min(o.h||440,s.height-48-24);if(small&&!o.modal)w.max=true;
 const el=document.createElement('section');el.className='win '+w.kind;el.dataset.w=w.id;el.setAttribute('role','dialog');w.el=el;
 el.innerHTML=`<header class="cap">${o.kind==='ex'?'<div class="tabs"></div>':'<i class="pi"></i><b></b>'}<span class="cb">${o.modal?'':`<button data-c="min" aria-label="Свернуть" title="Свернуть">${ic('min',16)}</button><button data-c="max" aria-label="Развернуть" title="Развернуть">${ic('max',16)}</button>`}<button data-c="x" class="x" aria-label="Закрыть" title="Закрыть">${ic('x',16)}</button></span></header><div class="in"></div>${o.modal?'':'<i class="rs" title="Изменить размер"></i>'}`;
 if(o.modal){const m=document.createElement('div');m.className='modal';m.append(el);scr().append(m);w.mask=m;w.x=Math.max(6,(s.width-w.w)/2);w.y=Math.max(6,(s.height-48-w.h)/2.4)}else scr().append(el);
 W.push(w);focusW(w);place(w);return w}
function place(w){const e=w.el;e.classList.toggle('max',!!w.max);e.hidden=!!w.min;e.classList.toggle('snapd',!!w.snap&&!w.max);Object.assign(e.style,w.max?{left:0,top:0,width:'100%',height:'calc(100% - 48px)'}:w.snap?{left:w.snap[0]*100+'%',top:`calc((100% - 48px)*${w.snap[1]})`,width:w.snap[2]*100+'%',height:`calc((100% - 48px)*${w.snap[3]})`}:{left:w.x+'px',top:w.y+'px',width:w.w+'px',height:w.auto?'auto':w.h+'px'});
 if(w.kind==='ex')drawTabs(w);else{$('.cap b',e).textContent=title(w);$('.cap .pi',e).innerHTML=wicon(w)}const m=$('[data-c=max]',e);if(m){m.innerHTML=ic(w.max?'rest':'max',16);m.title=w.max?'Восстановить':'Развернуть';m.setAttribute('aria-label',m.title)}}
function focusW(w){if(FOC!==w.id&&REN)endRen(true);FOC=w.id;(w.mask||w.el).style.zIndex=++zTop;$$('.win').forEach(e=>e.classList.toggle('foc',e===w.el));drawBar()}
function focusTop(){const v=W.filter(w=>!w.min).sort((a,b)=>(+(b.mask||b.el).style.zIndex)-(+(a.mask||a.el).style.zIndex))[0];if(v)focusW(v);else{FOC='desk';drawBar()}}
function shut(w){W=W.filter(x=>x!==w);(w.mask||w.el).remove();focusTop();note('close')}
async function closeW(w){if(w.hung){note('hungx');return say('Программа не отвечает','«'+w.t+'» зависла и не слышит команду «Закрыть». Поможет диспетчер задач: правая кнопка по «Пуску».')}if(DOCS[w.kind]&&w.dirty){focusW(w);const a=await ask({t:APPS[w.kind][0],m:'Сохранить изменения в файле «'+(get(w.file)?shown(get(w.file)):'Без имени')+'»?',b:['Сохранить','Не сохранять','Отмена']});if(a===2||a<0)return;if(a===0&&!await saveNote(w))return}shut(w)}
function capBtn(w,c){if(c==='x')return closeW(w);if(c==='min'){w.min=true;place(w);focusTop();note('min')}if(c==='max'){w.max=!w.max;w.snap=null;place(w);note(w.max?'max':'rest')}}
/* ---------- диалог с кнопками ---------- */
function ask(o){return new Promise(res=>{const m=document.createElement('div');m.className='modal';m.style.zIndex=99990;const last=document.activeElement;
 m.innerHTML=`<div class="dlg" role="alertdialog" aria-label="${esc(o.t)}"><header class="cap"><b>${esc(o.t)}</b><span class="cb"><button class="x" data-i="-1" aria-label="Закрыть">${ic('x',16)}</button></span></header><div class="dm">${o.html||`<p>${esc(o.m)}</p>`}</div><footer>${o.b.map((b,i)=>`<button data-i="${i}" class="${i?'':'pri'}">${esc(b)}</button>`).join('')}</footer></div>`;
 m.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b){if(+b.dataset.i===0&&o.ok&&o.ok(m)===false)return;m.remove();if(last&&last.isConnected)last.focus();res(+b.dataset.i)}});
 m.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){m.remove();res(-1)}});
 scr().append(m);o.init&&o.init(m);($('input:not([type=checkbox])',m)||$('.pri',m)).focus();m.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();$('.pri',m).click()}})})}
const say=(t,m)=>ask({t,m,b:['ОК']});
/* ---------- меню ---------- */
let MENU=null,MXY=[0,0],NEWAT=null;
function closeMenu(){$$('.menu').forEach(m=>m.remove());MENU=null}
function menu(x,y,list,parent,cls){if(!parent)closeMenu();const m=document.createElement('div');m.className='menu'+(cls?' '+cls:'')+(parent&&parent.classList.contains('old')?' old':'');m.setAttribute('role','menu');
 list=list.filter(Boolean);const b=(i,k)=>`<button role="menuitem" data-k="${k}"${i.dis?' disabled':''}${i.top?` title="${esc(i.t)}${i.k?' ('+i.k+')':''}"`:''}>${i.pi?`<i class="pi">${i.pi}</i>`:i.ic?ic(i.ic,i.top?20:16):`<i class="ck">${i.chk?'✓':''}</i>`}<span>${esc(i.t)}</span>${i.top?'':`<kbd>${i.sub?'›':esc(i.k||'')}</kbd>`}</button>`,tops=list.map((i,k)=>i.top?b(i,k):'').join('');
 m.innerHTML=(tops?`<div class="mt">${tops}</div><hr>`:'')+list.map((i,k)=>i==='-'?'<hr>':i.top?'':b(i,k)).join('');
 scr().append(m);MENU=m;const s=scr().getBoundingClientRect();let l=x-s.left,t=y-s.top;const w=m.offsetWidth,h=m.offsetHeight;
 if(l+w>s.width-4)l=Math.max(4,parent?parent.offsetLeft-w+4:s.width-w-4);if(t+h>s.height-4)t=Math.max(4,s.height-h-4);m.style.left=l+'px';m.style.top=t+'px';if(!parent)MXY=[l,t];
 let sub=null;const open=b=>{const i=list[+b.dataset.k];if(sub){sub.remove();sub=null}if(i&&i.sub&&!i.dis){const r=b.getBoundingClientRect();sub=menu(r.right-4,r.top-4,i.sub,m)}};
 m.addEventListener('pointerover',e=>{const b=e.target.closest('button');if(b&&e.pointerType==='mouse')open(b)});
 m.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const i=list[+b.dataset.k];if(i.sub){open(b);return}closeMenu();i.fn()});
 return m}
function bgMenu(c,x,y){const d=get(c.cwd),desk=c.kind==='desk';if(desk)NEWAT=x==null?null:cellAt(x,y);
 if(c.cwd==='bin')return[{t:'Очистить корзину',ic:'delete',dis:!ST.bin.ch.length,fn:emptyBin},{t:'Восстановить все',ic:'undo',dis:!ST.bin.ch.length,fn:()=>restore(ST.bin.ch.map(x=>x.id))}];
 const w=canWrite(c.cwd),pst={t:'Вставить',ic:'paste',k:'Ctrl+V',dis:!CLIP||!canPut(c.cwd),fn:()=>paste(c)},un={t:'Отменить',ic:'undo',k:'Ctrl+Z',dis:!undoS.length,fn:undo};
 return[{...pst,top:1},{...un,top:1},{t:'Вид',ic:'grid',sub:desk?deskView():viewMenu(c)},{t:'Сортировка',ic:'sort',sub:sortMenu(c)},{t:'Обновить',ic:'refresh',fn:()=>refresh()},'-',
  {t:'Создать',ic:'add',dis:!w,sub:newMenu(c)},'-',...(desk?[{t:'Параметры экрана',ic:'settings',fn:()=>settings('sys')},{t:'Персонализация',ic:'brush',fn:()=>settings('pers')}]:[{t:'Свойства',ic:'info',fn:()=>props(d)}]),{t:'Открыть в Терминале',ic:'code',dis:c.cwd==='pc',fn:()=>term(c.cwd)},'-',
  {t:'Показать дополнительные параметры',ic:'more',fn:()=>menu(x,y,[{t:'Обновить',fn:()=>refresh()},'-',pst,{t:'Вставить ярлык',dis:!CLIP||!w,fn:()=>pasteLnk(c)},un,'-',{t:'Создать',dis:!w,sub:newMenu(c)},'-',{t:'Свойства',fn:()=>props(d)}],null,'old')}]}
const deskView=()=>[['','Обычные значки'],['big','Крупные значки']].map(([k,t])=>({t,chk:(PREF.isize||'')===k,fn:()=>{PREF.isize=k;ST.pos={};savePref();refresh()}})).concat(['-',{t:'Упорядочить значки',fn:()=>{ST.pos={};refresh()}},{t:'Отображать значки рабочего стола',chk:!PREF.noicons,fn:()=>{PREF.noicons=PREF.noicons?0:1;refresh();note('icons:'+(PREF.noicons?0:1))}}]);
const newMenu=c=>[{t:'Папку',pi:SVG.folder(0,''),fn:()=>create(c,'dir')},{t:'Ярлык',pi:SVG.lnk,fn:()=>newLnk(c)},'-',...[['bmp','Точечный рисунок'],['docx','Документ Word'],['pptx','Презентация PowerPoint'],['txt','Текстовый документ'],['xlsx','Лист Excel'],['zip','Сжатая ZIP-папка']].map(([k,t])=>({t,pi:icon({name:'x.'+k}),fn:()=>create(c,k)}))];
const VIEWS=[['huge','Огромные значки'],['icons','Крупные значки'],['list','Список'],['table','Таблица'],['tiles','Плитка']];
const viewMenu=c=>[...VIEWS.map(([k,t])=>({t,chk:c.view===k,fn:()=>{c.view=k;drawEx(c);note('view:'+k)}})),'-',{t:'Область сведений',chk:c.det,fn:()=>{c.det=!c.det;drawEx(c);note('det')}},{t:'Показать',ic:'eye',sub:[{t:'Расширения имён файлов',chk:SHOWEXT,fn:()=>{SHOWEXT=!SHOWEXT;refresh();note('ext:'+(SHOWEXT?1:0))}},{t:'Скрытые элементы',chk:SHOWHID,fn:()=>{SHOWHID=!SHOWHID;refresh();note('hidden:'+(SHOWHID?1:0))}}]}];
const sortMenu=c=>[['name','Имя'],['t','Дата изменения'],['type','Тип'],['size','Размер']].map(([k,t])=>({t,chk:(c.sort||'name')===k,fn:()=>{c.desc=(c.sort||'name')===k?!c.desc:k==='size';c.sort=k;if(c.kind==='desk')ST.pos={};refresh();note('sort:'+k)}}));
function itMenu(c){const ids=[...c.sel],n=get(ids[0]),one=ids.length===1,sysm=ids.some(i=>get(i).sys);if(!n)return[];
 if(n.id==='bin')return[{t:'Открыть',ic:'open',fn:()=>openN(n,c)},{t:'Очистить корзину',ic:'delete',dis:!ST.bin.ch.length,fn:emptyBin}];
 if(c.cwd==='bin')return[{t:'Восстановить',ic:'undo',fn:()=>restore(ids)},{t:'Удалить навсегда',ic:'delete',fn:()=>killForever(ids)},'-',one&&{t:'Свойства',ic:'info',fn:()=>props(n)}];

 const w=canWrite(P.get(n.id)||'pc')&&!sysm,ex=c.kind==='ex',e=n.dir?'':extOf(n.name),W1={rn:{t:'Переименовать',ic:'rename',k:'F2',dis:!w||!one,fn:()=>startRen(c)},cut:{t:'Вырезать',ic:'cut',k:'Ctrl+X',dis:!w,fn:()=>clip(c,true)},cp:{t:'Копировать',ic:'copy',k:'Ctrl+C',dis:sysm,fn:()=>clip(c,false)},del:{t:'Удалить',ic:'delete',k:'Delete',dis:!w,fn:()=>del(ids)},op:{t:'Открыть',ic:'open',k:'Enter',fn:()=>openN(n,c)},pr:one&&{t:'Свойства',ic:'info',k:'Alt+Enter',fn:()=>props(n)},ps:one&&n.dir&&{t:'Вставить',ic:'paste',k:'Ctrl+V',dis:!CLIP||!canWrite(n.id),fn:()=>paste({cwd:n.id,sel:new Set})}},qa=n.dir&&one&&!['pc','c','usb','desk','docs','down','pics','music','video'].includes(n.id);
 const withs={txt:['note','word'],docx:['word'],rtf:['word'],jpg:['view','paint'],png:['view','paint'],bmp:['paint','view']}[e];
 return[...['cut','cp','rn','del'].map(k=>({...W1[k],top:1})),W1.op,one&&withs&&{t:'Открыть с помощью',ic:'openwith',sub:withs.map(a=>({t:a==='view'?'Фотографии':APPS[a][0],pi:a==='view'?SVG.photos:APPS[a][1](),fn:()=>{note('with:'+a);a==='view'?viewer(n):docWin(a,n)}}))},one&&n.dir&&{t:'Открыть в новой вкладке',ic:'tab',fn:()=>ex?newTab(c,n.id):newEx(n.id)},one&&n.dir&&{t:'Открыть в новом окне',ic:'newwin',fn:()=>newEx(n.id)},c.q&&{t:'Расположение файла',ic:'folder',fn:()=>{const p=P.get(n.id);c.q='';go(c,p);c.sel=new Set([n.id]);paintSel(c)}},n.id==='usb'&&{t:'Извлечь',ic:'usb',fn:eject},'-',W1.ps,
  qa&&{t:ST.qa.includes(n.id)?'Открепить от панели быстрого доступа':'Закрепить на панели быстрого доступа',ic:'pin',fn:()=>pinQA(n.id)},
  !n.lnk&&{t:'Сжать в ZIP-файл',ic:'zip',dis:!w,fn:()=>zip(c)},one&&isZip(n)&&{t:'Извлечь все…',ic:'zip',dis:!w,fn:()=>unzip(c,n)},one&&n.id!=='pc'&&{t:'Копировать как путь',ic:'link',fn:()=>copyPath(n)},W1.pr,'-',
  {t:'Показать дополнительные параметры',ic:'more',fn:()=>{const s=scr().getBoundingClientRect();menu(s.left+MXY[0],s.top+MXY[1],[W1.op,'-',{t:'Отправить',dis:sysm,sub:[{t:'Рабочий стол (создать ярлык)',ic:'desktop',fn:()=>mkLnk(ids,'desk',1)},{t:'Документы',ic:'document',fn:()=>put(ids,'docs',true)},ST.usbIn&&{t:'USB-накопитель (E:)',ic:'usb',fn:()=>put(ids,'usb',true)}]},'-',W1.cut,W1.cp,W1.ps,'-',{t:'Создать ярлык',dis:!w,fn:()=>mkLnk(ids,P.get(n.id))},W1.del,W1.rn,'-',W1.pr],null,'old')}}]}
/* ---------- действия с файлами ---------- */
function done(ev){index();W.slice().forEach(w=>{if(w.kind==='ex'&&!get(w.cwd)){w.cwd='pc';w.hist=[];w.fwd=[]}if(w.kind!=='desk'&&w.sel)w.sel=new Set([...w.sel].filter(i=>get(i)))});DK.sel=new Set([...DK.sel].filter(i=>get(i)));refresh();W.forEach(w=>place(w));note(ev)}
function undo(){if(!undoS.length)return;ST=JSON.parse(undoS.pop());REN=null;done('undo')}
const NEWN={dir:'Новая папка',txt:'Новый текстовый документ.txt',docx:'Новый документ Word.docx',xlsx:'Новый лист Excel.xlsx',pptx:'Новая презентация.pptx',bmp:'Новый точечный рисунок.bmp',zip:'Новая ZIP-папка.zip'};
function create(c,k){const d=get(c.cwd);if(!canWrite(d.id))return;snap();const n={id:'n'+(uid++),name:uniq(d,NEWN[k],k!=='dir'),t:now()};if(k==='dir'){n.dir=1;n.ch=[]}else if(k==='zip'){n.ch=[];n.zipSize=22}else n.text='';addNew(c,d,n);done('new:'+k)}
function addNew(c,d,n){d.ch.push(n);if(c.kind==='desk'&&NEWAT)ST.pos[n.id]=freeCell(NEWAT);NEWAT=null;index();c.q='';c.sel=new Set([n.id]);REN={id:n.id,c:c.id}}
/* ярлыки, путь, быстрый доступ */
function mkLnk(ids,to,quiet){const d=get(to);snap();ids.forEach(i=>{const t=get(i);d.ch.push({id:'n'+(uid++),name:uniq(d,shown(t)+' — ярлык'),lnk:t.lnk||t.id,t:now()})});done('lnk')}
function pasteLnk(c){if(CLIP)mkLnk(CLIP.ids.filter(get),c.cwd)}
function newLnk(c){const at=NEWAT;ask({t:'Создать ярлык',b:['Готово','Отмена'],html:`<p>Для какого файла или папки нужен ярлык?</p><label class="fl">Расположение объекта<input class="lp" spellcheck="false" placeholder="C:\\Пользователи\\${USER}\\…"></label>${CLIPT?'<button class="lk" data-pp>Вставить скопированный путь</button>':''}<p class="se" role="alert"></p>`,init:m=>{const b=$('[data-pp]',m);if(b)b.onclick=()=>{$('.lp',m).value=CLIPT}},ok:m=>{const n=byPath($('.lp',m).value.replace(/"/g,''));if(!n){$('.se',m).textContent='Такого файла или папки нет. Проверь путь.';return false}snap();const d=get(c.cwd),x={id:'n'+(uid++),name:uniq(d,shown(n)+' — ярлык'),lnk:n.lnk||n.id,t:now()};NEWAT=at;addNew(c,d,x);REN=null;done('lnk')}})}
let CLIPT='';function copyPath(n){CLIPT='"'+pathOf(n.id)+'"';try{navigator.clipboard.writeText(CLIPT).catch(()=>{})}catch(e){}toast('Путь скопирован: '+CLIPT);note('path:'+norm(n.name))}
function pinQA(id){ST.qa=ST.qa.includes(id)?ST.qa.filter(x=>x!==id):[...ST.qa,id];refresh();note('qa:'+norm(get(id)?get(id).name:''))}
/* места значков на рабочем столе */
const cell=()=>PREF.isize==='big'?[124,128]:[98,102];
const cellAt=(x,y)=>{const r=$('#desk').getBoundingClientRect(),[a,b]=cell();return[Math.max(0,Math.floor((x-r.left-8)/a)),Math.max(0,Math.floor((y-r.top-8)/b))]};
const busyC=(p,not=[])=>Object.entries(ST.pos).some(([k,v])=>!not.includes(k)&&v[0]===p[0]&&v[1]===p[1]&&(k==='pc'||k==='bin'||P.get(k)==='desk'));
const rowsC=()=>Math.max(2,Math.floor(($('#desk').clientHeight-10)/cell()[1])),colsC=()=>Math.max(2,Math.floor(($('#desk').clientWidth-10)/cell()[0]));
function freeCell(p,not){let[c,r]=p;const R=rowsC(),C=colsC();c=Math.min(c,C-1);r=Math.min(r,R-1);for(let i=0;i<R*C&&busyC([c,r],not);i++){if(++r>=R){r=0;c=(c+1)%C}}return[c,r]}
function layDesk(){const D=$('#desk'),[a,b]=cell(),R=rowsC(),C=colsC();if(!D.clientHeight)return;D.className=PREF.isize||'';$$('.it',D).forEach(e=>{const i=e.dataset.id;let p=ST.pos[i];if(!p||p[1]>=R||p[0]>=C){delete ST.pos[i];p=ST.pos[i]=freeCell([0,0])}e.style.left=8+p[0]*a+'px';e.style.top=8+p[1]*b+'px'})}
function startRen(c){const id=[...c.sel][0],n=get(id);if(!n||n.sys||!canWrite(P.get(id)))return;REN={id,c:c.id};refresh()}
let renBusy=false;
async function endRen(ok){if(!REN||renBusy)return;const r=$('textarea.ren'),n=get(REN.id);if(!r||!n){REN=null;return}
 let v=r.value.replace(/\n/g,'').trim().replace(/\.+$/,'');if(!ok||!v||v===shown(n)){REN=null;refresh();note('ren');return}
 renBusy=true;const back=async(t,m)=>{await say(t,m);renBusy=false;REN=null;refresh()};
 if(/[\\/:*?"<>|]/.test(v)){note('badname');return back('Переименование','Имя не должно содержать знаков: \\ / : * ? " < > |')}
 const old=extOf(n.name);if(!n.dir&&!SHOWEXT&&TYPES[old])v+='.'+old;
 const d=par(n.id);if(d.ch.some(x=>x!==n&&norm(x.name)===norm(v)))return back('Переименование','В этой папке уже есть «'+v+'». Выберите другое имя.');
 if(!n.dir&&SHOWEXT&&extOf(v)!==old&&old){const a=await ask({t:'Переименование',m:'Если изменить расширение, файл может перестать открываться. Всё равно изменить?',b:['Да','Нет']});if(a!==0){renBusy=false;REN=null;refresh();return}}
 snap();n.name=v;n.t=now();renBusy=false;REN=null;done('ren')}
function clip(c,cut){const ids=[...c.sel].filter(i=>get(i)&&!get(i).sys);if(!ids.length||c.cwd==='bin')return;CLIP={ids,cut};refresh();note(cut?'cut':'copy')}
async function paste(c){if(!CLIP)return;const cl=CLIP;await put(cl.ids,c.cwd,!cl.cut,c);if(cl.cut)CLIP=null;refresh();note('paste')}
async function put(ids,to,copy,c){const d=get(to);ids=ids.filter(i=>get(i)&&!get(i).sys);if(!ids.length)return;if(!canPut(to)){await say('Проводник','Сюда нельзя положить файлы. Выбери обычную папку.');return}
 if(isZip(d)){snap();ids.forEach(i=>{const x=clone(get(i));d.ch=d.ch.filter(y=>norm(y.name)!==norm(x.name));d.ch.push(x)});d.zipSize=zipBytes(d.ch);done('zipadd');return}
 snap();const put=[];for(const id of ids){const n=get(id);if(n.dir&&inside(to,id)){await say('Проводник','Папку нельзя положить саму в себя.');continue}
  if(P.get(id)===to){if(!copy)continue;const x=clone(n),e=n.dir?'':extOf(n.name);x.name=uniq(d,(e?baseOf(n):n.name)+' — копия'+(e?'.'+e:''),!n.dir);d.ch.push(x);put.push(x.id);continue}
  let nm=n.name;const same=d.ch.find(x=>norm(x.name)===norm(nm));
  if(same){const a=await ask({t:'Замена или пропуск файлов',m:'В папке «'+shown(d)+'» уже есть «'+shown(n)+'».',b:['Заменить','Пропустить','Сохранить оба']});if(a===1||a<0)continue;if(a===2)nm=uniq(d,nm,!n.dir);else d.ch=d.ch.filter(x=>x!==same)}
  const x=copy?clone(n):n;if(!copy)detach(id);x.name=nm;if(copy)x.t=n.t;d.ch.push(x);put.push(x.id);index()}
 index();if(c&&c.sel&&c.cwd===to)c.sel=new Set(put);done(copy?'copied':'moved')}
async function del(ids,force){ids=ids.filter(i=>get(i)&&!get(i).sys);if(!ids.length)return;if(!ids.every(i=>canWrite(P.get(i))))return;
 const usb=ids.some(i=>drv(i)==='usb');if(usb||force){const a=await ask({t:'Удалить '+(ids.length>1?'несколько элементов':'«'+shown(get(ids[0]))+'»'),m:usb?'Файлы с флешки удаляются сразу и навсегда, мимо корзины. Удалить?':'Удалить навсегда, мимо корзины?',b:['Да','Нет']});if(a!==0)return}
 snap();for(const id of ids){const n=get(id);if(!usb&&!force){n.from=P.get(id);n.fromPath=pathOf(n.from);n.delT=now()}detach(id);if(!usb&&!force)ST.bin.ch.push(n)}
 if(CLIP&&CLIP.ids.some(i=>ids.includes(i)))CLIP=null;done(usb?'delusb':'del')}
function restore(ids){snap();for(const id of ids){const n=get(id);detach(id);const d=get(n.from)&&!inside(n.from,'bin')?get(n.from):get('desk');n.name=uniq(d,n.name,!n.dir);delete n.from;delete n.fromPath;d.ch.push(n)}done('restore')}
async function emptyBin(){const k=ST.bin.ch.length;if(!k)return;const a=await ask({t:'Очистить корзину',m:'Удалить навсегда элементов: '+k+'? Вернуть их будет нельзя.',b:['Да','Нет']});if(a!==0)return;ST.bin.ch=[];undoS=[];done('empty')}
async function killForever(ids){const a=await ask({t:'Удаление',m:'Удалить навсегда? Вернуть будет нельзя.',b:['Да','Нет']});if(a!==0)return;ids.forEach(detach);undoS=[];done('kill')}
function zip(c){const ids=[...c.sel],d=par(ids[0]);if(!canWrite(d.id))return;snap();const src=ids.map(get),ch=src.map(clone);const n={id:'n'+(uid++),name:uniq(d,baseOf(src[0])+'.zip',true),t:now(),ch,zipSize:zipBytes(ch)};d.ch.push(n);index();c.sel=new Set([n.id]);REN={id:n.id,c:c.id};done('zip')}
async function unzip(c,n){const d=par(n.id);const a=await ask({t:'Извлечение ZIP-папки',m:'Файлы будут извлечены в новую папку «'+baseOf(n)+'» рядом с архивом.',b:['Извлечь','Отмена']});if(a!==0)return;snap();const f={id:'n'+(uid++),dir:1,name:uniq(d,baseOf(n)),t:now(),ch:(n.ch||[]).map(clone)};d.ch.push(f);index();c.sel=new Set([f.id]);done('unzip')}
function props(n){if(!n)return;const f=n.dir?[0,0]:null;if(f){const w=x=>(x.ch||[]).forEach(c=>{if(c.dir){f[1]++;w(c)}else f[0]++});w(n)}
 const b=sizeOf(n),e=n.lnk?'':extOf(n.name),can=!n.sys&&canWrite(P.get(n.id)||'pc');ask({t:'Свойства: '+shown(n),b:can?['ОК','Отмена']:['ОК'],html:`<div class="ptab"><b>Общие</b></div><div class="pr"><i class="pi">${icon(n)}</i><b>${esc(shown(n))}</b></div><dl><dt>Тип</dt><dd>${esc(typeOf(n))}${!n.dir&&e?' (.'+e+')':''}</dd>${n.lnk?`<dt>Объект</dt><dd>${esc(get(n.lnk)?pathOf(n.lnk):'не найден')}</dd>`:n.dir||!TYPES[e]?'':`<dt>Приложение</dt><dd>${TYPES[e][1]}</dd>`}<dt>Расположение</dt><dd>${esc(n.fromPath||(P.get(n.id)?pathOf(P.get(n.id)):'—'))}</dd><dt>Размер</dt><dd>${b<1024?b+' байт':(b>=1048576?(b/1048576).toFixed(2).replace('.',',')+' МБ':kb(b))+' ('+b.toLocaleString('ru-RU')+' байт)'}</dd>${f?`<dt>Содержит</dt><dd>Файлов: ${f[0]}, папок: ${f[1]}</dd>`:''}<dt>Изменён</dt><dd>${dt(n.t)}</dd>${can?`<dt>Атрибуты</dt><dd><label><input type="checkbox" class="ph"${n.hid?' checked':''}> Скрытый</label></dd>`:''}</dl>`,ok:m=>{const h=$('.ph[type=checkbox]',m);if(h&&h.checked!==!!n.hid){snap();if(h.checked)n.hid=1;else delete n.hid;done('attr')}}});note('props:'+norm(n.name))}
function plug(){if(ST.usbIn)return say('USB','Сначала извлеки флешку безопасно: значок флешки справа на панели задач.');ST.usbIn=true;done('plug');const w=newEx('usb');toast('Подключён USB-накопитель (E:)');return w}
function eject(){ST.usbIn=false;W.slice().forEach(w=>{if(w.kind==='ex'&&drvSafe(w.cwd)==='usb')shut(w);else if(DOCS[w.kind]&&w.file&&drvSafe(w.file)==='usb')w.file=null});if(CLIP&&CLIP.ids.some(i=>drvSafe(i)==='usb'))CLIP=null;undoS=[];done('eject');toast('Флешку можно вынимать: устройство извлечено')}
const drvSafe=id=>get(id)?drv(id):'usb';
let toastT;function toast(m){const t=$('#toast');t.innerHTML='<b>Учебная Windows</b>'+esc(m);t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,3800)}
/* ---------- открыть ---------- */
function openN(n,c){if(!n)return;if(c&&c.cwd==='bin'&&n.id!=='bin')return props(n);
 if(n.dir||isZip(n)){if(c&&c.kind==='ex')go(c,n.id);else newEx(n.id);note('open:'+norm(n.name));return}
 if(n.lnk){const t=get(n.lnk);if(!t||inside(t.id,'bin')&&t.id!=='bin'){note('broken');return say('Проблема с ярлыком','Объект, на который ссылается ярлык «'+n.name+'», удалён или перемещён в корзину. Сам ярлык файла не хранит.')}note('viaLnk:'+norm(t.name));return openN(t,c&&c.kind==='ex'?c:null)}
 const e=extOf(n.name);if(!TYPES[e]){note('unknown');return say('Как открыть этот файл?','Windows не знает, какой программой открыть «'+n.name+'»: у файла нет знакомого расширения.')}
 note('open:'+norm(n.name));
 if(e==='txt')return docWin('note',n);if(e==='bmp')return docWin('paint',n);if((e==='docx'||e==='doc'||e==='rtf')&&!n.img&&!n.png)return docWin('word',n);viewer(n)}
/* ---------- Проводник ---------- */
const TF=['cwd','hist','fwd','view','sort','desc','q','sel'];const packT=w=>Object.fromEntries(TF.map(k=>[k,w[k]]));
function newEx(id='pc'){const w=win({kind:'ex',cwd:id,h:460});w.tabs=[packT(w)];w.ti=0;$('.in',w.el).innerHTML=`<nav class="ad"></nav><div class="tl"></div><div class="mid"><aside class="nav"></aside><div class="body" tabindex="-1"></div><aside class="det" hidden></aside></div><footer class="st"></footer>`;drawEx(w);place(w);note('ex');note('at:'+id);return w}
function setTab(w,i){w.tabs[w.ti]=packT(w);w.ti=i;Object.assign(w,w.tabs[i]);if(!get(w.cwd)){w.cwd='pc';w.hist=[];w.fwd=[]}w.edit=false;drawEx(w);place(w);drawBar();note('at:'+w.cwd)}
function newTab(w,id='pc'){w.tabs[w.ti]=packT(w);w.tabs.push({cwd:id,hist:[],fwd:[],view:'icons',sort:undefined,desc:undefined,q:'',sel:new Set});note('tab');setTab(w,w.tabs.length-1)}
function shutTab(w,i){if(w.tabs.length<2)return closeW(w);w.tabs[w.ti]=packT(w);w.tabs.splice(i,1);const k=w.ti>i||w.ti>=w.tabs.length?w.ti-1:w.ti;w.ti=k;Object.assign(w,w.tabs[k]);setTab(w,k)}
function drawTabs(w){const t=$('.tabs',w.el);if(!t||!w.tabs)return;w.tabs[w.ti]=packT(w);t.innerHTML=w.tabs.map((x,i)=>{const n=get(x.cwd)||get('pc');return `<div class="tabx${i===w.ti?' on':''}" data-tab="${i}" title="${esc(shown(n))}"><i class="pi">${icon(n)}</i><span>${esc(shown(n))}</span><button data-tx="${i}" aria-label="Закрыть вкладку" title="Закрыть вкладку">${ic('x',12)}</button></div>`}).join('')+`<button class="tadd" data-tadd aria-label="Новая вкладка" title="Новая вкладка">${ic('plus',16)}</button>`}
function go(w,id,how){if(!get(id))return;if(!how){w.hist.push(w.cwd);w.fwd=[]}w.cwd=id;w.q='';w.edit=false;w.sel=new Set;drawEx(w);place(w);drawBar();note('at:'+id)}
const openT=new Set(['pc','c','users','home']);
function navTree(w){const q=['desk','down','docs','pics','music','video',...ST.qa.filter(i=>get(i)&&!inside(i,'bin'))].map(id=>row(get(id),0,w,0,1)).join('');
 const t=(n,l)=>{const sub=(n.ch||[]).filter(x=>x.dir&&vis(x)),o=openT.has(n.id);return row(n,l,w,sub.length?(o?'d':'r'):'')+(o?sub.map(x=>t(x,l+1)).join(''):'')};return q+'<hr>'+t(get('pc'),0)+'<hr>'+row(get('bin'),0,w)}
const row=(n,l,w,a,pin)=>`<div class="nv${w.cwd===n.id?' on':''}" data-nav="${n.id}" data-drop="${n.id}" style="padding-left:${4+l*13}px"><button class="tw" data-tw="${n.id}" ${a?'':'disabled'} aria-label="Развернуть или свернуть">${a?ic(a==='d'?'down':'right',12):''}</button><i class="pi">${icon(n)}</i><span>${esc(shown(n))}</span>${pin?ic('pin',12):''}</div>`;
function drawEx(w){const e=w.el,d=get(w.cwd),c=chain(w.cwd);if(!d)return;
 const typing=document.activeElement&&e.contains(document.activeElement)&&document.activeElement.matches('.q');
 $('.ad',e).innerHTML=`<button data-a="back" ${w.hist.length?'':'disabled'} title="Назад" aria-label="Назад">${ic('back')}</button><button data-a="fwd" ${w.fwd.length?'':'disabled'} title="Вперёд" aria-label="Вперёд">${ic('fwd')}</button><button data-a="up" ${P.get(w.cwd)?'':'disabled'} title="Вверх, в папку выше" aria-label="Вверх">${ic('up')}</button>${w.edit?`<input class="pathin" aria-label="Адрес" spellcheck="false">`:`<div class="crumbs" title="Щёлкни пустое место, чтобы увидеть путь">${c.map((n,i)=>i&&c.length>5&&i<c.length-3?(i===1?`<button data-cr="${c[c.length-4].id}" title="${esc(pathOf(c[c.length-4].id))}">…</button><i>›</i>`:''):`<button data-cr="${n.id}" title="${esc(shown(n))}">${n.id==='pc'?`<span class="pi">${SVG.pc}</span>`:esc(n.drive?shown(n):n.name)}</button><i>›</i>`).join('')}<span class="gap"></span></div>`}<label class="sr">${ic('search',16)}<input class="q" placeholder="Поиск: ${esc(shown(d))}" aria-label="Поиск в папке"></label>`;
 $('.q',e).value=w.q||'';if(typing){const q=$('.q',e);q.focus();q.setSelectionRange(q.value.length,q.value.length)}
 if(w.edit){const i=$('.pathin',e);i.value=w.cwd==='pc'?'':pathOf(w.cwd);i.focus();i.select()}
 tools(w);$('.nav',e).innerHTML=navTree(w);
 const b=$('.body',e),L=items(w),tab=w.view==='table'||!!w.q||w.cwd==='bin';b.dataset.drop=w.cwd;
 b.innerHTML=(tab?`<div class="hd row${w.q||w.cwd==='bin'?' p5':''}"><span data-s="name">Имя</span><span data-s="t">Изменён</span><span data-s="type">Тип</span><span data-s="size">Размер</span>${w.q||w.cwd==='bin'?'<span>Где лежит</span>':''}</div>`:'')+`<div class="${tab?'tab':'grid v-'+w.view}${w.q||w.cwd==='bin'?' p5':''}">${L.map(n=>itemHTML(n,w,tab)).join('')}</div>`+(L.length?'':`<p class="emp">${w.q?'Ничего не найдено':w.cwd==='bin'?'Корзина пуста':'Эта папка пуста'}</p>`);
 status(w);details(w)}
function details(w){const d=$('.det',w.el);d.hidden=!w.det;if(!w.det)return;const s=[...w.sel].map(get).filter(Boolean),n=s.length===1?s[0]:s.length?null:get(w.cwd);d.innerHTML=n?`<i class="pi">${icon(n)}</i><b>${esc(shown(n))}</b><p>${esc(typeOf(n))}</p>${n.id==='pc'?'':`<dl><dt>Размер</dt><dd>${kb(sizeOf(n))}</dd><dt>Изменён</dt><dd>${dt(n.t)}</dd><dt>Где лежит</dt><dd>${esc(P.get(n.id)?pathOf(P.get(n.id)):'')}</dd></dl>`}`:`<b>Выбрано: ${s.length}</b>`}
function tools(w){const h=w.sel.size,ok=canWrite(w.cwd)&&![...w.sel].some(i=>get(i)&&get(i).sys),b=(a,i,t,d)=>`<button data-a="${a}" ${d?'disabled':''} title="${t}" aria-label="${t}">${ic(i)}</button>`,el=$('.tl',w.el);
 if(w.cwd==='bin'){el.innerHTML=`<button class="tx" data-a="empty" ${ST.bin.ch.length?'':'disabled'}>${ic('delete')}Очистить корзину</button><button class="tx" data-a="rest" ${h?'':'disabled'}>${ic('undo')}Восстановить</button>`;return}
 el.innerHTML=`<button class="tx" data-a="new" ${canWrite(w.cwd)?'':'disabled'}>${ic('add')}Создать${ic('down',12)}</button>`+b('cut','cut','Вырезать (Ctrl+X)',!h||!ok)+b('copy','copy','Копировать (Ctrl+C)',!h||!ok)+b('paste','paste','Вставить (Ctrl+V)',!CLIP||!canPut(w.cwd))+b('ren','rename','Переименовать (F2)',h!==1||!ok)+b('del','delete','Удалить (Delete)',!h||!ok)+`<button class="tx" data-a="sort">${ic('sort')}<em>Сортировать</em>${ic('down',12)}</button><button class="tx" data-a="view">${ic('grid')}<em>Просмотреть</em>${ic('down',12)}</button><button data-a="more" title="Ещё" aria-label="Ещё">${ic('more')}</button><button class="tx dt${w.det?' on':''}" data-a="det">${ic('panel')}<em>Сведения</em></button>`}
function status(w){const s=[...w.sel].map(get).filter(Boolean),b=s.filter(n=>!n.dir).reduce((a,n)=>a+sizeOf(n),0);$('.st',w.el).textContent='Элементов: '+items(w).length+(s.length?'   |   Выбрано: '+s.length+(b?'   |   '+kb(b):''):'')}
/* ---------- Блокнот ---------- */
const DOCS={note:['txt','Текстовые документы (*.txt)'],word:['docx','Документ Word (*.docx)'],paint:['png','Рисунок PNG (*.png)']};
const notepad=n=>docWin('note',n);
function docWin(k,n){const w=win({kind:k,file:n?n.id:null,...{note:{w:560,h:360},word:{w:680,h:460},paint:{w:720,h:470}}[k]});
 if(k==='note'){$('.in',w.el).innerHTML=`<nav class="nm2"><button data-nf>Файл</button><button data-ns title="Ctrl+S">Сохранить</button></nav><textarea spellcheck="false" aria-label="Текст"></textarea><footer class="st"></footer>`;const t=$('textarea',w.el),c=()=>$('.st',w.el).textContent='Символов: '+t.value.length+'   |   Windows (CRLF)   |   UTF-8';t.value=n?fakeText(n):'';c();t.focus();t.addEventListener('input',()=>{c();dirty(w)});w.val=()=>({text:t.value})}
 else if(k==='word')wordUI(w,n);else paintUI(w,n);note(k);return w}
const dirty=w=>{if(!w.dirty){w.dirty=true;place(w);drawBar()}};
async function saveNote(w,as){const v=w.val(),n=get(w.file),[ext,lab]=DOCS[w.kind];if(n&&!as){if(drv(n.id)==='bin'){await say(APPS[w.kind][0],'Файл лежит в корзине. Сначала восстанови его.');return false}snap();if(v.png||!n.img){Object.assign(n,v);if(v.png)delete n.img;delete n.size}n.t=now();w.dirty=false;done('save');place(w);return true}
 const r=await saveDlg(n?shown(n):'',ext,lab);if(!r)return false;const d=get(r.dir);let nm=r.name;if(!(r.all&&extOf(nm))&&extOf(nm)!==ext)nm+='.'+ext;
 const s=d.ch.find(x=>norm(x.name)===norm(nm));if(s&&s.dir){await say('Сохранение','Папка с таким именем уже есть.');return false}if(s){const a=await ask({t:'Подтвердить сохранение',m:'«'+nm+'» уже есть. Заменить?',b:['Да','Нет']});if(a!==0)return false}
 snap();if(s){Object.assign(s,v);delete s.size;s.t=now();w.file=s.id}else{const x={id:'n'+(uid++),name:nm,...v,t:now()};d.ch.push(x);w.file=x.id}w.dirty=false;done('saveas');place(w);focusW(w);return true}
function saveDlg(name,ext='txt',lab=''){return new Promise(res=>{const w=win({kind:'save',modal:1,cwd:'docs',w:600,h:390,t:'Сохранение как',icon:SVG.file('#9aa5b1',''),ext});w.res=v=>{shut(w);res(v)};
 $('.in',w.el).innerHTML=`<div class="sp"><span></span><button data-sn>${ic('folderadd')}Новая папка</button></div><div class="mid"><aside class="nav"></aside><div class="sl"></div></div><div class="sf"><label>Имя файла<input class="fn" spellcheck="false"></label><label>Тип файла<select><option>${lab}</option><option>Все файлы (*.*)</option></select></label><p class="se" role="alert"></p><button class="pri" data-sok>Сохранить</button><button data-sx>Отмена</button></div>`;
 $('.fn',w.el).value=name||'';drawSave(w);const i=$('.fn',w.el);i.focus();i.select();
 const ok=()=>{const v=i.value.trim();const er=!v?'Напиши имя файла.':/[\\/:*?"<>|]/.test(v)?'В имени нельзя: \\ / : * ? " < > |':!canWrite(w.cwd)?'Выбери папку, куда можно сохранить.':'';$('.se',w.el).textContent=er;if(/[\\/:*?"<>|]/.test(v))note('badname');if(!er)w.res({dir:w.cwd,name:v,all:$('select',w.el).selectedIndex===1})};
 w.el.addEventListener('click',e=>{const t=e.target;if(t.closest('[data-sok]'))ok();else if(t.closest('[data-sx]'))w.res(null);else if(t.closest('[data-nav]')){w.cwd=t.closest('[data-nav]').dataset.nav;drawSave(w)}else if(t.closest('[data-sd]')){w.cwd=t.closest('[data-sd]').dataset.sd;drawSave(w)}
  else if(t.closest('[data-sn]')){if(!canWrite(w.cwd))return;w.newf=true;drawSave(w)}});
 w.el.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();if(e.target.matches('.nf')){mkf()}else if(e.target.matches('.fn'))ok()}if(e.key==='Escape')w.res(null)});
 const mkf=()=>{const v=$('.nf',w.el).value.trim();w.newf=false;if(v&&!/[\\/:*?"<>|]/.test(v)){snap();const d=get(w.cwd),n={id:'n'+(uid++),name:uniq(d,v),dir:1,ch:[],t:now()};d.ch.push(n);w.cwd=n.id;done('new:dir')}else drawSave(w)};
 w.el.addEventListener('focusout',e=>{if(e.target.matches('.nf')&&w.newf)mkf()})})}
function drawSave(w){if(!get(w.cwd))w.cwd='docs';$('.sp span',w.el).textContent=pathOf(w.cwd);$('.nav',w.el).innerHTML=['desk','docs','down','pics','pc',...(ST.usbIn?['usb']:[])].map(i=>row(get(i),0,w)).join('');
 const d=get(w.cwd);$('.sl',w.el).innerHTML=(w.newf?`<div class="sd"><i class="pi">${SVG.folder(0,'')}</i><input class="nf" value="Новая папка" aria-label="Имя новой папки"></div>`:'')+sortN(d.ch,{}).filter(n=>vis(n)&&(n.dir||extOf(n.name)===w.ext)).map(n=>`<button class="sd" ${n.dir?`data-sd="${n.id}"`:'disabled'}><i class="pi">${icon(n)}</i>${esc(shown(n))}</button>`).join('')||'<p class="emp">Пусто</p>';if(w.newf){const f=$('.nf',w.el);f.focus();f.select()}}
/* ---------- питание ---------- */
function power(){const s=scr();if(POWER==='on')return say('Кнопка питания','Компьютер включён. Выключай его правильно: Пуск → значок питания → Завершение работы.');if(POWER==='boot')return;POWER='boot';s.className='boot';$('#led').className='on';setTimeout(()=>{s.className='';POWER='on';note('boot')},1700)}
async function shutdown(re){const d=W.some(w=>w.dirty);if(d){const a=await ask({t:'Завершение работы',m:'Есть несохранённый текст. Он пропадёт. Выключить всё равно?',b:['Выключить','Отмена']});if(a!==0)return}W.slice().forEach(shut);POWER='boot';scr().className='bye'+(re?' re':'');setTimeout(()=>{POWER='off';scr().className='off';$('#led').className='';note('off');if(re)power()},1200)}
/* ---------- мышь, касания, клавиатура ---------- */
let DRAG=null,BAND=null,lastC=null,lpT;
const cOf=e=>{const w=e.target.closest('.win.ex');if(w)return cont(w.dataset.w);return e.target.closest('#desk')?DK:null};
function selClick(c,id,e){const L=items(c).map(n=>n.id);if(e.ctrlKey||e.metaKey){c.sel.has(id)?c.sel.delete(id):c.sel.add(id);c.anc=id}else if(e.shiftKey&&c.anc){const a=L.indexOf(c.anc),b=L.indexOf(id);c.sel=new Set(L.slice(Math.min(a,b),Math.max(a,b)+1))}else{c.sel=new Set([id]);c.anc=id}paintSel(c)}
function initShell(){const s=scr();
 s.addEventListener('pointerdown',e=>{if(POWER!=='on')return;
  if(MENU&&!e.target.closest('.menu'))closeMenu();if(!e.target.closest('.fly,#startb,#srch,#quick,#clockb,.menu'))closeFly();
  if(e.target.closest('.ren'))return;if(REN&&!e.target.closest('.modal'))endRen(true);
  const we=e.target.closest('.win');if(we){const w=cont(we.dataset.w);if(w&&FOC!==w.id)focusW(w);
   if(w&&e.target.closest('.rs')){e.preventDefault();return track(e,(dx,dy)=>{w.w=Math.max(420,w._w+dx);w.h=Math.max(240,w._h+dy);place(w)},()=>{if(w.snap||w.max)unsnap(w);w._w=w.w;w._h=w.h})}
   if(w&&e.target.closest('.cap')&&!e.target.closest('button,.tabx')){return track(e,(dx,dy,v)=>{if(!w._mv&&Math.hypot(dx,dy)<6)return;const r=s.getBoundingClientRect();if(!w._mv){w._mv=1;if(w.max||w.snap){unsnap(w);w._x=v.clientX-r.left-w.w/2;w._y=v.clientY-r.top-16-dy;w._x-=dx}}if(!w.modal)snapHint(zoneAt(v));w.x=Math.min(r.width-80,Math.max(80-w.w,w._x+dx));w.y=Math.min(r.height-90,Math.max(0,w._y+dy));place(w)},()=>{w._x=w.x;w._y=w.y;w._mv=0},v=>{if(w._mv&&!w.modal){snapHint(null);const z=zoneAt(v);if(z)snapW(w,z)}w._mv=0})}}
  else if(e.target.closest('#desk')){FOC='desk';$$('.win').forEach(x=>x.classList.remove('foc'));drawBar()}
  const c=cOf(e);if(!c)return;const it=e.target.closest('.it');
  if(e.pointerType!=='mouse'){clearTimeout(lpT);const x=e.clientX,y=e.clientY,t=e.target;lpT=setTimeout(()=>{DRAG=null;ctx(x,y,t)},560)}
  if(it){const id=it.dataset.id;if(e.button===0&&!(c.sel.has(id)&&!e.ctrlKey&&!e.shiftKey))selClick(c,id,e);else if(e.button===0)c._late=id;
   if(e.button===0)DRAG={c,id,x:e.clientX,y:e.clientY,on:false}}
  else if(e.button===0&&e.target.closest('.body,#desk')&&!e.target.closest('.hd')){if(!e.ctrlKey){c.sel=new Set;paintSel(c)}if(e.pointerType==='mouse'){const box=c.kind==='desk'?$('#desk'):$('.body',c.el),r=box.getBoundingClientRect();if(e.clientX<r.left+box.clientWidth&&e.clientY<r.top+box.clientHeight)BAND={c,x:e.clientX,y:e.clientY}}}});
 addEventListener('pointermove',e=>{if(DRAG){if(!DRAG.on){if(Math.hypot(e.clientX-DRAG.x,e.clientY-DRAG.y)<7)return;clearTimeout(lpT);const ids=[...DRAG.c.sel].filter(i=>get(i)&&(DRAG.c.kind==='desk'||!get(i).sys));if(!ids.length||0){DRAG=null;return}DRAG.on=true;DRAG.ids=ids;const g=document.createElement('div');g.id='ghost';g.innerHTML=`<i class="pi">${icon(get(ids[0]))}</i>${ids.length>1?`<b>${ids.length}</b>`:''}<span></span>`;document.body.append(g)}
   dragMove(e)}
  if(BAND){let b=$('#band');if(!b){if(Math.hypot(e.clientX-BAND.x,e.clientY-BAND.y)<6)return;b=document.createElement('div');b.id='band';document.body.append(b)}const x=Math.min(e.clientX,BAND.x),y=Math.min(e.clientY,BAND.y),w=Math.abs(e.clientX-BAND.x),h=Math.abs(e.clientY-BAND.y);Object.assign(b.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
   const box=BAND.c.kind==='desk'?$('#desk'):$('.body',BAND.c.el);BAND.c.sel=new Set($$('.it',box).filter(i=>{const r=i.getBoundingClientRect();return r.left<x+w&&r.right>x&&r.top<y+h&&r.bottom>y}).map(i=>i.dataset.id));paintSel(BAND.c)}});
 const up=e=>{clearTimeout(lpT);if(BAND){BAND=null;const b=$('#band');if(b)b.remove()}
  if(!DRAG)return;const d=DRAG;DRAG=null;if(d.on){$('#ghost').remove();$$('.over').forEach(x=>x.classList.remove('over'));if(e.type==='pointercancel')return;const t=dropAt(e);if(t){if(d.c.cwd==='bin'){if(t.id!=='bin'&&canWrite(t.id)){put(d.ids,t.id,false)}}else if(t.id==='bin')del(d.ids);else if(t.id==='desk'&&d.c.kind==='desk'&&!t.copy){const a=cellAt(e.clientX,e.clientY),z=ST.pos[d.id]||[0,0];d.ids.map(i=>[i,ST.pos[i]||z]).forEach(([i,p],k,l)=>{delete ST.pos[i]});d.ids.forEach(i=>{ST.pos[i]=freeCell(a)});refresh();note('arrange')}else if(!(t.id===P.get(d.ids[0])&&!t.copy))put(d.ids,t.id,t.copy)}lastC=null;return}
  if(d.c._late){const l=d.c._late;d.c._late=null;if(d.c.sel.size>1)selClick(d.c,l,e)}
  const T=performance.now();if(lastC&&lastC.id===d.id&&lastC.c===d.c&&T-lastC.t<600&&!e.ctrlKey&&!e.shiftKey){lastC=null;const n=get(d.id);if(n)openN(n,d.c)}else lastC={id:d.id,c:d.c,t:T}};
 addEventListener('pointerup',up);addEventListener('pointercancel',up);
 const dropAt=e=>{const el=document.elementFromPoint(e.clientX,e.clientY),t=el&&el.closest('[data-drop]');if(!t||!t.closest('#scr'))return null;let id=t.dataset.drop;if(lastIds.includes(id))return null;const src=lastIds;return{el:t,id,copy:id!=='bin'&&!(id==='desk'&&DESKSRC()&&!e.ctrlKey)&&drv(src[0])!=='bin'&&!e.shiftKey&&(e.ctrlKey||drv(src[0])!==drv(id))}};let lastIds=[],lastKind='';const DESKSRC=()=>lastKind==='desk';
 function dragMove(e){lastIds=DRAG.ids;lastKind=DRAG.c.kind;const g=$('#ghost');g.style.transform=`translate(${e.clientX+10}px,${e.clientY+8}px)`;$$('.over').forEach(x=>x.classList.remove('over'));const t=dropAt(e),sp=$('span',g);if(t&&get(t.id)&&(t.id==='bin'||canPut(t.id))&&!(t.id===P.get(DRAG.ids[0])&&!t.copy)){t.el.classList.add('over');sp.textContent=t.id==='bin'?'Удалить в корзину':(isZip(get(t.id))?'Добавить в архив: ':t.copy?'Копировать в: ':'Переместить в: ')+shown(get(t.id));sp.hidden=false}else sp.hidden=true}
 function track(e,mv,init,end){init();const x=e.clientX,y=e.clientY,m=v=>mv(v.clientX-x,v.clientY-y,v),u=v=>{end&&end(v);removeEventListener('pointermove',m);removeEventListener('pointerup',u);removeEventListener('pointercancel',u)};addEventListener('pointermove',m);addEventListener('pointerup',u);addEventListener('pointercancel',u)}
 function ctx(x,y,t){if(POWER!=='on'||t.closest('.modal,.menu,.start,textarea,input'))return;if(t.closest('#bar'))return barCtx(x,y,t);const tx=t.closest('[data-tab]');if(tx){const w=cont(tx.closest('.win').dataset.w),i=+tx.dataset.tab;menu(x,y,[{t:'Закрыть вкладку',ic:'x',fn:()=>shutTab(w,i)},{t:'Новая вкладка',ic:'plus',fn:()=>newTab(w)}]);return}const w=t.closest('.win.ex'),c=w?cont(w.dataset.w):t.closest('#desk')?DK:null;if(!c)return;if(w)focusW(c);
  const nv=t.closest('[data-nav]');if(nv){const n=get(nv.dataset.nav);menu(x,y,[{t:'Открыть',ic:'open',fn:()=>go(c,n.id)},{t:'Открыть в новой вкладке',ic:'tab',fn:()=>newTab(c,n.id)},ST.qa.includes(n.id)&&{t:'Открепить от панели быстрого доступа',ic:'pin',fn:()=>pinQA(n.id)},n.id==='usb'&&{t:'Извлечь',ic:'usb',fn:eject},n.id==='bin'&&{t:'Очистить корзину',ic:'delete',dis:!ST.bin.ch.length,fn:emptyBin},{t:'Свойства',ic:'info',fn:()=>props(n)}]);return}
  const it=t.closest('.it');if(it){if(!c.sel.has(it.dataset.id)){c.sel=new Set([it.dataset.id]);paintSel(c)}menu(x,y,itMenu(c))}else if(t.closest('.body,#desk')){c.sel=new Set;paintSel(c);menu(x,y,bgMenu(c,x,y))}note('ctx')}
 s.addEventListener('contextmenu',e=>{if(e.target.closest('textarea,input'))return;e.preventDefault();DRAG=null;BAND=null;ctx(e.clientX,e.clientY,e.target)});
 s.addEventListener('click',e=>{const t=e.target,b=t.closest('[data-c]');const we=t.closest('.win'),w=we&&cont(we.dataset.w);if(b&&w){if(w.res)w.res(null);else capBtn(w,b.dataset.c);return}
  const tb=t.closest('[data-appb]');if(tb)return barClick(tb);
  if(!w)return;
  if(DOCS[w.kind]){if(t.closest('[data-nf]')){const r=t.getBoundingClientRect();menu(r.left,r.bottom,[{t:'Новое окно',fn:()=>docWin(w.kind)},{t:'Сохранить',k:'Ctrl+S',fn:()=>saveNote(w)},{t:'Сохранить как…',fn:()=>saveNote(w,true)},'-',{t:'Выход',fn:()=>closeW(w)}])}else if(t.closest('[data-ns]'))saveNote(w);return}
  if(w.kind!=='ex')return;if(t.closest('[data-tadd]'))return newTab(w);const tq=t.closest('[data-tx]');if(tq)return shutTab(w,+tq.dataset.tx);const ts=t.closest('[data-tab]');if(ts){if(+ts.dataset.tab!==w.ti)setTab(w,+ts.dataset.tab);return}const tw=t.closest('[data-tw]');if(tw&&!tw.disabled){const i=tw.dataset.tw;openT.has(i)?openT.delete(i):openT.add(i);drawEx(w);return}
  const nv=t.closest('[data-nav]');if(nv)return go(w,nv.dataset.nav);const cr=t.closest('[data-cr]');if(cr){if(cr.dataset.cr!==w.cwd)go(w,cr.dataset.cr);return}if(t.closest('.crumbs')){w.edit=true;drawEx(w);note('path');return}
  const hs=t.closest('[data-s]');if(hs){const k=hs.dataset.s;w.desc=(w.sort||'name')===k?!w.desc:k==='size';w.sort=k;drawEx(w);note('sort:'+k);return}
  const a=t.closest('[data-a]');if(!a||a.disabled)return;const r=a.getBoundingClientRect(),k=a.dataset.a;
  ({back(){w.fwd.push(w.cwd);go(w,w.hist.pop(),1)},fwd(){w.hist.push(w.cwd);go(w,w.fwd.pop(),1)},up(){go(w,P.get(w.cwd));note('up')},new(){menu(r.left,r.bottom+2,newMenu(w))},cut(){clip(w,true)},copy(){clip(w,false)},paste(){paste(w)},ren(){startRen(w)},del(){del([...w.sel])},sort(){menu(r.left,r.bottom+2,sortMenu(w))},view(){menu(r.left,r.bottom+2,viewMenu(w))},more(){menu(r.left,r.bottom+2,[{t:'Отменить',ic:'undo',k:'Ctrl+Z',dis:!undoS.length,fn:undo},{t:'Выбрать все',k:'Ctrl+A',fn:()=>{w.sel=new Set(items(w).map(n=>n.id));paintSel(w)}},{t:'Копировать как путь',ic:'link',dis:w.sel.size!==1,fn:()=>copyPath(get([...w.sel][0]))},'-',{t:'Свойства',ic:'info',fn:()=>props(get([...w.sel][0]||w.cwd))}])},det(){w.det=!w.det;drawEx(w);note('det')},empty:emptyBin,rest(){restore([...w.sel])}})[k]()});
 s.addEventListener('input',e=>{if(e.target.matches('.ren'))fit(e.target);if(e.target.matches('.q')){const w=cont(e.target.closest('.win').dataset.w);w.q=e.target.value.trim()?e.target.value:'';w.sel=new Set;drawEx(w);if(!w.q)$('.q',w.el).focus();note('search')}});
 s.addEventListener('focusout',e=>{if(e.target.matches('.ren')&&!renBusy)setTimeout(()=>{if(REN&&document.activeElement!==$('textarea.ren'))endRen(true)},0);if(e.target.matches('.pathin')){const w=cont(e.target.closest('.win').dataset.w);setTimeout(()=>{if(w.edit){w.edit=false;drawEx(w)}},120)}});
 document.addEventListener('keydown',async e=>{if(!e.ctrlKey&&!e.shiftKey)lastC=null;if(POWER!=='on'||!$('#scr'))return;const t=e.target,k=e.code;
  if(t.matches&&t.matches('.ren')){if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();endRen(true)}else if(e.key==='Escape')endRen(false);return}
  if(t.matches&&t.matches('.pathin')){if(e.key==='Enter'){const w=cont(t.closest('.win').dataset.w),n=byPath(t.value);w.edit=false;if(n&&n.ch){go(w,n.id);note('typed:'+n.id)}else{drawEx(w);say('Проводник','Не удаётся найти «'+t.value+'». Проверь путь и попробуй снова.')}}else if(e.key==='Escape'){const w=cont(t.closest('.win').dataset.w);w.edit=false;drawEx(w)}return}
  const w=cont(FOC),cm=e.ctrlKey||e.metaKey;if(w&&DOCS[w.kind]){if(cm&&k==='KeyZ'&&w.undo&&!t.isContentEditable){e.preventDefault();w.undo()}if(cm&&k==='KeyS'){e.preventDefault();saveNote(w,e.shiftKey)}return}
  if((t.matches&&t.matches('input,textarea,select'))||t.isContentEditable||$('.modal')||(t.closest&&t.closest('#panel')&&!cm&&e.key!=='F2'&&e.key!=='Delete'))return;if(e.key==='Escape'){closeMenu();closeFly();return}
  const c=w&&w.kind!=='desk'&&w.kind!=='ex'?null:w;if(!c)return;const one=get([...c.sel][0]);const hit=f=>{e.preventDefault();f()};
  if(cm&&k==='KeyC')hit(()=>clip(c,false));else if(cm&&k==='KeyX')hit(()=>clip(c,true));else if(cm&&k==='KeyV')hit(()=>paste(c));else if(cm&&k==='KeyZ')hit(undo);else if(cm&&k==='KeyA')hit(()=>{c.sel=new Set(items(c).filter(n=>c.kind!=='desk'||!n.sys).map(n=>n.id));paintSel(c)});
  else if(e.key==='F2')hit(()=>startRen(c));else if(e.key==='Delete'||(e.key==='d'&&cm))hit(()=>{if(c.cwd==='bin')killForever([...c.sel]);else del([...c.sel],e.shiftKey)});else if(e.key==='Enter'&&one&&!(t.closest&&t.closest('button')))hit(()=>e.altKey?props(one):openN(one,c));else if(e.key==='Backspace'&&c.kind==='ex'&&P.get(c.cwd))hit(()=>go(c,P.get(c.cwd)));
  else if(/^Arrow/.test(e.key)&&c.kind){const L=items(c).map(n=>n.id);if(!L.length)return;const els=$$('.it',c.kind==='desk'?$('#desk'):$('.body',c.el)),i=L.indexOf([...c.sel].pop());let j;if(i<0)j=0;else{const r=els[i].getBoundingClientRect(),dx=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0,dy=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;let best=1e9;els.forEach((x,m)=>{const q=x.getBoundingClientRect(),a=(q.left-r.left)*dx+(q.top-r.top)*dy,b=Math.abs((q.left-r.left)*dy)+Math.abs((q.top-r.top)*dx);if(a>4&&a+b*3<best){best=a+b*3;j=m}})}if(j!=null)hit(()=>{c.sel=new Set([L[j]]);c.anc=L[j];paintSel(c);els[j].scrollIntoView({block:'nearest'})})}});
 $('#startb').onclick=()=>startMenu();$('#srch').onclick=()=>startMenu(1);$('#quick').onclick=quick;$('#clockb').onclick=calendar;initSnap();addEventListener('resize',()=>{if(ST)layDesk()});$('#eject').onclick=e=>{const r=e.currentTarget.getBoundingClientRect();menu(r.left-80,r.top-46,[{t:'Извлечь USB-накопитель (E:)',ic:'usb',fn:eject}])};$('#port').onclick=()=>{if(POWER==='on')plug()};$('#pwr').onclick=power;
 const tick=()=>{const d=new Date(),z=x=>String(x).padStart(2,'0');const c=$('#clock');if(c)c.innerHTML=d.getHours()+':'+z(d.getMinutes())+'<br>'+z(d.getDate())+'.'+z(d.getMonth()+1)+'.'+d.getFullYear()};tick();setInterval(tick,15000);applyPref()}
/* начать задание заново: чистый компьютер с нужными файлами */
function resetPC(set={}){closeMenu();closeFly();$$('.modal,#ghost,#band',document).forEach(x=>x.remove());W.forEach(w=>w.el.remove());W=[];REN=null;renBusy=false;CLIP=null;DRAG=null;SHOWEXT=!!set.ext;SHOWHID=false;CLIPT='';NEWAT=null;PREF.noicons=0;POWER='on';scr().className='';$('#led').className='on';$('#toast').hidden=true;openT.clear();['pc','c','users','home'].forEach(x=>openT.add(x));DK.sel=new Set;FOC='desk';newFS(set);refresh();[].concat(set.open||[]).forEach(i=>{const w=newEx(i);if(set.view){w.view=set.view;drawEx(w)}});if(set.note)docWin('note',G.at(set.note));if(set.hung)hung(set.hung);if(set.term)term(set.term);LOG=new Set()}
