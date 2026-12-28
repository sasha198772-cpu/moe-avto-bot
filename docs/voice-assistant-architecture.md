# Архитектура голосового помощника

Статус: изолированный первый этап разработки. Это описание текущей реализации, а не разрешение на выпуск.

## Граница модуля

Голосовой помощник является отдельной функциональной подсистемой внутри существующего Cloudflare Worker. Это не отдельный Telegram-бот и не отдельный Worker.

Основная точка входа модуля — `src/telegram/voice-assistant.js`. Worker передаёт ей Telegram update и зависимости Cloudflare, получает результат обработки и показывает ответ через существующий интерфейс бота.

Модуль не должен создавать собственные параллельные таблицы расходов, пробега, обслуживания, документов или напоминаний. Для изменения автомобильных данных он вызывает существующие application services.

## Состав

| Файл | Ответственность |
| --- | --- |
| `src/telegram/voice-assistant.js` | Оркестрация голосового сценария: блокировка, проверка повтора, расшифровка, проверка/исправление текста, вызов парсера и фасад для подтверждённых операций. |
| `src/telegram/voice-input.js` | Получение voice-файла из Telegram и распознавание через Workers AI Whisper. |
| `src/telegram/voice-command.js` | Детерминированный разбор текста в предложение действия. Не выполняет записи в D1. |
| `src/application/voice-operation-service.js` | Проверка данных и передача расходов/пробега в слой данных. |
| `src/data/voice-transcript-reviews.js` | Временное состояние проверки распознанного текста. |
| `src/data/voice-processing-locks.js` | Атомарная блокировка параллельной обработки одного пользователя. |
| `src/data/voice-operation-receipts.js` | Идемпотентность по Telegram `file_unique_id`, не по тексту команды или сумме. |
| `test/telegram/voice-assistant.test.js` и остальные voice tests | Проверки оркестрации, распознавания, разбора и persistence. |

## Поток обработки

1. Worker принимает только личные сообщения Telegram.
2. `prepareVoiceMessage` получает блокировку на пользователя. Пока голосовая задача выполняется, новые задачи этого пользователя получают сообщение о занятости.
3. Голосовой файл скачивается из Telegram и передаётся Whisper. Аудио не записывается в D1.
4. Whisper автоматически определяет язык произнесённой команды; язык интерфейса не передаётся как принудительная подсказка. Ответы при этом формируются на выбранном языке интерфейса. Распознанный текст временно показывается пользователю. Он может продолжить, исправить текст или отменить.
5. После принятия текста парсер возвращает intent и данные. Парсер не меняет автомобильные данные.
6. Для поддерживаемого изменения Worker показывает карточку подтверждения. Карточка действует 3 минуты.
7. После подтверждения модуль вызывает application service, а тот выполняет атомарную запись с idempotency receipt.
8. Ответ и клавиатура проходят через существующий механизм сохранения/повтора ответа Telegram.

## Хранение и защита

- Временная расшифровка хранится отдельно от обычного `user_states`, чтобы не перезаписывать уже открытый ручной сценарий.
- В receipt хранится только Telegram `file_unique_id`, владелец, тип операции и технический статус. Аудио и текст команды в receipt не хранятся.
- Блокировка обработки имеет ограниченный срок действия и освобождается по token.
- Расход/пробег записывается только после явного подтверждения.
- Повтор того же файла не должен создавать вторую запись. Разные файлы с одинаковыми суммами не считаются дублями.
- Удаление авто, регистрация авто и изменение важных характеристик авто голосом не выполняются.

## Что сейчас реализовано

- Расшифровка голосового сообщения.
- Проверка и исправление распознанного текста.
- Первый детерминированный набор intent на русском, казахском и английском.
- Некоторые read-only переходы в существующие разделы.
- Подтверждаемое добавление расхода.
- Подтверждаемое обновление полного текущего показания пробега.
- Команды прибавления пройденного расстояния пока безопасно блокируются с пояснением; они не превращаются в новое показание одометра.
- Защита от повторной обработки файла и параллельных voice-задач.

## Что ещё не готово

- Полный голосовой сценарий обслуживания, документов и напоминаний.
- Полноценное продолжение уточняющего диалога с сохранением контекста после вопроса.
- Отдельный rate limit по числу запросов за период. Сейчас есть только блокировка параллельных задач; конкретный лимит не задан и не включён.
- Различение прямого показания одометра и команды прибавить пройденное расстояние (например, «проехал ещё 200 км»). До реализации таких фраз голосовой parser не должен трактовать их как готовое обновление пробега.
- Полный набор согласованных с владельцем команд, синонимов и смешанной речи.
- Персональный словарь подтверждённых исправлений и интерфейс просмотра/удаления правил.
- Подтверждённая обработка нескольких команд в одной фразе.
- Восстановление именно пользовательского результата, если запись прошла, а отправка/сохранение ответа не удалась на границе между операцией и ответом. Дедупликация защищает данные от повторной записи, но в редком сбое пользователь может получить не идеальное пояснение результата. Это отдельный reliability-пункт перед расширением голосового охвата.

## Роль worker.js

`worker.js` остаётся входной точкой Telegram и отвечает за общие меню и маршрутизацию. Он не импортирует внутренние модули распознавания, разбора, transcript-review, voice-lock или voice-receipt напрямую. Голосовые подсказки, карточки подтверждения и обработка подтверждения находятся в `src/telegram/voice-assistant.js`; Worker передаёт модулю существующие локализованные клавиатуры и callback сохранения состояния.

При добавлении новых intent не следует разбрасывать SQL-запросы и отдельные правила по Worker. Новые действия добавляются в voice-модуль и используют существующие application services.

## Проверки перед будущим тестовым выпуском

1. Сверить D1 schema с SQL, который уже использует приложение: в частности, расходы уже ожидают поля `vehicle_id` и `telegram_update_id`. Исторические SQL-файлы миграций в репозитории не являются полной копией фактической схемы текущей базы.
2. Проверить последовательность и применимость миграций `008`–`011` на отдельной тестовой D1-копии после сверки схемы. Не применять их к production.
3. Провести интеграционные сценарии с реальным Telegram test bot: распознавание, исправление, отмена, подтверждение, повтор того же voice file, тайм-аут карточки, AI unavailable, Telegram send failure.
4. Отдельно проверить, что обычные текстовые/кнопочные сценарии работают, когда Workers AI недоступен.
5. До выпуска согласовать с владельцем каталог команд, тексты уведомлений, подтверждения, уточнения, сроки и получателей.

Никакие миграции из этой ветки не применялись в Cloudflare. Merge и deployment требуют отдельного согласования.


## Additional safeguards added during the final review

- The voice odometer write is monotonic. The SQL update compares the proposed value with the currently stored mileage inside the same D1 batch; a lower value is rejected even if the odometer changed after the confirmation card was shown.
- A rejected lower reading reports the current stored reading and removes the pending operation receipt so the user can correct the command and retry.
- Temporary transcript-review text expires after 10 minutes. Expired review text is deleted when the user next opens the voice inbox and is not passed to the command parser; a scheduled cleanup also physically removes abandoned expired reviews.
- Speech-recognition and Telegram download errors are presented in the user's interface language (Russian, Kazakh or English), without exposing internal error details.
- Expense amounts support common shorthand such as "15к", "15 тысяч", "15 тыс", "15 мың" and "15 thousand"; these are normalized before the confirmation card is built.


## Language and date handling

- A clear spoken target language (Russian, Kazakh or English) is applied immediately without an extra confirmation; a generic “change language” request still opens the existing language-selection menu.
- Voice expense proposals understand today/yesterday/day-before-yesterday in Russian, Kazakh and English, plus explicit DD.MM.YYYY-style dates. The resolved date is displayed on the confirmation card and preserved through the final write.
- Vague periods such as “last week” are not guessed; the assistant asks the user to repeat the command with a specific date.
