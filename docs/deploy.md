# Запуск для урока: локальная сеть и облачный сервер

Два способа показать урок классу. В обоих случаях работает один и тот же процесс Node: API, WebSocket и собранный веб-клиент на одном порту (ADR-004).

| | Ноутбук учителя в локальной сети | Облачный сервер с доменом |
|---|---|---|
| Адрес для детей | `http://192.168.x.x:3000` | `https://ваш-домен` |
| Интернет | не нужен | нужен |
| Функции экрана (S1.14, отложен) | нет (нужен HTTPS) | появятся с S1.14 |
| Что ставить | Node.js 22, pnpm | Docker + Docker Compose |

Вход учителя в обоих случаях: `demo@sinf.local`, пароль — `DEMO_TEACHER_PASSWORD` из `.env`. Ученики открывают адрес (или сканируют QR на проекторе), вводят код урока, находят своё имя и нажимают две картинки со своей карточки. Как провести показ — [`demo-script.md`](demo-script.md).

---

## 1. Ноутбук учителя в локальной сети школы

Один раз:

```bash
corepack enable
```
```bash
pnpm install
```
```bash
cp .env.example .env
```

В `.env` задайте свой пароль учителя (`DEMO_TEACHER_PASSWORD`) и любой длинный `SESSION_SECRET`. `HOST=0.0.0.0` уже стоит — сервер слушает все сетевые интерфейсы.

Сборка и запуск:

```bash
pnpm build
```
```bash
pnpm start
```

Узнайте адрес ноутбука в сети кабинета: в Windows — `ipconfig` (строка «IPv4-адрес», например `192.168.1.15`). Дети открывают `http://192.168.1.15:3000`.

**Брандмауэр Windows.** При первом запуске Windows спросит, разрешить ли Node.js доступ к сети — ответьте «Разрешить» для частных сетей. Если окна не было и дети не могут открыть адрес, выполните в PowerShell от администратора:

```powershell
netsh advfirewall firewall add rule name="Sinf" dir=in action=allow protocol=TCP localport=3000
```

Ноутбук и ПК учеников должны быть в одной сети (один Wi-Fi или один свитч). Проверка: откройте тот же адрес на телефоне в этой сети.

Для разработки вместо `pnpm build && pnpm start` можно запускать `pnpm dev`: веб тогда на `http://localhost:5173`, сервер на `:3000`, и Vite проксирует запросы.

---

## 2. Облачный сервер (Docker + Caddy)

Нужен сервер Linux с Docker и Docker Compose. Порты 80 и 443 должны быть открыты. Caddy сам получает и продлевает сертификат Let's Encrypt — для этого нужно имя, которое указывает на IP сервера:

- **свой домен** — A-запись на IP сервера, например `lesson.example.uz`;
- **без домена** — бесплатное имя **sslip.io**: IP `203.0.113.7` превращается в `203-0-113-7.sslip.io`, оно само указывает на этот IP, ничего регистрировать не нужно. Сертификат Let's Encrypt для него Caddy получит так же.

На сервере:

```bash
git clone <адрес репозитория> sinf && cd sinf
```
```bash
cp .env.example .env
```

В `.env` задайте `DEMO_TEACHER_PASSWORD` и случайный `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Что ещё задать в `.env` для сайта:

| Переменная | Зачем | Пример |
|---|---|---|
| `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` | ваша учётка суперадмина: школы, лицензии, заявки, обновления (`/admin`) | `you@example.com`, длинный пароль |
| `PUBLIC_URL` | адрес сайта в письмах и ссылках сброса пароля | `https://203-0-113-7.sslip.io` |
| `SMTP_URL`, `MAIL_FROM` | почта для «Забыли пароль?» и заявок; пусто — письмо в журнал сервера | `smtps://user:pass@smtp.example.com:465` |
| `UPDATE_PUBLIC_KEY` | открытый ключ подписи обновлений: сайт не примет неподписанное обновление | из `node tools/update-key.mjs` |
| `COOKIE_SECURE` | `auto` (по умолчанию): вход работает и по `http://IP`, и по HTTPS | `auto` |
| `TRUST_PROXY` | верить заголовкам Caddy; в `docker-compose.yml` уже `1` | — |

Запуск:

```bash
export SINF_DOMAIN=lesson.example.uz        # или без домена: 203-0-113-7.sslip.io
```
```bash
docker compose -f deploy/docker-compose.yml up -d --build
```

Через минуту откройте `https://lesson.example.uz/health` — должно быть `{"status":"ok"}`. Логи: `docker compose -f deploy/docker-compose.yml logs -f app`.

Совсем без имени (временно, по IP): не задавайте `SINF_DOMAIN` — Caddy отдаст сайт по HTTP на порту 80, `http://203.0.113.7`. Вход работает (`COOKIE_SECURE=auto`), но пароли идут по сети открыто, а функции экрана браузера без HTTPS не работают — лучше sslip.io.

**Обновление:**

```bash
git pull && docker compose -f deploy/docker-compose.yml up -d --build
```

База и файлы живут в томе `sinf-data` и при обновлении сохраняются. Сброс демо: демо-учитель → «Демо» → «Сбросить демо» (возвращает только класс 1А, остальное не трогает). Полный сброс всего — `docker compose -f deploy/docker-compose.yml down -v`.

**Резервная копия базы:**

```bash
docker compose -f deploy/docker-compose.yml exec app sh -c 'cat /data/sinf.db' > sinf-backup.db
```

### Без Docker (systemd + Caddy)

Если Docker ставить не хочется: поставьте Node.js 22 и pnpm, соберите как в варианте 1 (`pnpm install`, `.env`, `pnpm build`), затем:

1. Служба systemd `/etc/systemd/system/sinf.service`:

```ini
[Unit]
Description=Sinf lesson server
After=network.target

[Service]
WorkingDirectory=/opt/sinf
EnvironmentFile=/opt/sinf/.env
Environment=NODE_ENV=production HOST=127.0.0.1
ExecStart=/usr/bin/node apps/server/dist/index.js
Restart=always
User=sinf

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now sinf
```

2. Caddy (`/etc/caddy/Caddyfile`):

```
lesson.example.uz {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

```bash
sudo systemctl reload caddy
```

---

## 3. Windows-приложение (своё окно, без браузера)

Портативный архив: своё окно Sinf с панелью учителя внутри (WebView2), Node и сервер в комплекте. Киоска и блокировок здесь пока нет — ADR-008.

**Где взять.** GitHub → вкладка **Actions** → workflow **Windows app** → последний зелёный запуск → внизу **Artifacts** → `Sinf-windows-x64`. Если запуска нет, нажать **Run workflow** на своей ветке.

**Как запустить.**

1. Распаковать архив целиком (из самого архива не запускается).
2. Открыть `Sinf.exe`. Откроется окно Sinf; браузер не запускается.
3. Windows спросит про доступ к сети — разрешить для частной сети, иначе ученики не подключатся.
4. В полосе сверху — название кабинета и «ПК на связи: N из M». Меню «⚙ Кабинет»: адрес для учеников (щелчок копирует), пароль учеников, пароль демо-учётки `demo@sinf.local` (генерируется на каждом компьютере свой), школа, ключ компьютера, полный экран, журнал.

**Ученики.** На своём устройстве в той же сети открывают адрес для учеников из «⚙ Кабинет» (или QR на проекторе) → код урока → имя → две картинки.

**Компьютеры учеников (этап 3, ADR-014).** Тот же архив распаковывается и на ПК учеников. При первом
запуске `Sinf.exe` спрашивает, что это за компьютер:

- **«Компьютер учителя»** — всё как выше: сервер урока, панель учителя. Дополнительно программа
  отвечает ученическим ПК на поиск по сети (UDP-порт 41234). Windows спросит про доступ к сети
  дважды — для `node.exe` и для `Sinf.exe`: оба раза разрешить для частной сети.
- **«Компьютер ученика»** и его имя в кабинете («ПК-05»). Сервер не запускается. Окно на весь
  экран: «Ищем компьютер учителя…», затем сам открывается вход в урок. Если учитель закрыл Sinf —
  ученик возвращается к поиску и находит его снова.

Если сеть режет широковещательные пакеты и ученик не находит учителя, внизу экрана поиска есть
**«Ввести адрес вручную»**: адрес из окна учителя, «⚙ Кабинет» → «Адрес для учеников» (например `192.168.1.15:3000`).
Он запоминается и пробуется первым при следующем запуске.

Сменить роль компьютера: `Sinf.exe --setup`. Настройки лежат в `%LOCALAPPDATA%\Sinf\config.json`.

**Киоск на ПК ученика (H3).** Окно ученика не закрывается и не отпускает клавишами Win, Alt+Tab,
Alt+F4 и подобными. Выход для администратора — **Ctrl+Alt+Shift+F12** и пароль учеников. Пароль
задаётся **на ПК учителя** (Sinf спросит при запуске; сменить — «⚙ Кабинет» → «Пароль учеников») и сам
доходит до ПК учеников, когда они находят учителя. `Sinf.exe --setup` и `Sinf.exe --dev` (окно без
киоска) на ПК ученика тоже просят этот пароль. Ctrl+Alt+Del и Win+L закрывает только агент (ниже);
полный список — `docs/escape-checklist.md`.

**Где данные.** `%LOCALAPPDATA%\Sinf`: база `sinf.db`, настройки `config.json`, журнал `logs\server.log`. Папку программы можно носить на флешке. Сброс демо — «Демо» → «Сбросить демо» у демо-учителя; полный сброс — удалить `sinf.db` при закрытой программе.

**Если не запускается.**

- «Папка программы неполная» — архив распакован не целиком.
- Просит WebView2 Runtime — согласиться на установку (или поставить Microsoft Edge WebView2 Runtime вручную).
- «Сервер не ответил» — посмотреть `%LOCALAPPDATA%\Sinf\logs\server.log`.

**Установщик (этап 3, H17, ADR-018).** Вместо архива можно поставить Sinf установщиком: Actions →
**Windows app** → Artifacts → `Sinf-setup-x64`. В нём WebView2 и правила брандмауэра. Тихо, без
вопросов, на каждый ПК класса (от администратора):

```powershell
.\Sinf-setup-0.3.N.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /ROLE=student /PC=ПК-05
.\Sinf-setup-0.3.N.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /ROLE=teacher
```

Без параметров установщик спросит роль и имя ПК сам. ПК ученика запускает Sinf вместе с Windows для
любого пользователя. Удаление — «Приложения» Windows или `C:\Program Files\Sinf\unins000.exe
/VERYSILENT`; данные в `%LOCALAPPDATA%\Sinf` остаются. Повторная установка без `/ROLE` (так ставит
обновление) оставляет роль и имя ПК прежними.

**Автообновление (этап 6, B6, ADR-023).** Установщик создаёт задачу Windows «Sinf\Update» (от
SYSTEM, каждые 30 минут и после запуска Windows): `Sinf.Updater.exe` спрашивает новую версию у
сервера класса, потом у сайта, и ставит её тихо, когда нет урока. Новую версию на сайт кладёт
суперадмин: `/admin` → «Обновления Windows-приложения» → `update.json` и `Sinf-update-….exe` из
артефакта `Sinf-update-x64`. Подпись ключом проекта обязательна — как завести ключи, в
`docs/pc-test.md`, раздел 6. Журнал — `C:\Program Files\Sinf\updates\updater.log`;
`Sinf.Updater.exe --status` — что программа решила бы сейчас.

**Агент — закрытая среда (этап 6, B7, ADR-024).** Только по выбору, на ПК ученика: галочка
«Включить закрытую среду» в установщике или `/AGENT=1`. Учётка «Ученик» с автовходом, Sinf вместо
рабочего стола, политики (диспетчер задач, блокировка, выход, командная строка), сторож, который
поднимает Sinf. Выключить: `"C:\Program Files\Sinf\Sinf.Agent.exe" disable` или удалить Sinf
(`/REMOVEACCOUNT=1` — вместе с учёткой). Первый раз — на запасном ПК: `docs/pc-test.md`, раздел 7.

**Собрать самому** (нужен Windows, Node 22, .NET 10 SDK):

```powershell
pnpm install
pnpm build
dotnet publish apps/desktop/Sinf.Desktop.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true
dotnet publish apps/updater/Sinf.Updater.csproj -c Release -r win-x64
dotnet publish apps/agent/Sinf.Agent.csproj -c Release -r win-x64
./tools/package-windows.ps1
# установщик (Inno Setup 6); WebView2 кладётся в tools/installer/redist/ заранее
iscc tools/installer/sinf.iss
```

---

## 4. Перед уроком

- Запустить сервер и открыть адрес на своём экране: `/health` отвечает, главная открывается.
- Войти как учитель, сбросить демо: «Демо» → «Сбросить демо».
- Полный чек-лист и ход показа — [`demo-script.md`](demo-script.md).
- Открыть `/present/<id>` на проекторе после «Начать урок» (ссылка «Проектор» в панели).
- Проверить с одного ПК ученика: код урока → имя → картинки → «Начать» → экран следует за учителем.
- На слабых ПК включить полный экран (кнопка «Начать» делает это сама).

## Почта для «Забыли пароль?» (этап 5, A7)

На сервере с доменом задайте в `.env`:

- `SMTP_URL=smtps://логин:пароль@smtp.почта.uz:465` — почтовый ящик, с которого уходят письма;
- `MAIL_FROM=Sinf <no-reply@домен>`;
- `PUBLIC_URL=https://домен` — адрес сайта в ссылке письма (за Caddy без него ссылка может
  получиться с `http`).

Без `SMTP_URL` письмо пишется в лог сервера, а учителю пароль может сбросить администратор его
школы кнопкой «Ссылка для пароля».
