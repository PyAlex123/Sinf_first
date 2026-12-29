/* Учебная файловая система: диски, папки, файлы, корзина, архивы */
const TYPES={
 txt:['Текстовый документ','Блокнот','#5b9bd5'],docx:['Документ Word','Word','#2b5fb3'],doc:['Документ Word','Word','#2b5fb3'],rtf:['Документ RTF','Word','#2b5fb3'],
 xlsx:['Лист Excel','Excel','#1d7a45'],csv:['Файл CSV','Excel','#1d7a45'],pptx:['Презентация PowerPoint','PowerPoint','#c4472b'],
 jpg:['Файл JPG','Фотографии','#0f8a9d'],png:['Файл PNG','Фотографии','#0f8a9d'],bmp:['Точечный рисунок','Paint','#0f8a9d'],pdf:['Документ PDF','Просмотр PDF','#c8202f'],
 htm:['Веб-страница','Браузер','#7a4fc0'],mp3:['Звук MP3','Проигрыватель','#d0572c'],mp4:['Видео MP4','Проигрыватель','#8a3ea8'],zip:['Сжатая ZIP-папка','Проводник','#d79b00']};
const USER='Ученик';
let ST,N,P,uid=1,undoS=[],LOG=new Set(),SHOWEXT=false,SHOWHID=false;
const norm=s=>String(s).trim().toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ');
const extOf=n=>{const m=/^(.+)\.([a-zа-я0-9]{1,5})$/i.exec(n);return m?m[2].toLowerCase():''};
const isDir=n=>!!n.dir;
const isZip=n=>!n.dir&&extOf(n.name)==='zip';
const baseOf=n=>{if(n.dir)return n.name;const e=extOf(n.name);return e?n.name.slice(0,-e.length-1):n.name};
const typeOf=n=>{if(n.id==='bin')return 'Корзина';if(n.drive)return n.drive;if(n.lnk)return 'Ярлык';if(n.dir)return 'Папка с файлами';const e=extOf(n.name);return TYPES[e]?TYPES[e][0]:e?'Файл «'+e.toUpperCase()+'»':'Файл'};
const shown=n=>{if(n.id==='usb')return 'USB-накопитель (E:)';if(n.id==='c')return 'Локальный диск (C:)';if(n.dir||SHOWEXT)return n.name;return TYPES[extOf(n.name)]?baseOf(n):n.name};
function sizeOf(n){if(n.ch&&!n.zipSize)return n.ch.reduce((s,c)=>s+sizeOf(c),0);if(n.lnk)return 1100;if(n.png)return Math.round(n.png.length*.75);if(n.zipSize)return n.zipSize;if(n.size!=null)return n.size;return new TextEncoder().encode(n.text||'').length}
const kb=b=>b===0?'0 КБ':Math.max(1,Math.ceil(b/1024)).toLocaleString('ru-RU')+' КБ';
let clock=0;
const now=()=>new Date(Date.now()+(clock++%50)).getTime();
/* описание папки: 'Имя':{} папка, 'имя.txt':'текст', 'имя.jpg':{$:1,img:'cat',kb:120} */
function mk(name,spec,t){
 const n={id:'n'+(uid++),name,t:t||new Date(2026,11,20,10,0).getTime()+uid*61000};
 if(typeof spec==='string'){n.text=spec;return n}
 if(spec.$){for(const k in spec)if(!['$','kb','has'].includes(k))n[k]=spec[k];if(spec.kb)n.size=spec.kb*1024;if(spec.has){n.ch=Object.entries(spec.has).map(([k,v])=>mk(k,v));n.zipSize=zipBytes(n.ch)}return n}
 n.dir=1;n.ch=Object.entries(spec).map(([k,v])=>mk(k,v));return n}
const sys=(id,name,ch,x)=>({id,name,dir:1,sys:1,t:new Date(2026,8,2,9,0).getTime(),ch:ch||[],...x});
function newFS(set={}){
 const kids=o=>Object.entries(o||{}).map(([k,v])=>mk(k,v));
 undoS=[];LOG=new Set();
 ST={c:sys('c','C:',[sys('pf','Program Files',[]),sys('win','Windows',[]),
   sys('users','Пользователи',[sys('home',USER,[
     sys('desk','Рабочий стол',kids(set.desk)),sys('docs','Документы',kids(set.docs)),sys('down','Загрузки',kids(set.down)),
     sys('pics','Изображения',kids(set.pics)),sys('music','Музыка',kids(set.music)),sys('video','Видео',kids(set.video))]),sys('pub','Общие',kids(set.pub))])],{drive:'Локальный диск'}),
  usb:sys('usb','E:',kids(set.usb),{drive:'USB-накопитель'}),usbIn:!!set.usbIn,pos:{},qa:[],bin:sys('bin','Корзина',kids(set.bin))};
 ST.bin.ch.forEach(x=>{x.from='docs';x.fromPath='C:\\Пользователи\\'+USER+'\\Документы'});
 index();for(const n of N.values())if(n.lnkTo){n.lnk=G.at(n.lnkTo).id;delete n.lnkTo}}
function index(){N=new Map;P=new Map;
 const pc=sys('pc','Этот компьютер',[ST.c,...(ST.usbIn?[ST.usb]:[])]);
 const w=(n,p)=>{N.set(n.id,n);if(p)P.set(n.id,p);(n.ch||[]).forEach(c=>w(c,n.id))};w(pc);w(ST.bin)}
const get=id=>N.get(id);
const par=id=>get(P.get(id));
function chain(id){const r=[];let n=get(id);while(n){r.unshift(n);n=par(n.id)}return r}
function pathOf(id){const c=chain(id).filter(n=>n.id!=='pc');if(!c.length)return 'Этот компьютер';return c.map(n=>n.name).join('\\')+(c.length===1&&c[0].drive?'\\':'')}
function byPath(s){let p=s.trim().replace(/\//g,'\\').replace(/\\+$/,'').split('\\').filter(Boolean);if(!p.length)return null;
 const q=norm(p[0]);if(q==='этот компьютер'&&p.length===1)return get('pc');
 const al={'рабочий стол':'desk','документы':'docs','загрузки':'down','изображения':'pics','музыка':'music','видео':'video'};
 let n;if(q==='c:'||q==='с:')n=get('c');else if(q==='e:'||q==='е:')n=get('usb');else if(al[q])n=get(al[q]);
 for(let i=1;n&&i<p.length;i++){let k=norm(p[i]);if(k==='users')k='пользователи';n=(n.ch||[]).find(c=>norm(c.name)===k)}return n||null}
const drv=id=>{const c=chain(id);return c[0]&&c[0].id==='bin'?'bin':c[1]?c[1].id:'pc'};
const inZip=id=>chain(id).some(n=>isZip(n));
const canWrite=id=>{const n=get(id);return n&&n.dir&&id!=='pc'&&id!=='bin'&&!['pf','win','users'].includes(id)&&!inZip(id)};
const canPut=id=>canWrite(id)||!!(get(id)&&isZip(get(id))&&canWrite(P.get(id)));
const inside=(id,anc)=>chain(id).some(n=>n.id===anc);
const uniq=(dir,name,isF)=>{const has=x=>dir.ch.some(c=>norm(c.name)===norm(x));if(!has(name))return name;const e=isF?extOf(name):'',b=e?name.slice(0,-e.length-1):name;for(let i=2;;i++){const x=b+' ('+i+')'+(e?'.'+e:'');if(!has(x))return x}};
const clone=n=>{const c={...n,id:'n'+(uid++)};delete c.sys;delete c.drive;if(n.ch)c.ch=n.ch.map(clone);return c};
const snap=()=>{undoS.push(JSON.stringify(ST));if(undoS.length>40)undoS.shift()};
function detach(id){const p=par(id);p.ch=p.ch.filter(c=>c.id!==id)}
/* насколько ужимается файл в ZIP */
function zipBytes(ch){const f=n=>n.ch&&!n.zipSize?n.ch.reduce((s,c)=>s+f(c),0):Math.round(sizeOf(n)*(n.pack||({jpg:.99,png:.98,mp3:.98,mp4:.99,zip:1,docx:.92,xlsx:.9,pptx:.93,pdf:.95}[extOf(n.name)]||.3)))+120;return ch.reduce((s,c)=>s+f(c),0)}
function fakeText(n){return n.text!=null?n.text:'яШЯа ▯▯JFIF ▯▯▯ ▯C▯ ▯▯\n▯▯Ђ ▯▯▯њ ▯k▯ …'}
