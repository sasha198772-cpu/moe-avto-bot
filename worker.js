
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
        reply = "Здесь будем учитывать расходы на топливо, ремонт и запчасти.";

      } else if (text === "⏰ Напоминания") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "Здесь будут напоминания о ТО, страховке и других важных датах.";

      } else if (text === "📋 Документы") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "Здесь будем следить за сроками документов автомобиля.";

      } else {
        const state = await env.DB.prepare(
          "SELECT step, data FROM user_states WHERE telegram_id = ?"
        ).bind(userId).first();

        if (state) {
          const data = JSON.parse(state.data || "{}");

          if (state.step === "brand") {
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
  }
};
