// node build.js: собирает один файл ../uchebnaya_windows.html, работает без интернета
const fs=require('fs'),r=f=>fs.readFileSync(__dirname+'/'+f,'utf8');
const F=[600,800,900].flatMap(w=>[['cyrillic','U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'],['latin','U+0000-00FF,U+2000-206F']].map(([s,u])=>`@font-face{font-family:Nunito;font-weight:${{600:'400 600',800:'700 800',900:900}[w]};src:url(data:font/woff2;base64,${fs.readFileSync(__dirname+`/fonts/nunito-${s}-${w}-normal.woff2`).toString('base64')});unicode-range:${u}}`)).join('');
const js=['icons.js','svg.js','fs.js','apps.js','shell.js','lessons.js','app.js'].map(f=>`<script>\n${r(f)}</script>`).join('\n');
fs.writeFileSync(__dirname+'/../uchebnaya_windows.html',`<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><title>Учебная Windows</title>
<meta name="claude:search" content="Учебный симулятор Windows для школьников: вид Windows 11, Проводник с вкладками, Блокнот, Word, Paint, терминал, корзина, флешка и ZIP прямо в браузере. Двенадцать тем с короткой теорией и заданиями, которые проверяются сами. Тренажёр файлов и папок, основы работы за компьютером.">
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${F}\n${r('style.css')}</style></head><body class="home">
${r('body.html')}
${js}
</body></html>`);console.log(fs.statSync(__dirname+'/../uchebnaya_windows.html').size>>10,'КБ');
