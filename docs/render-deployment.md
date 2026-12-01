# Публикация AQVERINE на Render

## Что подготовлено

`render.yaml` описывает один Node.js Web Service на бесплатном плане из ветки `dev` в регионе Frankfurt. Render собирает проект через `npm ci --include=dev && npm run db:deploy && npm run build`, запускает `npm run start` и проверяет `GET /api/health`. Следующий коммит разворачивается только после успешного GitHub CI (`autoDeployTrigger: checksPass`). Секретов в репозитории нет.

Это серверное приложение Next.js: **Static Site не подходит** для авторизации, API, Prisma и admin-панели. Бесплатный Web Service засыпает после периода без запросов; первый запрос после паузы может открываться дольше. Render Postgres создавать не требуется, если используется существующая база Supabase.

## 1. Подготовьте Supabase

1. Убедитесь, что проект Supabase активен. Если он приостановлен, нажмите **Resume project** в Supabase Dashboard.
2. В **Connect** скопируйте PostgreSQL connection string режима **Session pooler** (порт `5432`). Он поддерживает IPv4 и подходит для постоянного Node.js-процесса и Prisma migrations. Используйте его как `DATABASE_URL`; не используйте локальную строку `localhost` и не добавляйте пароль в Git или чат. Пароль с особыми символами должен быть корректно закодирован в URL.
3. Проверьте существующий публичный Storage bucket `aqverine-products`. Значение `SUPABASE_SERVICE_ROLE_KEY` получите в **Project Settings → API Keys → Secret keys**; это только серверный секрет.
4. Начальный каталог заполняется **один раз** отдельной командой `npm run db:seed` с `DATABASE_URL` именно этой базы. Миграции Render применяет при каждой сборке через `db:deploy`; seed автоматически не запускается, чтобы не восстанавливать удалённые демонстрационные товары. До seed дождитесь первой успешной миграции или выполните `npm run db:deploy` локально с той же строкой подключения. Для существующей базы сначала проверьте резервную копию и список ожидающих миграций.

## 2. Создайте Render Web Service

1. Зарегистрируйтесь на [Render](https://dashboard.render.com/register), подключите GitHub и предоставьте доступ к репозиторию `97Maykel97/aqverine-store`.
2. Откройте **New → Blueprint**, выберите репозиторий и ветку `dev`, затем файл `render.yaml`. Проверьте бесплатный план, регион Frankfurt и имя сервиса. Если выберете другой регион или имя, измените Blueprint **до** создания сервиса.
3. Во время создания задайте переменные, запрашиваемые `render.yaml`:

   | Переменная | Значение | Доступ |
   | --- | --- | --- |
   | `NEXT_PUBLIC_APP_URL` | Точный HTTPS URL сервиса, например `https://aqverine-store.onrender.com` | Публичный адрес |
   | `DATABASE_URL` | Supabase **Session pooler**, порт `5432` | Секрет |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL из Supabase | Публичный адрес |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key из Supabase | Публичный ключ |
   | `SUPABASE_SERVICE_ROLE_KEY` | Secret key из Supabase | Серверный секрет |
   | `PAYMENT_PROVIDER` | `demo` для заказов без списания денег | Серверная настройка |
   | `PAYMENT_LOCAL_SECRET` | Новый случайный секрет длиной не менее 32 символов | Серверный секрет |

   `NODE_VERSION=22.22.0` и `PAYMENT_PROVIDER=demo` задаются Blueprint автоматически. `PAYMENT_LOCAL_SECRET` введите только в Render Environment; не публикуйте значение в чате и Git. `PAYMENT_PROVIDER=local` отключён в production. Демо-режим позволяет покупателям оформлять заказы без карты и списания денег; администратор подтверждает или отклоняет их в панели.
4. Запустите создание сервиса. Если Render выдаст URL с другим именем, обновите `NEXT_PUBLIC_APP_URL` в **Environment** на фактический HTTPS URL и выполните **Manual Deploy → Deploy latest commit**. Значения `NEXT_PUBLIC_*` включаются в клиентскую сборку, поэтому после их изменения нужен новый deploy.

## 3. Разрешите авторизацию на новом адресе

В Supabase откройте **Authentication → URL Configuration**. Установите **Site URL** на точный HTTPS URL Render и добавьте Redirect URLs:

```text
https://<render-host>/auth/callback
https://<render-host>/auth/callback?next=/account/update-password
```

Включите подтверждение email и Secure Email Change. После первого входа в базу Supabase пользователь создаётся с ролью `user`. Локальная роль администратора из другой PostgreSQL-базы не переносится автоматически: назначьте её в базе, указанной в Render `DATABASE_URL`, командой из README после подтверждения входа. `/aqverine-control` и admin API проверяют роль на сервере.

## 4. Проверьте публикацию

1. Дождитесь зелёного GitHub Actions и статуса **Live** в Render. Если CI не обнаружен, режим `checksPass` не запускает автоматический deploy; проверьте разрешение GitHub Actions для репозитория.
2. Откройте `https://<render-host>/api/health`: ожидается `{"status":"ok"}`. При недоступной настроенной базе endpoint возвращает `503`, без внутренних деталей.
3. Проверьте главную, каталог, карточку товара, регистрацию/вход, личный кабинет и закрытый доступ гостя к `/aqverine-control`. Сверьте, что картинки из Supabase Storage загружаются. Для сквозной проверки демо-заказа создайте отдельный тестовый заказ, откройте его в панели администратора и подтвердите либо отклоните; в кабинете покупателя проверьте соответствующий статус и обновление корзины/остатка. Денежных списаний быть не должно.
4. Проверьте Render **Logs** без публикации ключей. Если каталог пуст, выполните однократный seed против подключённой базы и обновите страницу.

## Ограничения и дальнейшая настройка

- Бесплатный Render Web Service не поддерживает отдельный pre-deploy command, поэтому версионированные Prisma migrations идут в Build Command. Изменения схемы должны быть совместимы с предыдущей версией приложения; перед миграцией существующей базы сделайте резервную копию.
- Бесплатный сервис не предоставляет Shell/SSH и засыпает после простоя. Файлы внутри сервиса не сохраняются между перезапусками; фотографии товаров хранятся в Supabase Storage.
- Реальный приём Visa/Mastercard отсутствует до подключения доступного платёжного провайдера. На Render `PAYMENT_PROVIDER=demo` и `PAYMENT_LOCAL_SECRET` включают только демо-заказы; `PAYMENT_PROVIDER=local` там не нужен. Для будущих фоновых задач потребуется внешний планировщик и серверный `CRON_SECRET`; без него ожидающие демо-заказы автоматически не закрываются.
- При смене домена обновите `NEXT_PUBLIC_APP_URL`, Supabase Site URL и Redirect URLs, затем пересоберите сервис.

Справка: [Next.js на Render](https://render.com/docs/deploy-nextjs-app), [Blueprint](https://render.com/docs/blueprint-spec), [бесплатный план](https://render.com/docs/free), [подключение к Supabase Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres).
