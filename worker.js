
export default {
  async fetch(request, env) {
    if (request.method === "GET") {
      return new Response("Автомобильный помощник работает!");
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }

    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
      return new Response("Forbidden", { status: 403 });
    }

    if (!env.BOT_TOKEN || !env.DB) {
      return new Response("BOT_TOKEN или DB не настроены", { status: 500 });
    }

    let updateId = null;
    let updateClaimed = false;
    let updateHandled = false;

    try {
      const update = await request.json();

      // Регистрируем обновление до обработки, чтобы параллельный повтор не запустил её второй раз.
      if (Number.isInteger(update.update_id)) {
        updateId = update.update_id;
        const dedupeResult = await env.DB.prepare(
          "INSERT OR IGNORE INTO processed_updates (update_id) VALUES (?)"
        ).bind(updateId).run();

        if (dedupeResult.meta && dedupeResult.meta.changes === 0) {
          return new Response("OK");
        }

        updateClaimed = true;
      }

      const message = update.message;

      if (!message || !message.chat) {
        return new Response("OK");
      }

      const chatId = message.chat.id;
      const userId = String(chatId);
      const text = (message.text || "").trim();

      const mainKeyboard = {
        keyboard: [
          [{ text: "🚗 Мой автомобиль" }],
          [{ text: "🔧 Обслуживание" }, { text: "💰 Расходы" }],
          [{ text: "⏰ Напоминания" }, { text: "📋 Документы" }],
          [{ text: "✏️ Изменить автомобиль" }]
        ],
        resize_keyboard: true
      };

      const maintenanceKeyboard = {
        keyboard: [
          [{ text: "➕ Добавить обслуживание" }],
          [{ text: "📖 История обслуживания" }],
          [{ text: "⬅️ Главное меню" }]
        ],
        resize_keyboard: true
      };

      const expensesKeyboard = {
        keyboard: [
          [{ text: "➕ Добавить расход" }],
          [{ text: "📖 История расходов" }, { text: "📊 Итоги расходов" }],
          [{ text: "⬅️ Главное меню" }]
        ],
        resize_keyboard: true
      };

      const expenseCategoryKeyboard = {
        keyboard: [
          [{ text: "⛽ Топливо" }, { text: "🔧 Ремонт" }],
          [{ text: "🔩 Запчасти" }, { text: "📦 Другое" }],
          [{ text: "/cancel" }]
        ],
        resize_keyboard: true
      };

      const remindersKeyboard = {
        keyboard: [
          [{ text: "➕ Добавить напоминание" }],
          [{ text: "📖 Список напоминаний" }],
          [{ text: "⬅️ Главное меню" }]
        ],
        resize_keyboard: true
      };

      const documentsKeyboard = {
        keyboard: [
          [{ text: "➕ Добавить документ" }],
          [{ text: "📖 Список документов" }],
          [{ text: "⬅️ Главное меню" }]
        ],
        resize_keyboard: true
      };

      const documentTypeKeyboard = {
        keyboard: [
          [{ text: "🛡️ Страховка" }, { text: "🔍 Техосмотр" }],
          [{ text: "📄 Техпаспорт автомобиля" }],
          [{ text: "🪪 Водительское удостоверение" }],
          [{ text: "/cancel" }]
        ],
        resize_keyboard: true
      };

      const sendReply = async (reply, keyboard = mainKeyboard) => {
        const response = await fetch(
          "https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: chatId,
              text: reply,
              reply_markup: keyboard
            })
          }
        );

        if (!response.ok) {
          throw new Error("Telegram sendMessage вернул HTTP " + response.status);
        }

        const result = await response.json();
        if (!result.ok) {
          throw new Error("Telegram не принял сообщение: " + (result.description || "неизвестная ошибка"));
        }
      };

      const saveState = async (step, data) => {
        await env.DB.prepare(
          "INSERT INTO user_states (telegram_id, step, data) VALUES (?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET step = excluded.step, data = excluded.data"
        ).bind(userId, step, JSON.stringify(data)).run();
      };

      let reply = "Выбери нужный раздел в меню.";
      let keyboard = mainKeyboard;

      if (text === "/start") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        reply = "Привет! Я твой автомобильный помощник. 🚙\n\nЯ помогу следить за обслуживанием машины, расходами и документами.";

      } else if (text === "/cancel") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        reply = "Текущая операция отменена. Выбери нужный раздел.";

      } else if (text === "⬅️ Главное меню") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        reply = "Главное меню. Выбери нужный раздел.";

      } else if (text === "🔧 Обслуживание") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        reply = "🔧 Раздел обслуживания\n\nЗдесь можно записывать ремонт, замену масла, фильтров, тормозов и другие работы.";
        keyboard = maintenanceKeyboard;

      } else if (text === "➕ Добавить обслуживание") {
        await saveState("service_name", {});

        reply = "➕ Новая запись об обслуживании.\n\nНапиши, какую работу выполнили.\n\nНапример: замена масла и масляного фильтра.\n\nДля отмены отправь /cancel.";

      } else if (text === "📖 История обслуживания") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        const result = await env.DB.prepare(
          "SELECT service_name, service_date, mileage, cost, notes FROM maintenance WHERE telegram_id = ? ORDER BY id DESC LIMIT 20"
        ).bind(userId).all();

        const records = result.results || [];

        if (records.length === 0) {
          reply = "📖 История обслуживания пока пуста.\n\nНажми «➕ Добавить обслуживание», чтобы записать первую работу.";
        } else {
          reply = "📖 История обслуживания:\n\n";

          records.forEach((item, index) => {
            reply += (index + 1) + ". " + item.service_name +
              "\nДата: " + (item.service_date || "не указана") +
              "\nПробег: " + (item.mileage === null ? "не указан" : item.mileage + " км") +
              "\nСтоимость: " + (item.cost === null ? "не указана" : item.cost + " тг");

            if (item.notes) {
              reply += "\nПримечание: " + item.notes;
            }

            reply += "\n\n";
          });
        }

        keyboard = maintenanceKeyboard;

      } else if (
        text === "🚗 Мой автомобиль" ||
        text === "✏️ Изменить автомобиль"
      ) {
        // Выход из незавершённой анкеты при открытии или изменении автомобиля.
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        const car = await env.DB.prepare(
          "SELECT brand, model, year, engine, engine_volume, mileage FROM vehicles WHERE telegram_id = ?"
        ).bind(userId).first();

        if (car && text === "🚗 Мой автомобиль") {
          reply = "🚗 Твой автомобиль:\n\nМарка: " + (car.brand || "—") +
            "\nМодель: " + (car.model || "—") +
            "\nГод: " + (car.year || "—") +
            "\nДвигатель: " + (car.engine || "—") +
            "\nОбъём двигателя: " + (car.engine_volume === null ? "—" : car.engine_volume) +
            "\nПробег: " + (car.mileage === null ? "—" : car.mileage + " км") +
            "\n\nЧтобы изменить данные, нажми «✏️ Изменить автомобиль».";
        } else {
          await saveState("brand", {});
          reply = "Давай добавим твой автомобиль! 🚗\n\nНапиши марку автомобиля (например, Mitsubishi). Для отмены отправь /cancel.";
        }

      } else if (text === "💰 Расходы") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "💰 Учёт расходов на автомобиль.\n\nЗдесь можно добавлять расходы, смотреть историю и общую сумму.";
        keyboard = expensesKeyboard;

      } else if (text === "➕ Добавить расход") {
        await saveState("expense_category", {});
        reply = "➕ Новая запись о расходе.\n\nВыбери категорию расхода.";
        keyboard = expenseCategoryKeyboard;

      } else if (text === "📖 История расходов") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        const result = await env.DB.prepare(
          "SELECT category, expense_date, amount, notes FROM expenses WHERE telegram_id = ? ORDER BY id DESC LIMIT 20"
        ).bind(userId).all();
        const records = result.results || [];

        if (records.length === 0) {
          reply = "📖 История расходов пока пуста.\n\nНажми «➕ Добавить расход», чтобы записать первую трату.";
        } else {
          reply = "📖 Последние расходы:\n\n";
          records.forEach((item, index) => {
            reply += (index + 1) + ". " + item.category +
              "\nДата: " + item.expense_date +
              "\nСумма: " + Number(item.amount).toLocaleString("ru-RU") + " тг";
            if (item.notes) reply += "\nКомментарий: " + item.notes;
            reply += "\n\n";
          });
        }
        keyboard = expensesKeyboard;

      } else if (text === "📊 Итоги расходов") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        const result = await env.DB.prepare(
          "SELECT category, SUM(amount) AS total FROM expenses WHERE telegram_id = ? GROUP BY category ORDER BY total DESC"
        ).bind(userId).all();
        const totals = result.results || [];
        const overall = totals.reduce((sum, item) => sum + Number(item.total || 0), 0);

        if (totals.length === 0) {
          reply = "📊 Пока нет записанных расходов.";
        } else {
          reply = "📊 Итоги расходов за всё время:\n\n";
          totals.forEach(item => {
            reply += item.category + ": " + Number(item.total).toLocaleString("ru-RU") + " тг\n";
          });
          reply += "\nВсего: " + overall.toLocaleString("ru-RU") + " тг";
        }
        keyboard = expensesKeyboard;

      } else if (text === "⏰ Напоминания") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "⏰ Напоминания по автомобилю.\n\nЯ предупрежу тебя за 3 дня до события и повторю напоминание в сам день.";
        keyboard = remindersKeyboard;

      } else if (text === "➕ Добавить напоминание") {
        await saveState("reminder_title", {});
        reply = "Напиши, о чём напомнить.\n\nНапример: замена масла, техосмотр или окончание страховки.\n\nДля отмены отправь /cancel.";
        keyboard = remindersKeyboard;

      } else if (text === "📖 Список напоминаний") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        const result = await env.DB.prepare(
          "SELECT title, reminder_date FROM reminders WHERE telegram_id = ? AND reminder_date >= date('now', '+5 hours') ORDER BY reminder_date ASC LIMIT 30"
        ).bind(userId).all();
        const records = result.results || [];

        if (records.length === 0) {
          reply = "📖 Активных напоминаний пока нет.\n\nНажми «➕ Добавить напоминание», чтобы создать первое.";
        } else {
          reply = "📖 Твои напоминания:\n\n";
          records.forEach((item, index) => {
            const parts = item.reminder_date.split("-");
            const displayDate = parts[2] + "." + parts[1] + "." + parts[0];
            reply += (index + 1) + ". " + item.title + "\nДата: " + displayDate + "\n\n";
          });
        }
        keyboard = remindersKeyboard;

      } else if (text === "📋 Документы") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "📋 Документы автомобиля. Здесь можно хранить сроки страховки, техосмотра, техпаспорта и водительского удостоверения.";
        keyboard = documentsKeyboard;

      } else if (text === "➕ Добавить документ") {
        await saveState("document_type", {});
        reply = "Выбери документ, который хочешь добавить.";
        keyboard = documentTypeKeyboard;

      } else if (text === "📖 Список документов") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();

        const result = await env.DB.prepare(
          "SELECT document_type, expiry_date, notes FROM documents WHERE telegram_id = ? ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END, expiry_date ASC, id DESC LIMIT 30"
        ).bind(userId).all();
        const records = result.results || [];

        if (records.length === 0) {
          reply = "📖 Список документов пока пуст. Нажми «➕ Добавить документ», чтобы сохранить первый документ.";
        } else {
          reply = "📖 Твои документы:\n\n";
          records.forEach((item, index) => {
            let displayDate = "Без срока окончания";
            if (item.expiry_date) {
              const parts = item.expiry_date.split("-");
              displayDate = parts[2] + "." + parts[1] + "." + parts[0];
            }
            reply += (index + 1) + ". " + item.document_type +
              "\nСрок действия: " + displayDate;
            if (item.notes) reply += "\nПримечание: " + item.notes;
            reply += "\n\n";
          });
        }
        keyboard = documentsKeyboard;

      } else {
        const state = await env.DB.prepare(
          "SELECT step, data FROM user_states WHERE telegram_id = ?"
        ).bind(userId).first();

        if (state) {
          const data = JSON.parse(state.data || "{}");

          if (state.step === "expense_category") {
            const categories = ["⛽ Топливо", "🔧 Ремонт", "🔩 Запчасти", "📦 Другое"];
            if (!categories.includes(text)) {
              reply = "Выбери категорию кнопкой: топливо, ремонт, запчасти или другое.";
              keyboard = expenseCategoryKeyboard;
            } else {
              data.category = text;
              await saveState("expense_date", data);
              reply = "Укажи дату расхода в формате ДД.ММ.ГГГГ.\n\nНапример: 22.12.2026.";
              keyboard = expensesKeyboard;
            }

          } else if (state.step === "expense_date") {
            const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
            if (!match) {
              reply = "Укажи дату в формате ДД.ММ.ГГГГ, например 22.12.2026.";
            } else {
              const day = Number(match[1]);
              const month = Number(match[2]);
              const year = Number(match[3]);
              const date = new Date(Date.UTC(year, month - 1, day));
              if (
                date.getUTCFullYear() !== year ||
                date.getUTCMonth() !== month - 1 ||
                date.getUTCDate() !== day
              ) {
                reply = "Такой даты не существует. Проверь её и напиши снова.";
              } else {
                data.expense_date = text;
                await saveState("expense_amount", data);
                reply = "Укажи сумму расхода в тенге цифрами.\n\nНапример: 15000.";
              }
            }

          } else if (state.step === "expense_amount") {
            const amount = Number(text.replace(/\s/g, "").replace(",", "."));
            if (!Number.isFinite(amount) || amount <= 0) {
              reply = "Сумма должна быть больше нуля. Напиши её цифрами, например 15000.";
            } else {
              data.amount = amount;
              await saveState("expense_notes", data);
              reply = "Добавить комментарий? Например: 40 литров, АИ-92.\n\nЕсли комментария нет, напиши «нет».";
            }

          } else if (state.step === "expense_notes") {
            data.notes = text.toLowerCase() === "нет" ? "" : text;
            await env.DB.prepare(
              "INSERT INTO expenses (telegram_id, category, expense_date, amount, notes) VALUES (?, ?, ?, ?, ?)"
            ).bind(userId, data.category, data.expense_date, data.amount, data.notes).run();

            await env.DB.prepare(
              "DELETE FROM user_states WHERE telegram_id = ?"
            ).bind(userId).run();

            reply = "✅ Расход сохранён!\n\nКатегория: " + data.category +
              "\nДата: " + data.expense_date +
              "\nСумма: " + Number(data.amount).toLocaleString("ru-RU") + " тг" +
              (data.notes ? "\nКомментарий: " + data.notes : "");
            keyboard = expensesKeyboard;

          } else if (state.step === "reminder_title") {
            if (!text || text.length > 120) {
              reply = "Напиши название напоминания (не более 120 символов).";
            } else {
              data.title = text;
              await saveState("reminder_date", data);
              reply = "На какую дату поставить напоминание?\n\nУкажи дату в формате ДД.ММ.ГГГГ. Например: 25.12.2026.";
              keyboard = remindersKeyboard;
            }

          } else if (state.step === "reminder_date") {
            const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
            if (!match) {
              reply = "Укажи дату в формате ДД.ММ.ГГГГ, например 25.12.2026.";
              keyboard = remindersKeyboard;
            } else {
              const day = Number(match[1]);
              const month = Number(match[2]);
              const year = Number(match[3]);
              const date = new Date(Date.UTC(year, month - 1, day));
              const isoDate = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
              const today = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);

              if (
                date.getUTCFullYear() !== year ||
                date.getUTCMonth() !== month - 1 ||
                date.getUTCDate() !== day
              ) {
                reply = "Такой даты не существует. Проверь её и напиши снова.";
                keyboard = remindersKeyboard;
              } else if (isoDate < today) {
                reply = "Дата уже прошла. Укажи сегодняшнюю или будущую дату.";
                keyboard = remindersKeyboard;
              } else {
                await env.DB.prepare(
                  "INSERT INTO reminders (telegram_id, title, reminder_date) VALUES (?, ?, ?)"
                ).bind(userId, data.title, isoDate).run();

                await env.DB.prepare(
                  "DELETE FROM user_states WHERE telegram_id = ?"
                ).bind(userId).run();

                reply = "✅ Напоминание сохранено!\n\nСобытие: " + data.title +
                  "\nДата: " + text +
                  "\n\nЯ напомню за 3 дня и повторю в сам день.";
                keyboard = remindersKeyboard;
              }
            }

          } else if (state.step === "document_type") {
            const documentTypes = [
              "🛡️ Страховка",
              "🔍 Техосмотр",
              "📄 Техпаспорт автомобиля",
              "🪪 Водительское удостоверение"
            ];
            if (!documentTypes.includes(text)) {
              reply = "Выбери документ одной из кнопок.";
              keyboard = documentTypeKeyboard;
            } else {
              data.document_type = text;
              await saveState("document_date", data);
              reply = "Укажи дату окончания действия документа в формате ДД.ММ.ГГГГ.\n\nЕсли у документа нет срока окончания (например, техпаспорт), напиши «без срока».";
              keyboard = documentsKeyboard;
            }

          } else if (state.step === "document_date") {
            if (text.toLowerCase() === "без срока") {
              data.expiry_date = null;
              await saveState("document_notes", data);
              reply = "Добавить примечание? Например: номер полиса или серия документа.\n\nЕсли примечаний нет, напиши «нет».";
              keyboard = documentsKeyboard;
            } else {
              const match = /^(\\d{2})\\.(\\d{2})\\.(\\d{4})$/.exec(text);
              if (!match) {
                reply = "Укажи дату в формате ДД.ММ.ГГГГ или напиши «без срока».";
                keyboard = documentsKeyboard;
              } else {
                const day = Number(match[1]);
                const month = Number(match[2]);
                const year = Number(match[3]);
                const date = new Date(Date.UTC(year, month - 1, day));
                const isoDate = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
                const today = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
                if (
                  date.getUTCFullYear() !== year ||
                  date.getUTCMonth() !== month - 1 ||
                  date.getUTCDate() !== day
                ) {
                  reply = "Такой даты не существует. Проверь её и напиши снова.";
                } else if (isoDate < today) {
                  reply = "Срок уже прошёл. Укажи сегодняшнюю или будущую дату.";
                } else {
                  data.expiry_date = isoDate;
                  await saveState("document_notes", data);
                  reply = "Добавить примечание? Например: номер полиса или серия документа.\n\nЕсли примечаний нет, напиши «нет».";
                }
                keyboard = documentsKeyboard;
              }
            }

          } else if (state.step === "document_notes") {
            data.notes = text.toLowerCase() === "нет" ? "" : text;
            await env.DB.prepare(
              "INSERT INTO documents (telegram_id, document_type, expiry_date, notes) VALUES (?, ?, ?, ?)"
            ).bind(userId, data.document_type, data.expiry_date, data.notes).run();

            await env.DB.prepare(
              "DELETE FROM user_states WHERE telegram_id = ?"
            ).bind(userId).run();

            let displayDate = "без срока окончания";
            if (data.expiry_date) {
              const parts = data.expiry_date.split("-");
              displayDate = parts[2] + "." + parts[1] + "." + parts[0];
            }
            reply = "✅ Документ сохранён!\n\nДокумент: " + data.document_type +
              "\nСрок действия: " + displayDate +
              (data.notes ? "\nПримечание: " + data.notes : "") +
              (data.expiry_date ? "\n\nЯ напомню за 3 дня до окончания и повторю в день окончания." : "");
            keyboard = documentsKeyboard;

          } else if (state.step === "brand") {
            data.brand = text;
            await saveState("model", data);
            reply = "Записал марку: " + text + ".\nТеперь напиши модель автомобиля.";

          } else if (state.step === "model") {
            data.model = text;
            await saveState("year", data);
            reply = "Хорошо. Теперь напиши год выпуска автомобиля, например 2012.";

          } else if (state.step === "year") {
            const year = Number(text);

            if (!Number.isInteger(year) || year < 1900 || year > 2100) {
              reply = "Напиши год выпуска цифрами, например 2012.";
            } else {
              data.year = year;
              await saveState("engine", data);
              reply = "Какой двигатель установлен? Например: бензин 2.4 или дизель 3.2.";
            }

          } else if (state.step === "engine") {
            data.engine = text;
            await saveState("engine_volume", data);
            reply = "Укажи объём двигателя в литрах, например 2.4. Если не знаешь, напиши «нет».";

          } else if (state.step === "engine_volume") {
            if (text.toLowerCase() === "нет") {
              data.engine_volume = null;
              await saveState("mileage", data);
              reply = "Какой сейчас пробег автомобиля? Напиши число в километрах.";
            } else {
              const volume = Number(text.replace(",", "."));

              if (!Number.isFinite(volume) || volume < 0 || volume > 20) {
                reply = "Напиши объём числом, например 2.4, или слово «нет».";
              } else {
                data.engine_volume = volume;
                await saveState("mileage", data);
                reply = "Какой сейчас пробег автомобиля? Напиши число в километрах.";
              }
            }

          } else if (state.step === "mileage") {
            const mileage = Number(text.replace(/\s/g, ""));

            if (!Number.isInteger(mileage) || mileage < 0) {
              reply = "Напиши пробег целым числом километров, например 185000.";
            } else {
              data.mileage = mileage;

              await env.DB.prepare(
                "INSERT INTO vehicles (telegram_id, brand, model, year, engine, engine_volume, mileage) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET brand = excluded.brand, model = excluded.model, year = excluded.year, engine = excluded.engine, engine_volume = excluded.engine_volume, mileage = excluded.mileage"
              ).bind(
                userId,
                data.brand,
                data.model,
                data.year,
                data.engine,
                data.engine_volume,
                data.mileage
              ).run();

              await env.DB.prepare(
                "DELETE FROM user_states WHERE telegram_id = ?"
              ).bind(userId).run();

              reply = "Готово! 🚙 Автомобиль сохранён.\n\n" +
                data.brand + " " + data.model +
                "\nГод: " + data.year +
                "\nДвигатель: " + data.engine +
                "\nОбъём: " + (data.engine_volume === null ? "не указан" : data.engine_volume + " л") +
                "\nПробег: " + data.mileage + " км";
            }

          } else if (state.step === "service_name") {
            data.service_name = text;
            await saveState("service_date", data);
            reply = "Напиши дату выполнения работы.\n\nНапример: 21.12.2026.";

          } else if (state.step === "service_date") {
            const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);

            if (!match) {
              reply = "Укажи дату в формате ДД.ММ.ГГГГ, например 21.12.2026.";
            } else {
              const day = Number(match[1]);
              const month = Number(match[2]);
              const year = Number(match[3]);
              const date = new Date(Date.UTC(year, month - 1, day));

              if (
                date.getUTCFullYear() !== year ||
                date.getUTCMonth() !== month - 1 ||
                date.getUTCDate() !== day
              ) {
                reply = "Такой даты не существует. Проверь дату и напиши её в формате ДД.ММ.ГГГГ.";
              } else {
                data.service_date = text;
                await saveState("service_mileage", data);
                reply = "Укажи пробег автомобиля на момент обслуживания в километрах.";
              }
            }

          } else if (state.step === "service_mileage") {
            const mileage = Number(text.replace(/\s/g, ""));

            if (!Number.isInteger(mileage) || mileage < 0) {
              reply = "Напиши пробег целым числом, например 185000.";
            } else {
              data.mileage = mileage;
              await saveState("service_cost", data);
              reply = "Сколько стоило обслуживание в тенге?\n\nНапиши сумму цифрами. Если работа была бесплатной, напиши 0.";
            }

          } else if (state.step === "service_cost") {
            const cost = Number(text.replace(/\s/g, "").replace(",", "."));

            if (!Number.isFinite(cost) || cost < 0) {
              reply = "Напиши стоимость цифрами, например 15000.";
            } else {
              data.cost = cost;
              await saveState("service_notes", data);
              reply = "Добавить примечание?\n\nНапример: использовано масло 5W-30.\n\nЕсли примечаний нет, напиши «нет».";
            }

          } else if (state.step === "service_notes") {
            data.notes = text.toLowerCase() === "нет" ? "" : text;

            await env.DB.prepare(
              "INSERT OR IGNORE INTO maintenance (telegram_id, service_name, service_date, mileage, cost, notes, telegram_update_id) VALUES (?, ?, ?, ?, ?, ?, ?)"
            ).bind(
              userId,
              data.service_name,
              data.service_date,
              data.mileage,
              data.cost,
              data.notes,
              updateId
            ).run();

            await env.DB.prepare(
              "DELETE FROM user_states WHERE telegram_id = ?"
            ).bind(userId).run();

            reply = "✅ Запись об обслуживании сохранена!\n\n" +
              "Работа: " + data.service_name +
              "\nДата: " + data.service_date +
              "\nПробег: " + data.mileage + " км" +
              "\nСтоимость: " + data.cost + " тг" +
              (data.notes ? "\nПримечание: " + data.notes : "");

            keyboard = maintenanceKeyboard;

          } else {
            await env.DB.prepare(
              "DELETE FROM user_states WHERE telegram_id = ?"
            ).bind(userId).run();

            reply = "Состояние операции сброшено. Выбери нужный раздел.";
          }

        } else {
          reply = "Не совсем понял. Выбери команду в меню или отправь /start.";
        }
      }

      // Все изменения в базе для этого обновления завершены.
      updateHandled = true;

      await sendReply(reply, keyboard);
      return new Response("OK");

    } catch (error) {
      console.error("Ошибка автомобильного помощника:", error);

      // При сбое освобождаем ID: Telegram сможет повторить доставку обновления.
      if (updateClaimed && !updateHandled && updateId !== null) {
        try {
          await env.DB.prepare(
            "DELETE FROM processed_updates WHERE update_id = ?"
          ).bind(updateId).run();
        } catch (cleanupError) {
          console.error("Не удалось освободить update_id:", cleanupError);
        }
      }

      return new Response("Error", { status: 500 });
    }
  },

  async scheduled(controller, env) {
    if (!env.BOT_TOKEN || !env.DB) {
      console.error("BOT_TOKEN или DB не настроены для отправки напоминаний.");
      return;
    }

    const today = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const plusThree = new Date(Date.parse(today + "T00:00:00Z") + 3 * 86400000)
      .toISOString().slice(0, 10);

    const sendReminder = async (item, message, flagColumn) => {
      const response = await fetch(
        "https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: item.telegram_id, text: message })
        }
      );
      const result = await response.json();
      if (!response.ok || !result.ok) {
        throw new Error("Не удалось отправить напоминание: " + (result.description || response.status));
      }
      await env.DB.prepare(
        "UPDATE reminders SET " + flagColumn + " = 1 WHERE id = ?"
      ).bind(item.id).run();
    };

    const sendDocumentNotice = async (item, message, flagColumn) => {
      const response = await fetch(
        "https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: item.telegram_id, text: message })
        }
      );
      const result = await response.json();
      if (!response.ok || !result.ok) {
        throw new Error("Не удалось отправить уведомление о документе: " + (result.description || response.status));
      }
      await env.DB.prepare(
        "UPDATE documents SET " + flagColumn + " = 1 WHERE id = ?"
      ).bind(item.id).run();
    };

    const expiringDocuments = await env.DB.prepare(
      "SELECT id, telegram_id, document_type, expiry_date FROM documents WHERE expiry_date = ? AND notified_before = 0"
    ).bind(plusThree).all();

    for (const item of (expiringDocuments.results || [])) {
      try {
        const [year, month, day] = item.expiry_date.split("-");
        await sendDocumentNotice(
          item,
          "⏰ Через 3 дня заканчивается срок действия документа!\n\n" + item.document_type +
            "\nДата окончания: " + day + "." + month + "." + year +
            "\n\nПроверь, нужно ли его продлить.",
          "notified_before"
        );
      } catch (error) {
        console.error("Ошибка отправки предварительного уведомления о документе:", error);
      }
    }

    const documentsDue = await env.DB.prepare(
      "SELECT id, telegram_id, document_type, expiry_date FROM documents WHERE expiry_date = ? AND notified_on_day = 0"
    ).bind(today).all();

    for (const item of (documentsDue.results || [])) {
      try {
        const [year, month, day] = item.expiry_date.split("-");
        await sendDocumentNotice(
          item,
          "🔔 Сегодня заканчивается срок действия документа!\n\n" + item.document_type +
            "\nДата окончания: " + day + "." + month + "." + year +
            "\n\nНе забудь проверить или продлить документ.",
          "notified_on_day"
        );
      } catch (error) {
        console.error("Ошибка отправки напоминания в день окончания документа:", error);
      }
    }

    const upcoming = await env.DB.prepare(
      "SELECT id, telegram_id, title, reminder_date FROM reminders WHERE reminder_date = ? AND notified_before = 0"
    ).bind(plusThree).all();

    for (const item of (upcoming.results || [])) {
      try {
        const [year, month, day] = item.reminder_date.split("-");
        await sendReminder(
          item,
          "⏰ Напоминание через 3 дня!\n\n" + item.title +
            "\nДата: " + day + "." + month + "." + year +
            "\n\nЕсть время подготовиться.",
          "notified_before"
        );
      } catch (error) {
        console.error("Ошибка отправки предварительного напоминания:", error);
      }
    }

    const due = await env.DB.prepare(
      "SELECT id, telegram_id, title, reminder_date FROM reminders WHERE reminder_date = ? AND notified_on_day = 0"
    ).bind(today).all();

    for (const item of (due.results || [])) {
      try {
        await sendReminder(
          item,
          "🔔 Сегодня запланировано событие!\n\n" + item.title +
            "\nНе забудь!",
          "notified_on_day"
        );
      } catch (error) {
        console.error("Ошибка отправки напоминания на день события:", error);
      }
    }
  }
};
