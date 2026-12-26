var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
var __defProp2 = Object.defineProperty;
var __name2 = /* @__PURE__ */ __name((target, value) => __defProp2(target, "name", { value, configurable: true }), "__name");
var worker_default = {
  async fetch(request, env) {
    if (request.method === "GET") {
      return new Response("\u0410\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\u043D\u044B\u0439 \u043F\u043E\u043C\u043E\u0449\u043D\u0438\u043A \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442!");
    }
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }
    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
      return new Response("Forbidden", { status: 403 });
    }
    if (!env.BOT_TOKEN || !env.DB) {
      return new Response("BOT_TOKEN \u0438\u043B\u0438 DB \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u044B", { status: 500 });
    }
    let updateId = null;
    let updateClaimed = false;
    let updateHandled = false;
    try {
      const update = await request.json();
      const message = update.message;
      const isPrivateMessage = Boolean(
        message && message.chat && message.chat.type === "private" && message.from && message.from.id === message.chat.id
      );
      if (Number.isInteger(update.update_id)) {
        updateId = update.update_id;
        const dedupeResult = await env.DB.prepare(
          "INSERT OR IGNORE INTO processed_updates (update_id) VALUES (?)"
        ).bind(updateId).run();
        if (dedupeResult.meta && dedupeResult.meta.changes === 0) {
          if (!isPrivateMessage) {
            return new Response("OK");
          }
          const cached = await env.DB.prepare(
            "SELECT chat_id, response_text, response_markup, processed_at FROM processed_updates WHERE update_id = ?"
          ).bind(updateId).first();
          if (!cached || !cached.response_text || !cached.chat_id || !cached.response_markup) {
            const claimedAt = cached && cached.processed_at ? Date.parse(cached.processed_at.replace(" ", "T") + "Z") : NaN;
            if (Number.isFinite(claimedAt) && Date.now() - claimedAt > 12e4) {
              return new Response("OK");
            }
            return new Response("\u041E\u0442\u0432\u0435\u0442 \u0435\u0449\u0451 \u0433\u043E\u0442\u043E\u0432\u0438\u0442\u0441\u044F", { status: 500 });
          }
          const replayIsPhoto = cached.response_text.startsWith("__TG_PHOTO__");
          const replayBody = replayIsPhoto ? cached.response_text.slice(12) : cached.response_text;
          const replayPhotoEnd = replayIsPhoto ? replayBody.indexOf("\n") : -1;
          const replayPhoto = replayIsPhoto ? replayBody.slice(0, replayPhotoEnd) : null;
          const replayContent = replayIsPhoto ? replayBody.slice(replayPhotoEnd + 1) : replayBody;
          const replayIsHtml = replayContent.startsWith("__TG_HTML__\n");
          const replayText = replayIsHtml ? replayContent.slice(12) : replayContent;
          const replayPayload = replayIsPhoto
            ? { chat_id: cached.chat_id, photo: replayPhoto, caption: replayText, reply_markup: JSON.parse(cached.response_markup) }
            : { chat_id: cached.chat_id, text: replayText, reply_markup: JSON.parse(cached.response_markup) };
          if (replayIsHtml) replayPayload.parse_mode = "HTML";
          const replayResponse = await fetch(
            "https://api.telegram.org/bot" + env.BOT_TOKEN + (replayIsPhoto ? "/sendPhoto" : "/sendMessage"),
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(replayPayload)
            }
          );
          const replayResult = await replayResponse.json();
          if (!replayResponse.ok || !replayResult.ok) {
            throw new Error("Telegram не принял повторный ответ: " + (replayResult.description || "неизвестная ошибка"));
          }
          return new Response("OK");
        }
        updateClaimed = true;
      }
      if (!message || !message.chat) {
        return new Response("OK");
      }
      if (message.chat.type !== "private" || !message.from || message.from.id !== message.chat.id) {
        return new Response("OK");
      }
      const chatId = message.chat.id;
      const userId = String(message.from.id);
      const rawText = (message.text || "").trim();
      const userPreference = await env.DB.prepare(
        "SELECT language FROM user_preferences WHERE telegram_id = ?"
      ).bind(userId).first();
      let language = userPreference ? userPreference.language : null;
      let locale = ["kk", "ru", "en"].includes(language) ? language : "ru";
      const buttonLabels = {
        "my_vehicle": ["\u{1F697} \u041C\u0435\u043D\u0456\u04A3 \u043A\u04E9\u043B\u0456\u0433\u0456\u043C", "\u{1F697} \u041C\u043E\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C", "\u{1F697} My vehicle"],
        "switch_vehicle": ["\u{1F504} \u041A\u04E9\u043B\u0456\u043A\u0442\u0456 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443", "\u{1F504} \u0421\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C", "\u{1F504} Switch vehicle"],
        "add_vehicle": ["\u2795 \u041A\u04E9\u043B\u0456\u043A \u049B\u043E\u0441\u0443", "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C", "\u2795 Add vehicle"],
        "edit_vehicle": ["\u270F\uFE0F \u041A\u04E9\u043B\u0456\u043A\u0442\u0456 \u04E9\u0437\u0433\u0435\u0440\u0442\u0443", "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C", "\u270F\uFE0F Edit vehicle"],
        "vehicle_photo": ["📸 Көлік фотосы", "📸 Фото автомобиля", "📸 Vehicle photo"],
        "vehicle_photo_upload": ["📤 Фото жүктеу/өзгерту", "📤 Загрузить/заменить фото", "📤 Upload/change photo"],
        "vehicle_photo_delete": ["🗑 Фотоны өшіру", "🗑 Удалить фото", "🗑 Delete photo"],
        "maintenance": ["\u{1F527} \u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443", "\u{1F527} \u041E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435", "\u{1F527} Maintenance"],
        "expenses": ["\u{1F4B0} \u0428\u044B\u0493\u044B\u043D\u0434\u0430\u0440", "\u{1F4B0} \u0420\u0430\u0441\u0445\u043E\u0434\u044B", "\u{1F4B0} Expenses"],
        "reminders": ["\u23F0 \u0415\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448\u0442\u0430\u0440", "\u23F0 \u041D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F", "\u23F0 Reminders"],
        "documents": ["\u{1F4CB} \u049A\u04B1\u0436\u0430\u0442\u0442\u0430\u0440", "\u{1F4CB} \u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B", "\u{1F4CB} Documents"],
        "mileage": ["\u{1F4CF} \u0416\u04AF\u0440\u0456\u0441", "\u{1F4CF} \u041F\u0440\u043E\u0431\u0435\u0433", "\u{1F4CF} Mileage"],
        "language": ["\u{1F310} \u0422\u0456\u043B", "\u{1F310} \u042F\u0437\u044B\u043A", "\u{1F310} Language"],
        "settings": ["\u2699\uFE0F \u0411\u0430\u043F\u0442\u0430\u0443\u043B\u0430\u0440", "\u2699\uFE0F \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438", "\u2699\uFE0F Settings"],
        "profile": ["\u{1F464} \u041C\u0435\u043D\u0456\u04A3 \u043F\u0440\u043E\u0444\u0438\u043B\u0456\u043C", "\u{1F464} \u041C\u043E\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044C", "\u{1F464} My profile"],
        "delete_account": ["\u{1F5D1} \u0414\u0435\u0440\u0435\u043A\u0442\u0435\u0440\u0456\u043C\u0434\u0456 \u0436\u043E\u044E", "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043C\u043E\u0438 \u0434\u0430\u043D\u043D\u044B\u0435", "\u{1F5D1} Delete my data"],
        "delete_vehicle": ["\u{1F697} \u041A\u04E9\u043B\u0456\u043A\u0442\u0456 \u0436\u043E\u044E", "\u{1F697} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C", "\u{1F697} Delete vehicle"],
        "back": ["\u2B05\uFE0F \u0411\u0430\u0441\u0442\u044B \u043C\u04D9\u0437\u0456\u0440", "\u2B05\uFE0F \u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u043C\u0435\u043D\u044E", "\u2B05\uFE0F Main menu"],
        "add_service": ["\u2795 \u049A\u044B\u0437\u043C\u0435\u0442 \u049B\u043E\u0441\u0443", "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435", "\u2795 Add service"],
        "service_history": ["\u{1F4D6} \u049A\u044B\u0437\u043C\u0435\u0442 \u0442\u0430\u0440\u0438\u0445\u044B", "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F", "\u{1F4D6} Service history"],
        "service_totals": ["\u{1F4CA} \u049A\u044B\u0437\u043C\u0435\u0442 \u049B\u043E\u0440\u044B\u0442\u044B\u043D\u0434\u044B\u0441\u044B", "\u{1F4CA} \u0418\u0442\u043E\u0433\u0438 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F", "\u{1F4CA} Service totals"],
        "add_expense": ["\u2795 \u0428\u044B\u0493\u044B\u043D \u049B\u043E\u0441\u0443", "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434", "\u2795 Add expense"],
        "edit_expense": ["\u270F\uFE0F \u0428\u044B\u0493\u044B\u043D\u0434\u044B \u04E9\u0437\u0433\u0435\u0440\u0442\u0443", "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434", "\u270F\uFE0F Edit expense"],
        "delete_expense": ["\u{1F5D1} \u0428\u044B\u0493\u044B\u043D\u0434\u044B \u0436\u043E\u044E", "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434", "\u{1F5D1} Delete expense"],
        "expense_history": ["\u{1F4D6} \u0428\u044B\u0493\u044B\u043D\u0434\u0430\u0440 \u0442\u0430\u0440\u0438\u0445\u044B", "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432", "\u{1F4D6} Expense history"],
        "expense_totals": ["\u{1F4CA} \u0428\u044B\u0493\u044B\u043D \u049B\u043E\u0440\u044B\u0442\u044B\u043D\u0434\u044B\u0441\u044B", "\u{1F4CA} \u0418\u0442\u043E\u0433\u0438 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432", "\u{1F4CA} Expense totals"],
        "add_reminder": ["\u2795 \u0415\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448 \u049B\u043E\u0441\u0443", "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435", "\u2795 Add reminder"],
        "reminder_list": ["\u{1F4D6} \u0415\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448\u0442\u0430\u0440 \u0442\u0456\u0437\u0456\u043C\u0456", "\u{1F4D6} \u0421\u043F\u0438\u0441\u043E\u043A \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0439", "\u{1F4D6} Reminder list"],
        "add_document": ["\u2795 \u049A\u04B1\u0436\u0430\u0442 \u049B\u043E\u0441\u0443", "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442", "\u2795 Add document"],
        "document_list": ["\u{1F4D6} \u049A\u04B1\u0436\u0430\u0442\u0442\u0430\u0440 \u0442\u0456\u0437\u0456\u043C\u0456", "\u{1F4D6} \u0421\u043F\u0438\u0441\u043E\u043A \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432", "\u{1F4D6} Document list"],
        "document_edit": ["✏️ Құжатты өзгерту", "✏️ Изменить документ", "✏️ Edit document"],
        "document_delete": ["🗑 Құжатты жою", "🗑 Удалить документ", "🗑 Delete document"],
        "document_history": ["📜 Құжат тарихы", "📜 История документа", "📜 Document history"],
        "fuel": ["\u26FD \u0416\u0430\u043D\u0430\u0440\u043C\u0430\u0439", "\u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E", "\u26FD Fuel"],
        "repair": ["\u{1F527} \u0416\u04E9\u043D\u0434\u0435\u0443", "\u{1F527} \u0420\u0435\u043C\u043E\u043D\u0442", "\u{1F527} Repair"],
        "parts": ["\u{1F529} \u049A\u043E\u0441\u0430\u043B\u049B\u044B \u0431\u04E9\u043B\u0448\u0435\u043A\u0442\u0435\u0440", "\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438", "\u{1F529} Spare parts"],
        "other": ["\u{1F4E6} \u0411\u0430\u0441\u049B\u0430", "\u{1F4E6} \u0414\u0440\u0443\u0433\u043E\u0435", "\u{1F4E6} Other"],
        "insurance": ["\u{1F6E1}\uFE0F \u0421\u0430\u049B\u0442\u0430\u043D\u0434\u044B\u0440\u0443", "\u{1F6E1}\uFE0F \u0421\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0430", "\u{1F6E1}\uFE0F Insurance"],
        "inspection": ["\u{1F50D} \u0422\u0435\u0445\u043D\u0438\u043A\u0430\u043B\u044B\u049B \u0431\u0430\u0439\u049B\u0430\u0443", "\u{1F50D} \u0422\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440", "\u{1F50D} Inspection"],
        "registration": ["\u{1F4C4} \u041A\u04E9\u043B\u0456\u043A \u0442\u0456\u0440\u043A\u0435\u0443 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1F4C4} \u0422\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F", "\u{1F4C4} Vehicle registration"],
        "license": ["\u{1FAAA} \u0416\u04AF\u0440\u0433\u0456\u0437\u0443\u0448\u0456 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1FAAA} \u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u0435", "\u{1FAAA} Driver's license"],
        "support": ["📩 Әзірлеушімен байланысу", "📩 Связаться с разработчиком", "📩 Contact developer"],
        "my_support": ["📂 Менің өтініштерім", "📂 Мои обращения", "📂 My tickets"],
        "admin_support": ["🛠 Өтініштер (әкімші)", "🛠 Обращения", "🛠 Support inbox"],
      };
      const label = /* @__PURE__ */ __name2((key) => buttonLabels[key][locale === "kk" ? 0 : locale === "en" ? 2 : 1], "label");
      const actionByLabel = /* @__PURE__ */ new Map();
      for (const [key, labels] of Object.entries(buttonLabels)) {
        for (const value of labels) actionByLabel.set(value, key);
      }
      const canonicalByAction = {
        my_vehicle: "\u{1F697} \u041C\u043E\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C",
        switch_vehicle: "\u{1F504} \u0421\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C",
        add_vehicle: "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C",
        edit_vehicle: "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C",
        vehicle_photo: "📸 Фото автомобиля",
        vehicle_photo_upload: "📤 Загрузить/заменить фото",
        vehicle_photo_delete: "🗑 Удалить фото",
        maintenance: "\u{1F527} \u041E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435",
        expenses: "\u{1F4B0} \u0420\u0430\u0441\u0445\u043E\u0434\u044B",
        reminders: "\u23F0 \u041D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F",
        documents: "\u{1F4CB} \u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B",
        mileage: "\u{1F4CF} \u041F\u0440\u043E\u0431\u0435\u0433",
        language: "\u{1F310} \u042F\u0437\u044B\u043A",
        settings: "\u2699\uFE0F \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438",
        profile: "\u{1F464} \u041C\u043E\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044C",
        delete_account: "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043C\u043E\u0438 \u0434\u0430\u043D\u043D\u044B\u0435",
        delete_vehicle: "\u{1F697} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C",
        back: "\u2B05\uFE0F \u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u043C\u0435\u043D\u044E",
        add_service: "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435",
        service_history: "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F",
        service_totals: "\u{1F4CA} \u0418\u0442\u043E\u0433\u0438 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F",
        add_expense: "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434",
        edit_expense: "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434",
        delete_expense: "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434",
        expense_history: "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432",
        expense_totals: "\u{1F4CA} \u0418\u0442\u043E\u0433\u0438 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432",
        add_reminder: "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435",
        reminder_list: "\u{1F4D6} \u0421\u043F\u0438\u0441\u043E\u043A \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0439",
        add_document: "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442",
        document_list: "\u{1F4D6} \u0421\u043F\u0438\u0441\u043E\u043A \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432",
        document_edit: "✏️ Изменить документ",
        document_delete: "🗑 Удалить документ",
        document_history: "📜 История документа",
        fuel: "\u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E",
        repair: "\u{1F527} \u0420\u0435\u043C\u043E\u043D\u0442",
        parts: "\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438",
        other: "\u{1F4E6} \u0414\u0440\u0443\u0433\u043E\u0435",
        insurance: "\u{1F6E1}\uFE0F \u0421\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0430",
        inspection: "\u{1F50D} \u0422\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440",
        registration: "\u{1F4C4} \u0422\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F",
        license: "\u{1FAAA} \u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u0435",
        support: "📩 Связаться с разработчиком",
        my_support: "📂 Мои обращения",
        admin_support: "🛠 Обращения"
      };
      let text = canonicalByAction[actionByLabel.get(rawText)] || rawText;
      const answerAliases = /* @__PURE__ */ new Map([
        ["\u0438\u04D9", "\u0434\u0430"],
        ["\u0438\u044F", "\u0434\u0430"],
        ["yes", "\u0434\u0430"],
        ["\u0436\u043E\u049B", "\u043D\u0435\u0442"],
        ["no", "\u043D\u0435\u0442"],
        ["\u049B\u0430\u043B\u0434\u044B\u0440\u0443", "\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C"],
        ["\u04E9\u0437\u0433\u0435\u0440\u0456\u0441\u0441\u0456\u0437 \u049B\u0430\u043B\u0434\u044B\u0440\u0443", "\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C"],
        ["keep", "\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C"],
        ["leave", "\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C"],
        ["\u043C\u0435\u0440\u0437\u0456\u043C\u0441\u0456\u0437", "\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430"],
        ["\u043C\u0435\u0440\u0437\u0456\u043C\u0456 \u0436\u043E\u049B", "\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430"],
        ["no expiry", "\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430"],
        ["no expiration", "\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430"],
        ["\u0436\u0430\u043D\u0430\u0440\u043C\u0430\u0439", "\u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E"],
        ["\u043E\u0442\u044B\u043D", "\u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E"],
        ["fuel", "\u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E"],
        ["\u0436\u04E9\u043D\u0434\u0435\u0443", "\u{1F527} \u0420\u0435\u043C\u043E\u043D\u0442"],
        ["repair", "\u{1F527} \u0420\u0435\u043C\u043E\u043D\u0442"],
        ["\u049B\u043E\u0441\u0430\u043B\u049B\u044B \u0431\u04E9\u043B\u0448\u0435\u043A\u0442\u0435\u0440", "\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438"],
        ["\u0431\u04E9\u043B\u0448\u0435\u043A\u0442\u0435\u0440", "\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438"],
        ["spare parts", "\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438"],
        ["parts", "\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438"],
        ["\u0431\u0430\u0441\u049B\u0430", "\u{1F4E6} \u0414\u0440\u0443\u0433\u043E\u0435"],
        ["other", "\u{1F4E6} \u0414\u0440\u0443\u0433\u043E\u0435"]
      ]);
      const normalizedAnswer = answerAliases.get(rawText.toLowerCase());
      if (normalizedAnswer && !actionByLabel.has(rawText)) text = normalizedAnswer;
      let activeVehicle = await env.DB.prepare(
        "SELECT v.id, v.brand, v.model, v.year, v.engine, v.engine_volume, v.mileage FROM user_active_vehicle a JOIN vehicles v ON v.id = a.vehicle_id AND v.telegram_id = a.telegram_id WHERE a.telegram_id = ?"
      ).bind(userId).first();
      if (!activeVehicle) {
        const firstVehicle = await env.DB.prepare(
          "SELECT id, brand, model, year, engine, engine_volume, mileage FROM vehicles WHERE telegram_id = ? ORDER BY id LIMIT 1"
        ).bind(userId).first();
        if (firstVehicle) {
          await env.DB.prepare(
            "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
          ).bind(userId, firstVehicle.id).run();
          activeVehicle = firstVehicle;
        }
      }
      const activeVehicleId = activeVehicle ? Number(activeVehicle.id) : null;
      const mainKeyboard = {
        keyboard: [
          [{ text: label("my_vehicle") }],
          [{ text: label("maintenance") }, { text: label("expenses") }],
          [{ text: label("reminders") }, { text: label("documents") }],
          [{ text: label("mileage") }],
          [{ text: label("settings") }]
        ],
        resize_keyboard: true
      };
      const settingsKeyboard = {
        keyboard: [
          [{ text: label("language") }],
          [{ text: label("profile") }],
          [{ text: label("delete_account") }],
          [{ text: label("delete_vehicle") }],
          [{ text: label("support") }],
          [{ text: label("my_support") }],
          ...(String(userId) === String(env.ADMIN_TELEGRAM_ID || "") ? [[{ text: label("admin_support") }]] : []),
          [{ text: label("back") }]
        ],
        resize_keyboard: true
      };
      const languageKeyboard = {
        keyboard: [
          [{ text: "\u{1F1F0}\u{1F1FF} \u049A\u0430\u0437\u0430\u049B\u0448\u0430" }],
          [{ text: "\u{1F1F7}\u{1F1FA} \u0420\u0443\u0441\u0441\u043A\u0438\u0439" }],
          [{ text: "\u{1F1EC}\u{1F1E7} English" }],
          [{ text: label("back") }]
        ],
        resize_keyboard: true
      };
      const vehiclesKeyboard = {
        keyboard: [
          [{ text: label("switch_vehicle") }, { text: label("add_vehicle") }],
          [{ text: label("edit_vehicle") }],
          [{ text: label("vehicle_photo") }],
          [{ text: label("back") }]
        ],
        resize_keyboard: true
      };
      const vehiclePhotoKeyboard = {
        keyboard: [
          [{ text: label("vehicle_photo_upload") }],
          [{ text: label("vehicle_photo_delete") }],
          [{ text: label("back") }]
        ],
        resize_keyboard: true
      };
      const maintenanceKeyboard = {
        keyboard: [
          [{ text: label("add_service") }],
          [{ text: label("service_history") }, { text: label("service_totals") }],
          [{ text: label("back") }]
        ],
        resize_keyboard: true
      };
      const expensesKeyboard = {
        keyboard: [
          [{ text: label("add_expense") }],
          [{ text: label("edit_expense") }, { text: label("delete_expense") }],
          [{ text: label("expense_history") }, { text: label("expense_totals") }],
          [{ text: label("back") }]
        ],
        resize_keyboard: true
      };
      const expenseCategoryKeyboard = {
        keyboard: [
          [{ text: label("fuel") }, { text: label("repair") }],
          [{ text: label("parts") }, { text: label("other") }],
          [{ text: "/cancel" }]
        ],
        resize_keyboard: true
      };
      const remindersKeyboard = {
        keyboard: [
          [{ text: label("add_reminder") }],
          [{ text: label("reminder_list") }],
          [{ text: label("back") }]
        ],
        resize_keyboard: true
      };
      const documentsKeyboard = {
        keyboard: [
          [{ text: label("add_document") }],
          [{ text: label("document_list") }],
          [{ text: label("back") }]
        ],
        resize_keyboard: true
      };
      const documentActionsKeyboard = {
        keyboard: [
          [{ text: label("document_edit") }],
          [{ text: label("document_delete") }],
          [{ text: label("document_history") }],
          [{ text: label("document_list") }],
          [{ text: label("back") }]
        ],
        resize_keyboard: true
      };
      const documentTypeKeyboard = {
        keyboard: [
          [{ text: label("insurance") }, { text: label("inspection") }],
          [{ text: label("registration") }],
          [{ text: label("license") }],
          [{ text: "/cancel" }]
        ],
        resize_keyboard: true
      };
      const sendReply = /* @__PURE__ */ __name2(async (reply2, keyboard2 = mainKeyboard, parseMode2 = null, photoUrl2 = null) => {
        const sendTelegram = async (method, payload) => {
          const response = await fetch(
            "https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            }
          );
          if (!response.ok) {
            throw new Error("Telegram " + method + " вернул HTTP " + response.status);
          }
          const result = await response.json();
          if (!result.ok) {
            throw new Error("Telegram не принял сообщение: " + (result.description || "неизвестная ошибка"));
          }
        };
        const textPayload = { chat_id: chatId, text: reply2, reply_markup: keyboard2 };
        if (parseMode2) textPayload.parse_mode = parseMode2;
        if (photoUrl2 && reply2.length > 950) {
          try {
            await sendTelegram("sendPhoto", { chat_id: chatId, photo: photoUrl2 });
          } catch (photoError) {
            console.error("Telegram photo failed; sending text fallback:", photoError.message);
            await sendTelegram("sendMessage", textPayload);
            return;
          }
          await sendTelegram("sendMessage", textPayload);
          return;
        }
        if (photoUrl2) {
          try {
            const photoPayload = { chat_id: chatId, photo: photoUrl2, caption: reply2, reply_markup: keyboard2 };
            if (parseMode2) photoPayload.parse_mode = parseMode2;
            await sendTelegram("sendPhoto", photoPayload);
          } catch (photoError) {
            console.error("Telegram photo failed; sending text fallback:", photoError.message);
            await sendTelegram("sendMessage", textPayload);
          }
          return;
        }
        await sendTelegram("sendMessage", textPayload);
      }, "sendReply");
      const updatePinnedUserStats = async () => {
        if (!isPrivateMessage) return;
        try {
          const countRow = await env.DB.prepare(
            "SELECT COUNT(DISTINCT telegram_id) AS total FROM vehicles WHERE telegram_id IS NOT NULL"
          ).first();
          const total = Number(countRow?.total || 0);
          const statsText = locale === "kk"
            ? "🚗 АВТО КӨМЕКШІ\n\n👥 Біздің қауымдастық\n" + total.toLocaleString("ru-RU") + " пайдаланушы\n\nКөлігіңізге күтім жасауға көмектесеміз."
            : locale === "en"
            ? "🚗 AUTO ASSISTANT\n\n👥 Our community\n" + total.toLocaleString("en-US") + " users\n\nHelping you take care of your vehicle."
            : "🚗 АВТО ПОМОЩНИК\n\n👥 Наше сообщество\n" + total.toLocaleString("ru-RU") + " пользователей\n\nПомогаем следить за твоим автомобилем.";
          const saved = await env.DB.prepare(
            "SELECT message_id FROM pinned_stats_messages WHERE telegram_id = ?"
          ).bind(String(userId)).first();
          const callTelegram = async (method, payload) => {
            const response = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
            const result = await response.json();
            return { response, result };
          };
          if (saved?.message_id) {
            const edited = await callTelegram("editMessageText", {
              chat_id: String(chatId),
              message_id: Number(saved.message_id),
              text: statsText
            });
            if (edited.response.ok && edited.result.ok) return;
            if (String(edited.result?.description || "").toLowerCase().includes("message is not modified")) return;
            console.warn("Pinned stats message could not be edited; creating a replacement:", edited.result?.description || edited.response.status);
          }
          const sent = await callTelegram("sendMessage", { chat_id: String(chatId), text: statsText });
          if (!sent.response.ok || !sent.result.ok || !sent.result.result?.message_id) {
            throw new Error("Не удалось отправить статистику: " + (sent.result?.description || sent.response.status));
          }
          const messageId = Number(sent.result.result.message_id);
          await env.DB.prepare(
            "INSERT INTO pinned_stats_messages (telegram_id, chat_id, message_id, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(telegram_id) DO UPDATE SET chat_id = excluded.chat_id, message_id = excluded.message_id, updated_at = CURRENT_TIMESTAMP"
          ).bind(String(userId), String(chatId), messageId).run();
          const pinned = await callTelegram("pinChatMessage", {
            chat_id: String(chatId),
            message_id: messageId,
            disable_notification: true
          });
          if (!pinned.response.ok || !pinned.result.ok) {
            console.warn("Не удалось закрепить статистику:", pinned.result?.description || pinned.response.status);
          }
        } catch (statsError) {
          console.error("Не удалось обновить закреплённую статистику пользователей:", statsError.message);
        }
      };
      const saveState = /* @__PURE__ */ __name2(async (step, data) => {
        await env.DB.prepare(
          "INSERT INTO user_states (telegram_id, step, data) VALUES (?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET step = excluded.step, data = excluded.data"
        ).bind(userId, step, JSON.stringify(data)).run();
      }, "saveState");
      const parseMileage = (value) => {
        const input = String(value ?? "").trim();
        const valid = /^\d+$/.test(input) || /^\d{1,3}(?:\s\d{3})+$/.test(input) || /^\d{1,3}(?:\.\d{3})+$/.test(input);
        if (!valid) return NaN;
        const mileage = Number(input.replace(/[\s.]/g, ""));
        return Number.isSafeInteger(mileage) ? mileage : NaN;
      };
      let reply = "\u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B \u0432 \u043C\u0435\u043D\u044E.";
      let keyboard = mainKeyboard;
      let replyParseMode = null;
      let replyPhoto = null;
      if (message.photo && message.photo.length) {
        const uploadState = await env.DB.prepare("SELECT step, data FROM user_states WHERE telegram_id = ?").bind(userId).first();
        if (uploadState && uploadState.step === "vehicle_photo_upload") {
          const uploadData = JSON.parse(uploadState.data || "{}");
          const targetVehicleId = Number(uploadData.vehicle_id);
          const ownedVehicle = await env.DB.prepare("SELECT id FROM vehicles WHERE id = ? AND telegram_id = ?").bind(targetVehicleId, userId).first();
          if (!ownedVehicle) {
            reply = locale === "kk" ? "Белсенді көлік табылмады. Қайтадан бастаңыз." : locale === "en" ? "Vehicle not found. Please try again." : "Автомобиль не найден. Попробуй начать заново.";
          } else {
            const largestPhoto = message.photo[message.photo.length - 1];
            await env.DB.prepare("INSERT INTO vehicle_photos (vehicle_id, telegram_id, file_id) VALUES (?, ?, ?) ON CONFLICT(vehicle_id) DO UPDATE SET telegram_id = excluded.telegram_id, file_id = excluded.file_id, updated_at = CURRENT_TIMESTAMP").bind(targetVehicleId, userId, largestPhoto.file_id).run();
            reply = locale === "kk" ? "✅ Көлік фотосы сақталды!" : locale === "en" ? "✅ Vehicle photo saved!" : "✅ Фотография автомобиля сохранена!";
          }
          await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
          keyboard = vehiclesKeyboard;
        } else {
          reply = locale === "kk" ? "Алдымен «📸 Көлік фотосы» бөлімін ашыңыз." : locale === "en" ? "First open the “📸 Vehicle photo” section." : "Сначала открой раздел «📸 Фото автомобиля».";
          keyboard = vehiclesKeyboard;
        }
      } else if (!language && text === "/start") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        reply = "\u0412\u044B\u0431\u0435\u0440\u0438 \u044F\u0437\u044B\u043A / \u0422\u0456\u043B\u0434\u0456 \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437 / Choose your language:";
        keyboard = languageKeyboard;
      } else if (text === "\u{1F1F0}\u{1F1FF} \u049A\u0430\u0437\u0430\u049B\u0448\u0430" || text === "\u{1F1F7}\u{1F1FA} \u0420\u0443\u0441\u0441\u043A\u0438\u0439" || text === "\u{1F1EC}\u{1F1E7} English") {
        language = text === "\u{1F1F0}\u{1F1FF} \u049A\u0430\u0437\u0430\u049B\u0448\u0430" ? "kk" : text === "\u{1F1EC}\u{1F1E7} English" ? "en" : "ru";
        locale = language;
        mainKeyboard.keyboard = [
          [{ text: label("my_vehicle") }],
          [{ text: label("maintenance") }, { text: label("expenses") }],
          [{ text: label("reminders") }, { text: label("documents") }],
          [{ text: label("mileage") }],
          [{ text: label("settings") }]
        ];
        await env.DB.prepare(
          "INSERT INTO user_preferences (telegram_id, language, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(telegram_id) DO UPDATE SET language = excluded.language, updated_at = CURRENT_TIMESTAMP"
        ).bind(userId, language).run();
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        reply = language === "kk" ? "\u0422\u0456\u043B \u049B\u0430\u0437\u0430\u049B\u0448\u0430\u0493\u0430 \u04E9\u0437\u0433\u0435\u0440\u0442\u0456\u043B\u0434\u0456. \u{1F1F0}\u{1F1FF}" : language === "en" ? "Language changed to English. \u{1F1EC}\u{1F1E7}" : "\u042F\u0437\u044B\u043A \u0438\u0437\u043C\u0435\u043D\u0451\u043D \u043D\u0430 \u0440\u0443\u0441\u0441\u043A\u0438\u0439. \u{1F1F7}\u{1F1FA}";
        keyboard = mainKeyboard;
      } else if (text === "\u{1F310} \u042F\u0437\u044B\u043A") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        const languageName = locale === "kk" ? "Қазақша" : locale === "en" ? "English" : "Русский";
        reply = locale === "kk"
          ? "🌐 ТІЛДІ ТАҢДАУ\n\nҚолданба тілін өзіңізге ыңғайлы етіп өзгертіңіз.\n\n✓ Қазіргі тіл: " + languageName + "\n\nТөмендегі тізімнен қажетті тілді таңдаңыз. Таңдауыңыз автоматты түрде сақталады."
          : locale === "en"
          ? "🌐 CHOOSE YOUR LANGUAGE\n\nSet the app language to the one you prefer.\n\n✓ Current language: " + languageName + "\n\nSelect your preferred language below. Your choice will be saved automatically."
          : "🌐 ВЫБОР ЯЗЫКА\n\nВыберите язык, на котором вам удобнее пользоваться помощником.\n\n✓ Текущий язык: " + languageName + "\n\nНажмите на нужный язык ниже. Выбор сохранится автоматически.";
        replyPhoto = "https://www.e-kern.com/fileadmin/user_upload/Images_Allgemein/Kacheln/Uebersetzungsprozesse_900x755px.jpg";
        keyboard = languageKeyboard;
      } else if (text === "\u2699\uFE0F \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        reply = locale === "kk" ? "\u2699\uFE0F \u0411\u0430\u043F\u0442\u0430\u0443\u043B\u0430\u0440. \u049A\u0430\u0436\u0435\u0442\u0442\u0456 \u0431\u04E9\u043B\u0456\u043C\u0434\u0456 \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437." : locale === "en" ? "\u2699\uFE0F Settings. Choose an option." : "\u2699\uFE0F Настройки. Выбери нужный раздел.";
        replyPhoto = "https://images.unsplash.com/photo-1706493339271-87137fe71300?auto=format&fit=crop&fm=jpg&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDM3fHx8ZW58MHx8fHx8&ixlib=rb-4.1.0&q=60&w=1600";
        keyboard = settingsKeyboard;
      } else if (text === "\u{1F464} \u041C\u043E\u0439 \u043F\u0440\u043E\u0444\u0438\u043B\u044C") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        const [vehicleResult, expenseCount, maintenanceCount, documentCount] = await Promise.all([
          env.DB.prepare("SELECT brand, model, year, engine, engine_volume, mileage FROM vehicles WHERE telegram_id = ? ORDER BY id").bind(userId).all(),
          env.DB.prepare("SELECT COUNT(*) AS total FROM expenses WHERE telegram_id = ?").bind(userId).first(),
          env.DB.prepare("SELECT COUNT(*) AS total FROM maintenance WHERE telegram_id = ?").bind(userId).first(),
          env.DB.prepare("SELECT COUNT(*) AS total FROM documents WHERE telegram_id = ?").bind(userId).first()
        ]);
        const profileName = [message.from.first_name, message.from.last_name].filter(Boolean).join(" ") || "—";
        const profileVehicles = vehicleResult.results || [];
        const languageName = locale === "kk" ? "Қазақша" : locale === "en" ? "English" : "Русский";
        const profileText = locale === "kk"
          ? {title:"👤 ЖЕКЕ ПРОФИЛЬ",intro:"Автокөлік көмекшісіндегі аккаунтыңыз туралы ақпарат",name:"Аты",language:"Тіл",vehicles:"🚘 АВТОКӨЛІКТЕР",expenses:"Шығындар",maintenance:"Қызмет көрсету жазбалары",documents:"Құжаттар",none:"Әзірге автокөлік қосылмаған",stats:"📊 ЖАЗБАЛАР МЕН ДЕРЕКТЕР",year:"Жылы",engine:"Қозғалтқыш",mileage:"Жүріс",volume:"л",km:"км"}
          : locale === "en"
          ? {title:"👤 MY PROFILE",intro:"Your account overview in Auto Assistant",name:"Name",language:"Language",vehicles:"🚘 YOUR VEHICLES",expenses:"Expenses",maintenance:"Maintenance records",documents:"Documents",none:"No vehicles added yet",stats:"📊 YOUR RECORDS",year:"Year",engine:"Engine",mileage:"Mileage",volume:"L",km:"km"}
          : {title:"👤 МОЙ ПРОФИЛЬ",intro:"Информация о вашем аккаунте в Авто Помощнике",name:"Имя",language:"Язык",vehicles:"🚘 ВАШИ АВТОМОБИЛИ",expenses:"Расходы",maintenance:"Записи обслуживания",documents:"Документы",none:"Автомобили пока не добавлены",stats:"📊 ВАШИ ЗАПИСИ",year:"Год",engine:"Двигатель",mileage:"Пробег",volume:"л",km:"км"};
        const vehicleLines = profileVehicles.length
          ? profileVehicles.map((v, i) => {
              const title = [v.brand, v.model].filter(Boolean).join(" ") || profileText.none;
              const details = [];
              if (v.year) details.push(profileText.year + ": " + v.year);
              if (v.engine) details.push(profileText.engine + ": " + v.engine + (v.engine_volume !== null && v.engine_volume !== undefined ? " " + v.engine_volume + " " + profileText.volume : ""));
              if (v.mileage !== null && v.mileage !== undefined) details.push(profileText.mileage + ": " + Number(v.mileage).toLocaleString(locale === "en" ? "en-US" : "ru-RU") + " " + profileText.km);
              return (i + 1) + ". " + title + (details.length ? "\n   " + details.join("\n   ") : "");
            }).join("\n\n")
          : profileText.none;
        reply = profileText.title + "\n" + profileText.intro + "\n\n" +
          "━━━━━━━━━━━━━━\n" +
          "👤 " + profileText.name + ": " + profileName + "\n" +
          "🌐 " + profileText.language + ": " + languageName + "\n\n" +
          profileText.vehicles + " (" + profileVehicles.length + ")\n" +
          vehicleLines + "\n\n" +
          "━━━━━━━━━━━━━━\n" +
          profileText.stats + "\n" +
          "💳 " + profileText.expenses + ": " + Number(expenseCount?.total || 0) + "\n" +
          "🔧 " + profileText.maintenance + ": " + Number(maintenanceCount?.total || 0) + "\n" +
          "📄 " + profileText.documents + ": " + Number(documentCount?.total || 0);
        replyPhoto = "https://images.unsplash.com/photo-1706493339271-87137fe71300?auto=format&fit=crop&fm=jpg&ixid=M3wxMjA3fDB8MHxwaG90by1yZWxhdGVkfDM3fHx8ZW58MHx8fHx8&ixlib=rb-4.1.0&q=60&w=1600";
        keyboard = settingsKeyboard;
      } else if (text === "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043C\u043E\u0438 \u0434\u0430\u043D\u043D\u044B\u0435") {
        await saveState("account_delete_confirm", {});
        reply = locale === "kk" ? "\u26A0\uFE0F \u0422\u0430\u043D\u0434\u0430\u0493\u0430\u043D \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u044B\u04A3\u044B\u0437\u0434\u044B \u0436\u04D9\u043D\u0435 \u043E\u0493\u0430\u043D \u049B\u0430\u0442\u044B\u0441\u0442\u044B \u0431\u0430\u0440\u043B\u044B\u049B \u0434\u0435\u0440\u0435\u043A\u0442\u0435\u0440\u0434\u0456 \u0436\u043E\u044E\u0493\u0430 \u0448\u044B\u043D\u0434\u0430\u043F \u0442\u04B1\u0440\u0441\u044B\u0437 \u0431\u0430? \u0411\u04B1\u043B \u04D9\u0440\u0435\u043A\u0435\u0442\u0442\u0456 \u043A\u0435\u0439\u0456\u043D \u049B\u0430\u0439\u0442\u0430\u0440\u0443 \u043C\u04AF\u043C\u043A\u0456\u043D \u0435\u043C\u0435\u0441. \u0420\u0430\u0441\u0442\u0430\u0443 \u04AF\u0448\u0456\u043D \xAB\u0438\u04D9\xBB, \u0431\u0430\u0441 \u0442\u0430\u0440\u0442\u0443 \u04AF\u0448\u0456\u043D \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437." : locale === "en" ? "\u26A0\uFE0F Are you sure you want to delete your account and all associated data? This cannot be undone. Reply \"yes\" to confirm or \"no\" to cancel." : "\u26A0\uFE0F Ты действительно хочешь удалить свой аккаунт и все связанные с ним данные? Это действие нельзя отменить. Напиши «да» для подтверждения или «нет» для отмены.";
        keyboard = settingsKeyboard;
      } else if (text === "\u{1F697} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C") {
        const ownedVehicles = await env.DB.prepare("SELECT id, brand, model, year FROM vehicles WHERE telegram_id = ? ORDER BY id").bind(userId).all();
        const choices = (ownedVehicles.results || []).map((vehicle, index) => ({ id: Number(vehicle.id), label: (index + 1) + ". " + [vehicle.brand, vehicle.model].filter(Boolean).join(" ") + (vehicle.year ? " (" + vehicle.year + ")" : "") }));
        if (choices.length === 0) {
          reply = locale === "kk" ? "\u0416\u043E\u044E \u04AF\u0448\u0456\u043D \u043A\u04E9\u043B\u0456\u043A \u0436\u043E\u049B." : locale === "en" ? "There are no vehicles to delete." : "У тебя нет автомобилей для удаления.";
          keyboard = settingsKeyboard;
        } else {
          await saveState("vehicle_delete_select", { vehicles: choices });
          reply = locale === "kk" ? "\u049A\u0430\u0439 \u043A\u04E9\u043B\u0456\u043A\u0442\u0456 \u0436\u043E\u044E \u043A\u0435\u0440\u0435\u043A? \u0422\u04D9\u043D\u0434\u0430\u043B\u0493\u0430\u043D \u043A\u04E9\u043B\u0456\u043A \u0436\u04D9\u043D\u0435 \u043E\u0493\u0430\u043D \u049B\u0430\u0442\u044B\u0441\u0442\u044B \u0431\u0430\u0440\u043B\u044B\u049B \u0434\u0435\u0440\u0435\u043A\u0442\u0435\u0440 \u0436\u043E\u0439\u044B\u043B\u0430\u0434\u044B." : locale === "en" ? "Which vehicle do you want to delete? The selected vehicle and all its related records will be permanently deleted." : "Какой автомобиль удалить? Выбранный автомобиль и все связанные с ним записи будут удалены безвозвратно.";
          keyboard = { keyboard: choices.map(choice => [{ text: choice.label }]).concat([[{ text: label("back") }]]), resize_keyboard: true };
        }
      } else if (text === canonicalByAction.support) {
        await saveState("support_user_new", {});
        reply = locale === "kk" ? "📩 Әзірлеушіге хабарламаңызды жазыңыз. Мәселе немесе ұсынысты толық сипаттаңыз. Болдырмау үшін /cancel жіберіңіз." : locale === "en" ? "📩 Write your message to the developer. Describe the issue or suggestion. Send /cancel to cancel." : "📩 Напиши сообщение разработчику. Подробно опиши проблему или предложение. Для отмены отправь /cancel.";
        keyboard = { keyboard: [[{ text: "/cancel" }]], resize_keyboard: true };
      } else if (text === canonicalByAction.my_support) {
        const ownTickets = await env.DB.prepare("SELECT id, created_at FROM support_tickets WHERE user_telegram_id = ? AND status = 'open' ORDER BY updated_at DESC LIMIT 25").bind(userId).all();
        const ticketChoices = (ownTickets.results || []).map(ticket => ({ id: Number(ticket.id), label: "#" + ticket.id + " — " + String(ticket.created_at || "").slice(0, 16) }));
        if (!ticketChoices.length) {
          await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
          reply = locale === "kk" ? "📭 Ашық өтініштеріңіз жоқ. Жаңа өтініш жіберу үшін әзірлеушімен байланысу батырмасын басыңыз." : locale === "en" ? "📭 You have no open tickets. Use Contact developer to create one." : "📭 У тебя нет открытых обращений. Чтобы создать новое, нажми «Связаться с разработчиком».";
          keyboard = mainKeyboard;
        } else {
          await saveState("support_user_select", { tickets: ticketChoices });
          reply = locale === "kk" ? "📂 Жалғастыру үшін өтінішті таңдаңыз:" : locale === "en" ? "📂 Choose a ticket to continue:" : "📂 Выбери обращение, которое хочешь продолжить:";
          keyboard = { keyboard: ticketChoices.map(ticket => [{ text: ticket.label }]).concat([[{ text: "/cancel" }]]), resize_keyboard: true };
        }
      } else if (text === "/support" || text === "🛠 Обращения") {
        if (!env.ADMIN_TELEGRAM_ID || String(userId) !== String(env.ADMIN_TELEGRAM_ID)) {
          reply = locale === "kk" ? "⛔ Бұл бөлім тек әкімшіге арналған." : locale === "en" ? "⛔ This section is for the administrator only." : "⛔ Этот раздел доступен только администратору.";
          keyboard = mainKeyboard;
        } else {
          const openTickets = await env.DB.prepare("SELECT id, user_first_name, username FROM support_tickets WHERE status = 'open' ORDER BY updated_at DESC LIMIT 25").all();
          const ticketChoices = (openTickets.results || []).map(ticket => {
            const person = ticket.user_first_name || (ticket.username ? "@" + ticket.username : "Пользователь");
            return { id: Number(ticket.id), label: "#" + ticket.id + " — " + person };
          });
          if (!ticketChoices.length) {
            await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
            reply = locale === "kk" ? "📭 Ашық өтініштер жоқ." : locale === "en" ? "📭 There are no open support tickets." : "📭 Открытых обращений нет.";
            keyboard = mainKeyboard;
          } else {
            await saveState("support_admin_select", { tickets: ticketChoices });
            reply = locale === "kk" ? "📨 Жауап беру үшін өтінішті таңдаңыз:" : locale === "en" ? "📨 Choose a ticket to reply:" : "📨 Выбери обращение, на которое нужно ответить:";
            keyboard = { keyboard: ticketChoices.map(ticket => [{ text: ticket.label }]).concat([[{ text: "/cancel" }]]), resize_keyboard: true };
          }
        }
      } else if (!activeVehicleId && !["/start", "\u{1F697} \u041C\u043E\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C", "\u{1F504} \u0421\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C", "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C", "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C", "\u{1F4CF} \u041F\u0440\u043E\u0431\u0435\u0433", "\u0434\u0430", "\u043D\u0435\u0442"].includes(text) && !(await env.DB.prepare("SELECT step FROM user_states WHERE telegram_id = ? AND step IN ('brand', 'model', 'year', 'engine', 'engine_volume', 'mileage', 'support_user_new', 'support_user_select', 'support_user_reply', 'support_admin_select', 'support_admin_reply')").bind(userId).first())) {
        reply = "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0434\u043E\u0431\u0430\u0432\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C. \u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\xBB.";
        keyboard = vehiclesKeyboard;
      } else if (text === "/start") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "\u041F\u0440\u0438\u0432\u0435\u0442! \u042F \u0442\u0432\u043E\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\u043D\u044B\u0439 \u043F\u043E\u043C\u043E\u0449\u043D\u0438\u043A. \u{1F699}\n\n\u042F \u043F\u043E\u043C\u043E\u0433\u0443 \u0441\u043B\u0435\u0434\u0438\u0442\u044C \u0437\u0430 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435\u043C \u043C\u0430\u0448\u0438\u043D\u044B, \u0440\u0430\u0441\u0445\u043E\u0434\u0430\u043C\u0438 \u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430\u043C\u0438.";
      } else if (text === "/cancel") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "\u0422\u0435\u043A\u0443\u0449\u0430\u044F \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u044F \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u0430. \u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B.";
      } else if (text === "\u2B05\uFE0F \u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u043C\u0435\u043D\u044E") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "\u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u043C\u0435\u043D\u044E. \u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B.";
      } else if (text === "\u{1F4CF} \u041F\u0440\u043E\u0431\u0435\u0433") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        const car = await env.DB.prepare("SELECT brand, model, mileage, oil_change_mileage, oil_change_interval_km FROM vehicles WHERE id = ? AND telegram_id = ?").bind(activeVehicleId, userId).first();
        if (!car) {
          reply = locale === "kk" ? "Белсенді көлік табылмады." : locale === "en" ? "The active vehicle was not found." : "Активный автомобиль не найден.";
        } else {
          const next = car.oil_change_mileage !== null && car.oil_change_interval_km ? Number(car.oil_change_mileage) + Number(car.oil_change_interval_km) : null;
          const numberLocale = locale === "en" ? "en-US" : "ru-RU";
          const formatKm = (value) => value === null || value === undefined
            ? (locale === "kk" ? "Көрсетілмеген" : locale === "en" ? "Not set" : "Не указано")
            : Number(value).toLocaleString(numberLocale) + " " + (locale === "en" ? "km" : "км");
          const mileageText = locale === "kk" ? {
            title: "📏 ЖҮРІС ЖӘНЕ МАЙ АУЫСТЫРУ",
            subtitle: "Көлігіңіздің жүрісін және келесі май ауыстыру уақытын бақылаңыз.",
            vehicle: "🚘 АВТОКӨЛІК",
            current: "🧭 АҒЫМДАҒЫ ЖҮРІС",
            last: "🛢️ МАЙ СОҢҒЫ РЕТ АУЫСТЫРЫЛҒАНДА",
            interval: "🔁 АУЫСТЫРУ АРАЛЫҒЫ",
            next: "🎯 КЕЛЕСІ АУЫСТЫРУ",
            alert: "⚠️ ЕСКЕРТУ ШЕГІ (500 КМ ҚАЛҒАНДА)",
            actions: "ӘРЕКЕТТІ ТАҢДАҢЫЗ",
            options: "1 — Ағымдағы жүрісті өзгерту\n2 — Май ауыстырылған жүрісті енгізу\n3 — Май ауыстыру аралығын орнату"
          } : locale === "en" ? {
            title: "📏 MILEAGE & OIL CHANGE",
            subtitle: "Keep track of your vehicle mileage and the next oil change.",
            vehicle: "🚘 VEHICLE",
            current: "🧭 CURRENT MILEAGE",
            last: "🛢️ LAST OIL CHANGE",
            interval: "🔁 CHANGE INTERVAL",
            next: "🎯 NEXT OIL CHANGE",
            alert: "⚠️ REMINDER THRESHOLD (500 KM BEFORE)",
            actions: "CHOOSE AN ACTION",
            options: "1 — Update current mileage\n2 — Enter mileage at last oil change\n3 — Set oil change interval"
          } : {
            title: "📏 ПРОБЕГ И ЗАМЕНА МАСЛА",
            subtitle: "Следите за пробегом автомобиля и планируйте следующую замену масла.",
            vehicle: "🚘 АВТОМОБИЛЬ",
            current: "🧭 ТЕКУЩИЙ ПРОБЕГ",
            last: "🛢️ ПОСЛЕДНЯЯ ЗАМЕНА МАСЛА",
            interval: "🔁 ИНТЕРВАЛ ЗАМЕНЫ",
            next: "🎯 СЛЕДУЮЩАЯ ЗАМЕНА",
            alert: "⚠️ ПОРОГ НАПОМИНАНИЯ (ЗА 500 КМ)",
            actions: "ВЫБЕРИТЕ ДЕЙСТВИЕ",
            options: "1 — Изменить текущий пробег\n2 — Указать пробег последней замены масла\n3 — Задать интервал замены масла"
          };
          const escapeMileageHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
          const vehicle = [car.brand, car.model].filter(Boolean).join(" ") || (locale === "kk" ? "Көрсетілмеген" : locale === "en" ? "Not specified" : "Не указан");
          const lines = [
            "<b>" + mileageText.title + "</b>",
            "<i>" + mileageText.subtitle + "</i>",
            "━━━━━━━━━━━━━━━━━━",
            "<b>" + mileageText.vehicle + "</b>\n🚗 <code>" + escapeMileageHtml(vehicle) + "</code>",
            "━━━━━━━━━━━━━━━━━━",
            "<b>" + mileageText.current + "</b>\n<b>" + formatKm(car.mileage) + "</b>",
            "",
            "<b>" + mileageText.last + "</b>\n" + formatKm(car.oil_change_mileage),
            "<b>" + mileageText.interval + "</b>\n" + formatKm(car.oil_change_interval_km),
            "<b>" + mileageText.next + "</b>\n" + formatKm(next)
          ];
          if (next !== null) lines.push("<b>" + mileageText.alert + "</b>\n" + formatKm(next - 500));
          lines.push("━━━━━━━━━━━━━━━━━━", "<b>" + mileageText.actions + "</b>", mileageText.options);
          reply = lines.join("\n\n");
          replyParseMode = "HTML";
          replyPhoto = "https://images.unsplash.com/photo-1767177375224-c46fc0b50dcf?auto=format&fit=crop&fm=jpg&ixid=NHwxMjA3fDA%3D&ixlib=rb-4.1.0&q=60&w=1600";
          await saveState("mileage_menu", {});
        }
        keyboard = mainKeyboard;
      } else if (text === "\u{1F527} \u041E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        const latestService = activeVehicleId ? await env.DB.prepare(
          "SELECT service_name, service_date, mileage, cost FROM maintenance WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 1"
        ).bind(userId, activeVehicleId).first() : null;
        const vehicleName = activeVehicle ? [activeVehicle.brand, activeVehicle.model].filter(Boolean).join(" ") : "";
        const vehicleYear = activeVehicle && activeVehicle.year ? " (" + activeVehicle.year + ")" : "";
        const currentMileage = activeVehicle && activeVehicle.mileage !== null && activeVehicle.mileage !== undefined
          ? Number(activeVehicle.mileage).toLocaleString(locale === "en" ? "en-US" : "ru-RU") + " " + (locale === "en" ? "km" : "км")
          : (locale === "kk" ? "Көрсетілмеген" : locale === "en" ? "Not set" : "Не указан");
        const maintenanceText = locale === "kk" ? {
          title: "🔧 ҚЫЗМЕТ КӨРСЕТУ",
          subtitle: "Көлігіңіздің техникалық күтімі мен жөндеу тарихы.",
          vehicle: "🚘 АВТОКӨЛІК",
          mileage: "📍 АҒЫМДАҒЫ ЖҮРІС",
          latest: "🧰 СОҢҒЫ ҚЫЗМЕТ КӨРСЕТУ",
          empty: "Әзірге қызмет көрсету жазбалары жоқ. Алғашқы жазбаны қосуға болады.",
          date: "Күні", recordMileage: "Жүріс", cost: "Құны"
        } : locale === "en" ? {
          title: "🔧 VEHICLE MAINTENANCE",
          subtitle: "Keep track of your vehicle's service and repair history.",
          vehicle: "🚘 VEHICLE",
          mileage: "📍 CURRENT MILEAGE",
          latest: "🧰 LATEST SERVICE",
          empty: "There are no service records yet. You can add the first one.",
          date: "Date", recordMileage: "Mileage", cost: "Cost"
        } : {
          title: "🔧 ОБСЛУЖИВАНИЕ АВТОМОБИЛЯ",
          subtitle: "История технического обслуживания и ремонта вашего автомобиля.",
          vehicle: "🚘 АВТОМОБИЛЬ",
          mileage: "📍 ТЕКУЩИЙ ПРОБЕГ",
          latest: "🧰 ПОСЛЕДНЕЕ ОБСЛУЖИВАНИЕ",
          empty: "Записей об обслуживании пока нет. Можно добавить первую.",
          date: "Дата", recordMileage: "Пробег", cost: "Стоимость"
        };
        const escapeHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const divider = "━━━━━━━━━━━━━━━━━━━━";
        const details = [
          "<b>" + maintenanceText.title + "</b>",
          "<i>" + maintenanceText.subtitle + "</i>",
          divider,
          "<b>" + maintenanceText.vehicle + "</b>\n🚗 <code>" +
            escapeHtml((vehicleName || (locale === "kk" ? "Көрсетілмеген" : locale === "en" ? "Not specified" : "Не указан")) + vehicleYear) + "</code>",
          "<b>" + maintenanceText.mileage + "</b>\n<b>" + escapeHtml(currentMileage) + "</b>"
        ];
        if (latestService) {
          const serviceLines = [
            divider,
            "<b>" + maintenanceText.latest + "</b>",
            "🛠️ <b>" + escapeHtml(latestService.service_name || "") + "</b>"
          ];
          if (latestService.service_date) serviceLines.push("🗓️ " + maintenanceText.date + ": " + escapeHtml(latestService.service_date));
          if (latestService.mileage !== null && latestService.mileage !== undefined) {
            serviceLines.push("🧭 " + maintenanceText.recordMileage + ": " + Number(latestService.mileage).toLocaleString(locale === "en" ? "en-US" : "ru-RU") + (locale === "en" ? " km" : " км"));
          }
          if (latestService.cost !== null && latestService.cost !== undefined) {
            serviceLines.push("💳 " + maintenanceText.cost + ": <b>" + Number(latestService.cost).toLocaleString(locale === "en" ? "en-US" : "ru-RU") + " тг</b>");
          }
          details.push(serviceLines.join("\n"));
        } else {
          details.push(divider, "✨ " + maintenanceText.empty);
        }
        reply = details.join("\n\n");
        replyParseMode = "HTML";
        replyPhoto = "https://images.unsplash.com/photo-1792793178803-455e5a544867?auto=format&fit=crop&fm=jpg&w=1600&q=80";
        keyboard = maintenanceKeyboard;
      } else if (text === "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435") {
        await saveState("service_name", {});
        replyPhoto = "https://images.pexels.com/photos/4315574/pexels-photo-4315574.jpeg?auto=compress&dpr=1&h=750&w=1260";
        reply = "\u2795 \u041D\u043E\u0432\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043E\u0431 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0438.\n\n\u041D\u0430\u043F\u0438\u0448\u0438, \u043A\u0430\u043A\u0443\u044E \u0440\u0430\u0431\u043E\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u043B\u0438.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430 \u0438 \u043C\u0430\u0441\u043B\u044F\u043D\u043E\u0433\u043E \u0444\u0438\u043B\u044C\u0442\u0440\u0430.\n\n\u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.";
      } else if (text === "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        const result = await env.DB.prepare(
          "SELECT service_name, service_date, mileage, cost, notes FROM maintenance WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 20"
        ).bind(userId, activeVehicleId).all();
        const records = result.results || [];
        const escapeServiceHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const historyText = locale === "kk"
          ? { title: "📖 ҚЫЗМЕТ КӨРСЕТУ ТАРИХЫ", subtitle: "Көлік бойынша соңғы қызмет көрсету жазбалары.", empty: "Әзірге жазбалар жоқ.", date: "Күні", mileage: "Жүріс", cost: "Құны", notes: "Ескерту" }
          : locale === "en"
          ? { title: "📖 SERVICE HISTORY", subtitle: "Recent service records for this vehicle.", empty: "There are no service records yet.", date: "Date", mileage: "Mileage", cost: "Cost", notes: "Notes" }
          : { title: "📖 ИСТОРИЯ ОБСЛУЖИВАНИЯ", subtitle: "Последние записи по автомобилю.", empty: "Записей об обслуживании пока нет.", date: "Дата", mileage: "Пробег", cost: "Стоимость", notes: "Примечание" };
        const lines = ["<b>" + historyText.title + "</b>", "<i>" + historyText.subtitle + "</i>", "━━━━━━━━━━━━━━━━━━━━"];
        if (records.length === 0) {
          lines.push("✨ " + historyText.empty);
        } else {
          records.forEach((item, index) => {
            const parts = [
              "<b>" + (index + 1) + ". " + escapeServiceHtml(item.service_name) + "</b>",
              "🗓️ " + historyText.date + ": " + escapeServiceHtml(item.service_date || "—")
            ];
            if (item.mileage !== null && item.mileage !== undefined) parts.push("🧭 " + historyText.mileage + ": " + Number(item.mileage).toLocaleString(locale === "en" ? "en-US" : "ru-RU") + (locale === "en" ? " km" : " км"));
            if (item.cost !== null && item.cost !== undefined) parts.push("💳 " + historyText.cost + ": <b>" + Number(item.cost).toLocaleString(locale === "en" ? "en-US" : "ru-RU") + " тг</b>");
            if (item.notes) parts.push("📝 " + historyText.notes + ": " + escapeServiceHtml(item.notes));
            lines.push(parts.join("\n"));
          });
        }
        reply = lines.join("\n\n");
        replyParseMode = "HTML";
        replyPhoto = "https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=1600&q=80";
        keyboard = maintenanceKeyboard;
      } else if (text === "\u{1F4CA} \u0418\u0442\u043E\u0433\u0438 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        const result = await env.DB.prepare(
          "SELECT COUNT(*) AS record_count, COALESCE(SUM(cost), 0) AS total_cost, COUNT(cost) AS paid_count FROM maintenance WHERE telegram_id = ? AND vehicle_id = ?"
        ).bind(userId, activeVehicleId).first();
        const count = Number(result?.record_count || 0);
        const totalCost = Number(result?.total_cost || 0);
        const paidCount = Number(result?.paid_count || 0);
        const totalsText = locale === "kk"
          ? { title: "📊 ҚЫЗМЕТ КӨРСЕТУ ҚОРЫТЫНДЫСЫ", subtitle: "Осы көлік бойынша барлық жазбалардың жиынтығы.", records: "Қызмет жазбалары", paid: "Құны көрсетілген жазбалар", total: "Жалпы шығын", empty: "Әзірге қызмет көрсету жазбалары жоқ." }
          : locale === "en"
          ? { title: "📊 SERVICE TOTALS", subtitle: "Summary of all service records for this vehicle.", records: "Service records", paid: "Records with a cost", total: "Total service cost", empty: "There are no service records yet." }
          : { title: "📊 ИТОГИ ОБСЛУЖИВАНИЯ", subtitle: "Сводка всех записей по этому автомобилю.", records: "Записей об обслуживании", paid: "Записей с указанной стоимостью", total: "Общие затраты", empty: "Записей об обслуживании пока нет." };
        const lines = ["<b>" + totalsText.title + "</b>", "<i>" + totalsText.subtitle + "</i>", "━━━━━━━━━━━━━━━━━━━━"];
        if (count === 0) {
          lines.push("✨ " + totalsText.empty);
        } else {
          lines.push("🛠️ " + totalsText.records + ": <b>" + count + "</b>", "💳 " + totalsText.paid + ": <b>" + paidCount + "</b>", "━━━━━━━━━━━━━━━━━━━━", "💰 <b>" + totalsText.total + ": " + totalCost.toLocaleString(locale === "en" ? "en-US" : "ru-RU") + " тг</b>");
        }
        reply = lines.join("\n\n");
        replyParseMode = "HTML";
        replyPhoto = "https://images.unsplash.com/photo-1662782217021-ea09e857678c?auto=format&fit=crop&w=1600&q=80";
        keyboard = maintenanceKeyboard;
      } else if (text === "\u{1F504} \u0421\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        const result = await env.DB.prepare("SELECT id, brand, model FROM vehicles WHERE telegram_id = ? ORDER BY id").bind(userId).all();
        const cars = result.results || [];
        const switchCopy = locale === "kk" ? {
          title: "АВТОКӨЛІКТІ ТАҢДАУ", subtitle: "Белсенді көлікті таңдаңыз.",
          empty: "Әзірге тіркелген көлігіңіз жоқ.", one: "Сізде әзірге бір ғана көлік бар:",
          oneHint: "Тағы бір көлік қосу үшін төмендегі батырманы пайдаланыңыз.",
          noMake: "Маркасы көрсетілмеген", selected: "ҚАЗІР ТАҢДАЛҒАН",
          instruction: "Қажетті көліктің нөмірін жіберіңіз.", add: "➕ Жаңа көлік қосу үшін батырманы басыңыз."
        } : locale === "en" ? {
          title: "SELECT A VEHICLE", subtitle: "Choose which vehicle you want to make active.",
          empty: "You have not added any vehicles yet.", one: "You currently have only one vehicle:",
          oneHint: "Use the button below to add another vehicle.", noMake: "Make not specified",
          selected: "CURRENTLY ACTIVE", instruction: "Send the number of the vehicle you want to select.",
          add: "➕ Tap the button below to add another vehicle."
        } : {
          title: "ВЫБОР АВТОМОБИЛЯ", subtitle: "Выберите автомобиль, который хотите сделать активным.",
          empty: "Вы пока не добавили ни одного автомобиля.", one: "У вас пока только один автомобиль:",
          oneHint: "Чтобы переключаться между автомобилями, добавьте ещё один.",
          noMake: "Марка не указана", selected: "СЕЙЧАС ВЫБРАН",
          instruction: "Отправьте номер автомобиля, который хотите выбрать.",
          add: "➕ Нажмите кнопку ниже, чтобы добавить ещё один автомобиль."
        };
        const escapeSwitchHtml = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const switchLines = ["<b>🔄 " + switchCopy.title + "</b>", "<i>" + switchCopy.subtitle + "</i>", "━━━━━━━━━━━━━━━━━━━━"];
        if (cars.length === 0) {
          switchLines.push("🚘 " + switchCopy.empty, "", switchCopy.add);
        } else if (cars.length === 1) {
          const onlyCar = [cars[0].brand || switchCopy.noMake, cars[0].model || ""].filter(Boolean).join(" ");
          switchLines.push("🚘 <b>" + switchCopy.one + "</b>", "<code>" + escapeSwitchHtml(onlyCar) + "</code>", "", switchCopy.oneHint);
        } else {
          await saveState("vehicle_switch_select", { vehicle_ids: cars.map((car) => car.id) });
          switchLines.push(...cars.map((car, index) => {
            const carName = [car.brand || switchCopy.noMake, car.model || ""].filter(Boolean).join(" ");
            const isActive = Number(car.id) === activeVehicleId;
            return "<b>" + (index + 1) + ".</b> 🚘 <b>" + escapeSwitchHtml(carName) + "</b>" +
              (isActive ? "\n   <i>✓ " + switchCopy.selected + "</i>" : "");
          }));
          switchLines.push("", "━━━━━━━━━━━━━━━━━━━━", "👇 " + switchCopy.instruction);
        }
        reply = switchLines.join("\n\n");
        replyParseMode = "HTML";
        replyPhoto = "https://images.unsplash.com/photo-1594066123332-4077420a1555?auto=format&fit=crop&fm=jpg&w=1600&q=80";
        keyboard = vehiclesKeyboard;
      } else if (text === "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C") {
        await saveState("brand", { mode: "add" });
        const addVehicleCopy = locale === "kk" ? {
          title: "ЖАҢА КӨЛІК ҚОСУ", subtitle: "Көлігіңіз туралы ақпаратты тіркейік.",
          step: "1-ҚАДАМ · КӨЛІК МАРКАСЫ", prompt: "Көліктің маркасын жазыңыз.",
          example: "Мысалы: Toyota, Hyundai, Mitsubishi", cancel: "Болдырмау үшін /cancel жіберіңіз."
        } : locale === "en" ? {
          title: "ADD A NEW VEHICLE", subtitle: "Let's add your vehicle details.",
          step: "STEP 1 · VEHICLE MAKE", prompt: "Enter the make of your vehicle.",
          example: "Example: Toyota, Hyundai, Mitsubishi", cancel: "Send /cancel to cancel."
        } : {
          title: "ДОБАВЛЕНИЕ АВТОМОБИЛЯ", subtitle: "Давайте зарегистрируем ваш автомобиль.",
          step: "ШАГ 1 · МАРКА АВТОМОБИЛЯ", prompt: "Напишите марку вашего автомобиля.",
          example: "Например: Toyota, Hyundai, Mitsubishi", cancel: "Для отмены отправьте /cancel."
        };
        reply = [
          "<b>➕ " + addVehicleCopy.title + "</b>", "<i>" + addVehicleCopy.subtitle + "</i>",
          "━━━━━━━━━━━━━━━━━━━━", "<b>" + addVehicleCopy.step + "</b>",
          "📝 " + addVehicleCopy.prompt, "💡 " + addVehicleCopy.example, "", "↩️ " + addVehicleCopy.cancel
        ].join("\n\n");
        replyParseMode = "HTML";
        keyboard = vehiclesKeyboard;
        replyPhoto = "https://images.unsplash.com/photo-1724282199962-13001cc8a74c?auto=format&fit=crop&fm=jpg&w=1600&q=80";
      } else if (text === canonicalByAction.vehicle_photo) {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        if (!activeVehicleId) {
          reply = locale === "kk" ? "Алдымен көлік қосыңыз." : locale === "en" ? "Add a vehicle first." : "Сначала добавь автомобиль.";
        } else {
          const savedPhoto = await env.DB.prepare("SELECT file_id FROM vehicle_photos WHERE vehicle_id = ? AND telegram_id = ?").bind(activeVehicleId, userId).first();
          reply = savedPhoto
            ? (locale === "kk" ? "📸 Көлік фотосы сақталған. Оны ауыстыруға немесе өшіруге болады." : locale === "en" ? "📸 A vehicle photo is saved. You can replace or delete it." : "📸 Фотография автомобиля уже загружена. Её можно заменить или удалить.")
            : (locale === "kk" ? "📸 Бұл көлікке фото әлі жүктелмеген." : locale === "en" ? "📸 No photo has been uploaded for this vehicle yet." : "📸 Для этого автомобиля фотография ещё не загружена.");
          if (savedPhoto) replyPhoto = savedPhoto.file_id;
        }
        keyboard = vehiclePhotoKeyboard;
      } else if (text === canonicalByAction.vehicle_photo_upload) {
        if (!activeVehicleId) {
          reply = locale === "kk" ? "Алдымен көлік қосыңыз." : locale === "en" ? "Add a vehicle first." : "Сначала добавь автомобиль.";
          keyboard = vehiclesKeyboard;
        } else {
          await saveState("vehicle_photo_upload", { vehicle_id: activeVehicleId });
          reply = locale === "kk" ? "📸 Көлігіңіздің фотосын жіберіңіз. Галереядан таңдауға немесе камерамен түсіруге болады. Болдырмау үшін /cancel жіберіңіз." : locale === "en" ? "📸 Send a photo of your vehicle. Choose it from your gallery or take a new one. Send /cancel to stop." : "📸 Отправь фотографию своего автомобиля. Можно выбрать из галереи или сделать снимок камерой. Для отмены отправь /cancel.";
          keyboard = { keyboard: [[{ text: "/cancel" }]], resize_keyboard: true };
        }
      } else if (text === canonicalByAction.vehicle_photo_delete) {
        if (!activeVehicleId) {
          reply = locale === "kk" ? "Алдымен көлік қосыңыз." : locale === "en" ? "Add a vehicle first." : "Сначала добавь автомобиль.";
        } else {
          const removed = await env.DB.prepare("DELETE FROM vehicle_photos WHERE vehicle_id = ? AND telegram_id = ?").bind(activeVehicleId, userId).run();
          reply = removed.meta && removed.meta.changes > 0
            ? (locale === "kk" ? "🗑 Көлік фотосы өшірілді." : locale === "en" ? "🗑 Vehicle photo deleted." : "🗑 Фотография автомобиля удалена.")
            : (locale === "kk" ? "Бұл көлікте сақталған фото жоқ." : locale === "en" ? "This vehicle has no saved photo." : "У этого автомобиля нет сохранённой фотографии.");
        }
        keyboard = vehiclePhotoKeyboard;
      } else if (text === canonicalByAction.my_vehicle || text === canonicalByAction.edit_vehicle) {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        const car = await env.DB.prepare(
          "SELECT brand, model, year, engine, engine_volume, mileage, vin FROM vehicles WHERE id = ? AND telegram_id = ?"
        ).bind(activeVehicleId, userId).first();
        if (car && text === "\u{1F697} \u041C\u043E\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C") {
          const vehicleCardText = locale === "kk"
            ? { title: "СІЗДІҢ АВТОКӨЛІГІҢІЗ", subtitle: "Белсенді көлік туралы мәлімет", brand: "Маркасы", model: "Моделі", year: "Шығарылған жылы", engine: "Қозғалтқыш", volume: "Қозғалтқыш көлемі", mileage: "ЖҮРІС", vin: "VIN / рама нөмірі", edit: "Деректерді өзгерту үшін төмендегі «✏️ Көлікті өзгерту» батырмасын басыңыз." }
            : locale === "en"
            ? { title: "YOUR VEHICLE", subtitle: "Active vehicle details", brand: "Make", model: "Model", year: "Year", engine: "Engine", volume: "Engine capacity", mileage: "MILEAGE", vin: "VIN / frame number", edit: "To update the details, tap “✏️ Edit vehicle” below." }
            : { title: "ВАШ АВТОМОБИЛЬ", subtitle: "Информация об активном автомобиле", brand: "Марка", model: "Модель", year: "Год выпуска", engine: "Двигатель", volume: "Объём двигателя", mileage: "ПРОБЕГ", vin: "VIN / номер рамы", edit: "Чтобы изменить данные, нажмите «✏️ Изменить автомобиль» ниже." };
          const vehicleHtml = (value) => String(value ?? "—").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
          const mileageText = car.mileage === null || car.mileage === undefined
            ? "—"
            : Number(car.mileage).toLocaleString(locale === "en" ? "en-US" : "ru-RU") + (locale === "en" ? " km" : " км");
          reply = [
            "<b>🚘 " + vehicleCardText.title + "</b>",
            "<i>" + vehicleCardText.subtitle + "</i>",
            "━━━━━━━━━━━━━━━━",
            "🏷️ <b>" + vehicleCardText.brand + ":</b> " + vehicleHtml(car.brand),
            "🚗 <b>" + vehicleCardText.model + ":</b> " + vehicleHtml(car.model),
            "📅 <b>" + vehicleCardText.year + ":</b> " + vehicleHtml(car.year),
            "⚙️ <b>" + vehicleCardText.engine + ":</b> " + vehicleHtml(car.engine),
            "🧰 <b>" + vehicleCardText.volume + ":</b> " + vehicleHtml(car.engine_volume),
            "🔎 <b>" + vehicleCardText.vin + ":</b> " + vehicleHtml(car.vin),
            "━━━━━━━━━━━━━━━━",
            "🧭 <b>" + vehicleCardText.mileage + "</b>",
            "<b>" + vehicleHtml(mileageText) + "</b>",
            "",
            vehicleCardText.edit
          ].join("\n");
          replyParseMode = "HTML";
          const savedVehiclePhoto = await env.DB.prepare("SELECT file_id FROM vehicle_photos WHERE vehicle_id = ? AND telegram_id = ?").bind(activeVehicleId, userId).first();
          replyPhoto = savedVehiclePhoto?.file_id || "https://images.unsplash.com/photo-1642777793779-0e67e065f79a?auto=format&fit=crop&fm=jpg&ixid=NHwxMjA3fDA%3D&ixlib=rb-4.1.0&q=60&w=3000";
        } else if (car) {
          await saveState("brand", { mode: "edit", vehicle_id: activeVehicleId });
          const editVehicleText = locale === "kk"
            ? { title: "КӨЛІК ДЕРЕКТЕРІН ӨЗГЕРТУ", subtitle: "Автокөлік туралы ақпаратты жаңарту", step: "1-ҚАДАМ · КӨЛІК МАРКАСЫ", prompt: "Көлігіңіздің маркасын жазыңыз.", example: "Мысалы: Toyota, Hyundai, Mitsubishi", note: "Келесі қадамдарда модель, жыл және басқа деректерді өзгерте аласыз.", cancel: "Болдырмау үшін /cancel жіберіңіз." }
            : locale === "en"
            ? { title: "EDIT VEHICLE DETAILS", subtitle: "Update your vehicle information", step: "STEP 1 · VEHICLE MAKE", prompt: "Enter your vehicle make.", example: "Example: Toyota, Hyundai, Mitsubishi", note: "Next, you can update the model, year and other details.", cancel: "Send /cancel to stop editing." }
            : { title: "ИЗМЕНЕНИЕ АВТОМОБИЛЯ", subtitle: "Обновление информации о вашем автомобиле", step: "ШАГ 1 · МАРКА АВТОМОБИЛЯ", prompt: "Напишите марку вашего автомобиля.", example: "Например: Toyota, Hyundai, Mitsubishi", note: "Далее можно будет изменить модель, год выпуска и остальные данные.", cancel: "Чтобы отменить изменение, отправьте /cancel." };
          reply = [
            "<b>✏️ " + editVehicleText.title + "</b>",
            "<i>" + editVehicleText.subtitle + "</i>",
            "━━━━━━━━━━━━━━━━━━━━",
            "",
            "<b>🚘 " + editVehicleText.step + "</b>",
            "",
            editVehicleText.prompt,
            "<i>" + editVehicleText.example + "</i>",
            "",
            "📝 " + editVehicleText.note,
            "",
            "↩️ " + editVehicleText.cancel
          ].join("\n");
          replyParseMode = "HTML";
          const savedVehiclePhoto = await env.DB.prepare("SELECT file_id FROM vehicle_photos WHERE vehicle_id = ? AND telegram_id = ?").bind(activeVehicleId, userId).first();
          replyPhoto = savedVehiclePhoto?.file_id || "https://images.unsplash.com/photo-1642777793779-0e67e065f79a?auto=format&fit=crop&fm=jpg&ixid=NHwxMjA3fDA%3D&ixlib=rb-4.1.0&q=60&w=3000";
        } else {
          reply = "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D. \u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\xBB.";
        }
        keyboard = vehiclesKeyboard;
      } else if (text === "\u{1F4B0} \u0420\u0430\u0441\u0445\u043E\u0434\u044B") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "<b>💰 РАСХОДЫ</b>\n\n<i>Учёт затрат на ваш автомобиль.</i>\n\n━━━━━━━━━━━━━━━━━━━━\n\n📋 Здесь собраны записи о расходах, история операций и общие суммы.";
        replyParseMode = "HTML";
        replyPhoto = "https://images.unsplash.com/photo-1706733788801-f71266d4ec71?auto=format&fit=crop&w=1600&q=80";
        keyboard = expensesKeyboard;
      } else if (text === "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434") {
        await saveState("expense_category", {});
        reply = "\u2795 \u041D\u043E\u0432\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043E \u0440\u0430\u0441\u0445\u043E\u0434\u0435.\n\n\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u0440\u0430\u0441\u0445\u043E\u0434\u0430.";
        keyboard = expenseCategoryKeyboard;
      } else if (text === "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434" || text === "\u{1F5D1} \u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        const result = await env.DB.prepare(
          "SELECT id, category, expense_date, amount, notes FROM expenses WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 10"
        ).bind(userId, activeVehicleId).all();
        const records = result.results || [];
        if (records.length === 0) {
          reply = "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0434\u043B\u044F \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0438\u043B\u0438 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u044F.";
        } else {
          const isEdit = text === "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434";
          const lines = records.map(
            (item, index) => index + 1 + ". " + item.category + " \u2014 " + item.expense_date + " \u2014 " + Number(item.amount).toLocaleString("ru-RU") + " \u0442\u0433" + (item.notes ? " \u2014 " + item.notes : "")
          );
          await saveState(
            isEdit ? "expense_edit_select" : "expense_delete_select",
            { expense_ids: records.map((item) => item.id) }
          );
          reply = (isEdit ? "\u270F\uFE0F \u041A\u0430\u043A\u043E\u0439 \u0440\u0430\u0441\u0445\u043E\u0434 \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C?" : "\u{1F5D1} \u041A\u0430\u043A\u043E\u0439 \u0440\u0430\u0441\u0445\u043E\u0434 \u0443\u0434\u0430\u043B\u0438\u0442\u044C?") + "\n\n" + lines.join("\n") + "\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440 \u0437\u0430\u043F\u0438\u0441\u0438 \u043E\u0442 1 \u0434\u043E " + records.length + ". \u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.";
        }
        keyboard = expensesKeyboard;
      } else if (text === "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        const result = await env.DB.prepare(
          "SELECT category, expense_date, amount, notes FROM expenses WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 20"
        ).bind(userId, activeVehicleId).all();
        const records = result.results || [];
        const escapeExpenseHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const lines = ["<b>📖 ИСТОРИЯ РАСХОДОВ</b>", "<i>Последние записи по автомобилю.</i>", "━━━━━━━━━━━━━━━━━━━━"];
        if (records.length === 0) {
          lines.push("✨ История пока пуста.", "Нажми «➕ Добавить расход», чтобы сохранить первую запись.");
        } else {
          records.forEach((item, index) => {
            const parts = [
              "<b>" + (index + 1) + ". " + escapeExpenseHtml(item.category) + "</b>",
              "🗓️ Дата: " + escapeExpenseHtml(item.expense_date),
              "💳 Сумма: <b>" + Number(item.amount).toLocaleString("ru-RU") + " тг</b>"
            ];
            if (item.notes) parts.push("📝 " + escapeExpenseHtml(item.notes));
            lines.push(parts.join("\n"));
          });
        }
        reply = lines.join("\n\n");
        replyParseMode = "HTML";
        replyPhoto = "https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=1600&q=80";
        keyboard = expensesKeyboard;
      } else if (text === "\u{1F4CA} \u0418\u0442\u043E\u0433\u0438 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        const result = await env.DB.prepare(
          "SELECT category, SUM(amount) AS total FROM expenses WHERE telegram_id = ? AND vehicle_id = ? GROUP BY category ORDER BY total DESC"
        ).bind(userId, activeVehicleId).all();
        const totals = result.results || [];
        const overall = totals.reduce((sum, item) => sum + Number(item.total || 0), 0);
        const escapeExpenseHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const lines = ["<b>📊 ИТОГИ РАСХОДОВ</b>", "<i>Сводка затрат за всё время.</i>", "━━━━━━━━━━━━━━━━━━━━"];
        if (totals.length === 0) {
          lines.push("✨ Пока нет записанных расходов.");
        } else {
          totals.forEach((item) => {
            lines.push("▪️ " + escapeExpenseHtml(item.category) + " — <b>" + Number(item.total).toLocaleString("ru-RU") + " тг</b>");
          });
          lines.push("━━━━━━━━━━━━━━━━━━━━", "💰 <b>ВСЕГО: " + overall.toLocaleString("ru-RU") + " тг</b>");
        }
        reply = lines.join("\n\n");
        replyParseMode = "HTML";
        replyPhoto = "https://images.unsplash.com/photo-1662782217021-ea09e857678c?auto=format&fit=crop&w=1600&q=80";
        keyboard = expensesKeyboard;
      } else if (text === "\u23F0 \u041D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        reply = "\u23f0 \u041d\u0410\u041f\u041e\u041c\u0418\u041d\u0410\u041d\u0418\u042f \u041f\u041e \u0410\u0412\u0422\u041e\u041c\u041e\u0411\u0418\u041b\u042e\n\n\u041d\u0435 \u0434\u0435\u0440\u0436\u0438 \u0432\u0430\u0436\u043d\u044b\u0435 \u0434\u0430\u0442\u044b \u0432 \u0433\u043e\u043b\u043e\u0432\u0435 \u2014 \u044f \u043f\u043e\u043c\u043e\u0433\u0443 \u043d\u0438\u0447\u0435\u0433\u043e \u043d\u0435 \u0437\u0430\u0431\u044b\u0442\u044c.\n\n\ud83d\udee0\ufe0f \u0417\u0430\u043c\u0435\u043d\u0430 \u043c\u0430\u0441\u043b\u0430, \u043e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435, \u0441\u0442\u0440\u0430\u0445\u043e\u0432\u043a\u0430, \u0442\u0435\u0445\u043e\u0441\u043c\u043e\u0442\u0440 \u0438 \u0434\u0440\u0443\u0433\u0438\u0435 \u0432\u0430\u0436\u043d\u044b\u0435 \u0441\u043e\u0431\u044b\u0442\u0438\u044f.\n\n\ud83d\udd14 \u042f \u043d\u0430\u043f\u043e\u043c\u043d\u044e \u0437\u0430 3 \u0434\u043d\u044f \u0434\u043e \u0434\u0430\u0442\u044b \u0438 \u043f\u043e\u0432\u0442\u043e\u0440\u044e \u0443\u0432\u0435\u0434\u043e\u043c\u043b\u0435\u043d\u0438\u0435 \u0432 \u0441\u0430\u043c \u0434\u0435\u043d\u044c.\n\n\ud83d\udcc5 \u041d\u0430\u043f\u043e\u043c\u0438\u043d\u0430\u043d\u0438\u044f \u0441\u043e\u0445\u0440\u0430\u043d\u044f\u044e\u0442\u0441\u044f \u043e\u0442\u0434\u0435\u043b\u044c\u043d\u043e \u0434\u043b\u044f \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u043e\u0433\u043e \u0430\u0432\u0442\u043e\u043c\u043e\u0431\u0438\u043b\u044f.";
        replyPhoto = "https://images.pexels.com/photos/30708512/pexels-photo-30708512.jpeg?auto=compress&cs=tinysrgb&w=1200";
        keyboard = remindersKeyboard;
      } else if (text === "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435") {
        await saveState("reminder_title", {});
        reply = "\u041D\u0430\u043F\u0438\u0448\u0438, \u043E \u0447\u0451\u043C \u043D\u0430\u043F\u043E\u043C\u043D\u0438\u0442\u044C.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430, \u0442\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440 \u0438\u043B\u0438 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u0435 \u0441\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0438.\n\n\u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.";
        keyboard = remindersKeyboard;
      } else if (text === "\u{1F4D6} \u0421\u043F\u0438\u0441\u043E\u043A \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0439") {
        await env.DB.prepare(
          "DELETE FROM user_states WHERE telegram_id = ?"
        ).bind(userId).run();
        const result = await env.DB.prepare(
          "SELECT title, reminder_date FROM reminders WHERE telegram_id = ? AND vehicle_id = ? AND reminder_date >= date('now', '+5 hours') ORDER BY reminder_date ASC LIMIT 30"
        ).bind(userId, activeVehicleId).all();
        const records = result.results || [];
        const listTitle = locale === "kk" ? "📅 АЛДАҒЫ ЕСКЕ САЛҒЫШТАР" : locale === "en" ? "📅 UPCOMING REMINDERS" : "📅 СПИСОК НАПОМИНАНИЙ";
        const dateLabel = locale === "kk" ? "Күні" : locale === "en" ? "Date" : "Дата";
        if (records.length === 0) {
          reply = locale === "kk"
            ? "📭 Әзірге белсенді еске салғыштар жоқ.\n\n➕ «Еске салғыш қосу» батырмасын басып, біріншісін жасаңыз."
            : locale === "en"
              ? "📭 You don’t have any active reminders yet.\n\n➕ Tap “Add reminder” to create your first one."
              : "📭 Пока активных напоминаний нет.\n\n➕ Нажми «Добавить напоминание», чтобы создать первое.";
        } else {
          reply = listTitle + "\n\n";
          records.forEach((item, index) => {
            const parts = item.reminder_date.split("-");
            const displayDate = parts[2] + "." + parts[1] + "." + parts[0];
            reply += "🔔 " + (index + 1) + ". " + item.title + "\n📆 " + dateLabel + ": " + displayDate + "\n\n";
          });
        }
        replyPhoto = "https://lhbgmigqpvlrqwrhlnwh.supabase.co/storage/v1/object/public/blog-images/evergreen/ultimate-timeline-finding-summer-sublet.png";
        keyboard = remindersKeyboard;
      } else if (text === "\u{1F4CB} \u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        reply = locale === "kk"
          ? "📁 АВТОҚҰЖАТТАР\n\nКөлігіңе қатысты маңызды құжаттар бір жерде сақталады.\n\n🛡️ Сақтандыру полисі\n📄 Тіркеу куәлігі\n🔍 Техникалық байқау\n🪪 Жүргізуші куәлігі\n\n⏳ Құжаттардың жарамдылық мерзімін бақылап отыр."
          : locale === "en"
            ? "📁 VEHICLE DOCUMENTS\n\nKeep your important vehicle paperwork neatly organized in one place.\n\n🛡️ Insurance policy\n📄 Registration certificate\n🔍 Inspection certificate\n🪪 Driving licence\n\n⏳ Keep an eye on every expiry date."
            : "📁 ДОКУМЕНТЫ АВТОМОБИЛЯ\n\nВсе важные документы автомобиля — в одном удобном месте.\n\n🛡️ Страховой полис\n📄 Свидетельство о регистрации\n🔍 Техосмотр\n🪪 Водительское удостоверение\n\n⏳ Следи за сроками действия и ничего не упускай.";
        replyPhoto = "https://www.motorproz.co.uk/assets/blog/v62-form-explained-hero.jpg";
        keyboard = documentsKeyboard;
      } else if (text === "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442") {
        await saveState("document_type", {});
        reply = "\u0412\u044B\u0431\u0435\u0440\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0445\u043E\u0447\u0435\u0448\u044C \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C.";
        keyboard = documentTypeKeyboard;
      } else if (text === "\u{1F4D6} \u0421\u043F\u0438\u0441\u043E\u043A \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432") {
        await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
        const result = await env.DB.prepare(
          "SELECT id, document_type, expiry_date, notes FROM documents WHERE telegram_id = ? AND vehicle_id = ? ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END, expiry_date ASC, id DESC LIMIT 30"
        ).bind(userId, activeVehicleId).all();
        const records = result.results || [];
        const title = locale === "kk" ? "📚 ҚҰЖАТТАР ТІЗІМІ" : locale === "en" ? "📚 DOCUMENT LIBRARY" : "📚 МОИ ДОКУМЕНТЫ";
        if (records.length) await saveState("document_select", { document_ids: records.map((item) => Number(item.id)) });
        const noExpiry = locale === "kk" ? "Мерзімсіз" : locale === "en" ? "No expiry date" : "Без срока окончания";
        const expiryLabel = locale === "kk" ? "Жарамды:" : locale === "en" ? "Valid until:" : "Действует до:";
        const noteLabel = locale === "kk" ? "Ескерту:" : locale === "en" ? "Note:" : "Примечание:";
        if (records.length === 0) {
          reply = locale === "kk"
            ? "📭 Әзірге құжаттар қосылмаған.\n\n➕ «Құжат қосу» батырмасын басып, алғашқы құжатыңды сақта."
            : locale === "en"
              ? "📭 No documents have been added yet.\n\n➕ Tap “Add document” to save your first one."
              : "📭 Пока здесь нет документов.\n\n➕ Нажми «Добавить документ», чтобы сохранить первый.";
        } else {
          const today = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
          reply = title + "\n\n";
          records.forEach((item, index) => {
            let displayDate = noExpiry;
            let status = "📌";
            if (item.expiry_date) {
              const parts = item.expiry_date.split("-");
              displayDate = parts[2] + "." + parts[1] + "." + parts[0];
              const daysLeft = Math.ceil((Date.parse(item.expiry_date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000);
              if (daysLeft < 0) status = locale === "kk" ? "🔴 МЕРЗІМІ ӨТКЕН" : locale === "en" ? "🔴 EXPIRED" : "🔴 СРОК ИСТЁК";
              else if (daysLeft <= 30) status = locale === "kk" ? "🟡 ЖАҚЫНДА АЯҚТАЛАДЫ" : locale === "en" ? "🟡 EXPIRING SOON" : "🟡 СКОРО ЗАКОНЧИТСЯ";
              else status = locale === "kk" ? "🟢 ЖАРАМДЫ" : locale === "en" ? "🟢 VALID" : "🟢 ДЕЙСТВУЕТ";
            }
            reply += "━━━━━━━━━━━━━━\n📄 " + (index + 1) + ". " + item.document_type + "\n" + status + "\n📅 " + expiryLabel + " " + displayDate;
            if (item.notes) reply += "\n📝 " + noteLabel + " " + item.notes;
            reply += "\n\n";
          });
          reply += locale === "kk"
            ? "━━━━━━━━━━━━━━\n📂 Құжаттар тек таңдалған көлікке қатысты көрсетіледі.\n\nҚұжатты ашу үшін оның нөмірін жіберіңіз."
            : locale === "en"
              ? "━━━━━━━━━━━━━━\n📂 Documents shown belong to the currently selected vehicle.\n\nSend a document number to open its card."
              : "━━━━━━━━━━━━━━\n📂 Здесь показаны документы выбранного автомобиля.\n\nОтправь номер документа, чтобы открыть его карточку.";
        }
        replyPhoto = "https://www.motorproz.co.uk/assets/blog/v62-form-explained-hero.jpg";
        keyboard = documentsKeyboard;
      } else {
        const state = await env.DB.prepare(
          "SELECT step, data FROM user_states WHERE telegram_id = ?"
        ).bind(userId).first();
        if (state) {
          const data = JSON.parse(state.data || "{}");
          if (state.step === "support_user_new") {
            if (!text || text.length > 3500) {
              reply = locale === "kk" ? "Хабарлама бос болмауы және 3500 таңбадан аспауы керек." : locale === "en" ? "Your message must not be empty or exceed 3500 characters." : "Сообщение не должно быть пустым и не должно превышать 3500 символов.";
              keyboard = { keyboard: [[{ text: "/cancel" }]], resize_keyboard: true };
            } else {
              const created = await env.DB.prepare("INSERT INTO support_tickets (user_telegram_id, user_first_name, username, status) VALUES (?, ?, ?, 'open')").bind(userId, message.from.first_name || null, message.from.username || null).run();
              const ticketId = Number(created.meta?.last_row_id);
              if (!Number.isInteger(ticketId) || ticketId <= 0) throw new Error("Не удалось получить ID обращения");
              await env.DB.prepare("INSERT INTO support_messages (ticket_id, sender_type, message_text) VALUES (?, 'user', ?)").bind(ticketId, text).run();
              await env.DB.prepare("UPDATE support_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(ticketId).run();
              await saveState("support_user_reply", { ticket_id: ticketId });
              if (env.ADMIN_TELEGRAM_ID) {
                try {
                  const response = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: env.ADMIN_TELEGRAM_ID, text: "📩 Новое обращение #" + ticketId + "\nОт: " + (message.from.first_name || "Пользователь") + (message.from.username ? " (@" + message.from.username + ")" : "") + "\n\n" + text }) });
                  const result = await response.json(); if (!response.ok || !result.ok) console.error("Ошибка уведомления администратора:", result.description || response.status);
                } catch (error) { console.error("Ошибка уведомления администратора:", error); }
              }
              reply = locale === "kk" ? "✅ Өтінішіңіз #" + ticketId + " қабылданды. Осы чатта қосымша хабарлама жібере аласыз." : locale === "en" ? "✅ Your ticket #" + ticketId + " has been received. You can send follow-up messages here." : "✅ Обращение #" + ticketId + " принято. Можешь отправлять дополнительные сообщения в этом чате.";
              keyboard = { keyboard: [[{ text: locale === "kk" ? "❌ Өтінішті жабу" : locale === "en" ? "❌ Close ticket" : "❌ Закрыть обращение" }], [{ text: "/cancel" }]], resize_keyboard: true };
            }
          } else if (state.step === "support_user_select") {
            const selected = (data.tickets || []).find(ticket => ticket.label === text);
            if (!selected) {
              reply = locale === "kk" ? "Тізімнен өтінішті таңдаңыз немесе /cancel жіберіңіз." : locale === "en" ? "Choose a ticket from the list or send /cancel." : "Выбери обращение из списка или отправь /cancel.";
              keyboard = { keyboard: (data.tickets || []).map(ticket => [{ text: ticket.label }]).concat([[{ text: "/cancel" }]]), resize_keyboard: true };
            } else {
              const ticket = await env.DB.prepare("SELECT id FROM support_tickets WHERE id = ? AND user_telegram_id = ? AND status = 'open'").bind(Number(selected.id), userId).first();
              if (!ticket) {
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
                reply = locale === "kk" ? "Өтініш табылмады немесе жабылған." : locale === "en" ? "Ticket not found or already closed." : "Обращение не найдено или уже закрыто.";
                keyboard = mainKeyboard;
              } else {
                const history = await env.DB.prepare("SELECT sender_type, message_text FROM support_messages WHERE ticket_id = ? ORDER BY id DESC LIMIT 8").bind(ticket.id).all();
                const transcript = (history.results || []).reverse().map(item => (item.sender_type === "admin" ? "👨‍🔧 Разработчик: " : "👤 Ты: ") + item.message_text).join("\n\n");
                await saveState("support_user_reply", { ticket_id: Number(ticket.id) });
                reply = "📨 Обращение #" + ticket.id + "\n\n" + (transcript || "История пока пуста.") + "\n\nМожешь написать сообщение или закрыть обращение.";
                keyboard = { keyboard: [[{ text: locale === "kk" ? "❌ Өтінішті жабу" : locale === "en" ? "❌ Close ticket" : "❌ Закрыть обращение" }], [{ text: "/cancel" }]], resize_keyboard: true };
              }
            }
          } else if (state.step === "support_user_reply") {
            const closeText = locale === "kk" ? "❌ Өтінішті жабу" : locale === "en" ? "❌ Close ticket" : "❌ Закрыть обращение";
            if (text === closeText || text === "/close") {
              await env.DB.prepare("UPDATE support_tickets SET status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_telegram_id = ?").bind(Number(data.ticket_id), userId).run();
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = locale === "kk" ? "✅ Өтініш жабылды." : locale === "en" ? "✅ Your ticket has been closed." : "✅ Обращение закрыто.";
              keyboard = mainKeyboard;
            } else if (!text || text.length > 3500) {
              reply = locale === "kk" ? "Хабарлама бос болмауы және 3500 таңбадан аспауы керек." : locale === "en" ? "Your message must not be empty or exceed 3500 characters." : "Сообщение не должно быть пустым и не должно превышать 3500 символов.";
              keyboard = { keyboard: [[{ text: closeText }], [{ text: "/cancel" }]], resize_keyboard: true };
            } else {
              const ticket = await env.DB.prepare("SELECT id FROM support_tickets WHERE id = ? AND user_telegram_id = ? AND status = 'open'").bind(Number(data.ticket_id), userId).first();
              if (!ticket) {
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
                reply = locale === "kk" ? "Өтініш табылмады немесе жабылған." : locale === "en" ? "Ticket not found or already closed." : "Обращение не найдено или уже закрыто.";
                keyboard = mainKeyboard;
              } else {
                await env.DB.prepare("INSERT INTO support_messages (ticket_id, sender_type, message_text) VALUES (?, 'user', ?)").bind(ticket.id, text).run();
                await env.DB.prepare("UPDATE support_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(ticket.id).run();
                try {
                  const response = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: env.ADMIN_TELEGRAM_ID, text: "💬 Новое сообщение по обращению #" + ticket.id + "\nОт: " + (message.from.first_name || "Пользователь") + "\n\n" + text }) });
                  const result = await response.json(); if (!response.ok || !result.ok) console.error("Ошибка уведомления администратора:", result.description || response.status);
                } catch (error) { console.error("Ошибка уведомления администратора:", error); }
                reply = locale === "kk" ? "✅ Хабарлама өтінішке қосылды." : locale === "en" ? "✅ Your message was added to the ticket." : "✅ Сообщение добавлено к обращению.";
                keyboard = { keyboard: [[{ text: closeText }], [{ text: "/cancel" }]], resize_keyboard: true };
              }
            }
          } else if (state.step === "support_admin_select" && (!env.ADMIN_TELEGRAM_ID || String(userId) !== String(env.ADMIN_TELEGRAM_ID))) {
            await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
            reply = "⛔ Доступ запрещён.";
            keyboard = mainKeyboard;
          } else if (state.step === "support_admin_select") {
            const selected = (data.tickets || []).find(ticket => ticket.label === text);
            if (selected) {
              const history = await env.DB.prepare("SELECT sender_type, message_text FROM support_messages WHERE ticket_id = ? ORDER BY id DESC LIMIT 12").bind(Number(selected.id)).all();
              const transcript = (history.results || []).reverse().map(item => (item.sender_type === "admin" ? "👨‍🔧 Разработчик: " : "👤 Пользователь: ") + item.message_text).join("\n\n");
              await saveState("support_admin_reply", { ticket_id: Number(selected.id) });
              reply = "📨 Обращение #" + selected.id + "\n\n" + (transcript || "История пока пуста.") + "\n\n✍️ Напиши ответ. /close — закрыть, /cancel — выйти.";
              keyboard = { keyboard: [[{ text: "/close" }], [{ text: "/cancel" }]], resize_keyboard: true };
            } else {
              reply = "Выбери обращение из списка или отправь /cancel.";
              keyboard = { keyboard: (data.tickets || []).map(ticket => [{ text: ticket.label }]).concat([[{ text: "/cancel" }]]), resize_keyboard: true };
            }
          } else if (state.step === "support_admin_reply") {
            if (!env.ADMIN_TELEGRAM_ID || String(userId) !== String(env.ADMIN_TELEGRAM_ID)) {
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = "⛔ Доступ запрещён.";
              keyboard = mainKeyboard;
            } else if (text === "/close") {
              await env.DB.prepare("UPDATE support_tickets SET status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(Number(data.ticket_id)).run();
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = "✅ Обращение #" + data.ticket_id + " закрыто.";
              keyboard = mainKeyboard;
            } else if (!text || text.length > 3500) {
              reply = "Сообщение не должно быть пустым и не должно превышать 3500 символов.";
              keyboard = { keyboard: [[{ text: "/close" }], [{ text: "/cancel" }]], resize_keyboard: true };
            } else {
              const ticket = await env.DB.prepare("SELECT user_telegram_id, status FROM support_tickets WHERE id = ?").bind(Number(data.ticket_id)).first();
              if (!ticket || ticket.status !== "open") {
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
                reply = "Обращение не найдено или уже закрыто.";
                keyboard = mainKeyboard;
              } else {
                await env.DB.prepare("INSERT INTO support_messages (ticket_id, sender_type, message_text) VALUES (?, 'admin', ?)").bind(Number(data.ticket_id), text).run();
                await env.DB.prepare("UPDATE support_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(Number(data.ticket_id)).run();
                let delivered = false;
                try {
                  const response = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: ticket.user_telegram_id, text: "💬 Ответ разработчика по обращению #" + data.ticket_id + ":\n\n" + text }) });
                  const result = await response.json(); delivered = Boolean(response.ok && result.ok);
                  if (!delivered) console.error("Не удалось доставить ответ пользователю:", result.description || response.status);
                } catch (error) { console.error("Ошибка доставки ответа:", error); }
                reply = delivered ? "✅ Ответ по обращению #" + data.ticket_id + " отправлен." : "⚠️ Ответ сохранён, но Telegram не подтвердил доставку.";
                keyboard = { keyboard: [[{ text: "/close" }], [{ text: "/cancel" }]], resize_keyboard: true };
              }
            }
          } else if (state.step === "vehicle_delete_select") {
            const choice = (data.vehicles || []).find(item => item.label === text);
            if (text === "\u2B05\uFE0F \u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u043C\u0435\u043D\u044E" || text.toLowerCase() === "\u043D\u0435\u0442") {
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = locale === "kk" ? "\u0416\u043E\u044E \u0431\u043E\u043B\u0434\u044B\u0440\u044B\u043B\u0434\u044B." : locale === "en" ? "Vehicle deletion cancelled." : "Удаление автомобиля отменено.";
              keyboard = settingsKeyboard;
            } else if (choice) {
              const owned = await env.DB.prepare("SELECT id, brand, model, year FROM vehicles WHERE id = ? AND telegram_id = ?").bind(choice.id, userId).first();
              if (!owned) {
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
                reply = locale === "kk" ? "\u041A\u04E9\u043B\u0456\u043A \u0442\u0430\u0431\u044B\u043B\u043C\u0430\u0434\u044B. \u049A\u0430\u0439\u0442\u0430 \u0431\u0430\u0441\u0442\u0430\u04A3\u044B\u0437." : locale === "en" ? "Vehicle not found. Please start again." : "Автомобиль не найден. Начни заново.";
                keyboard = settingsKeyboard;
              } else {
                await saveState("vehicle_delete_confirm", { vehicle_id: Number(owned.id) });
                reply = locale === "kk" ? "\u26A0\uFE0F " + [owned.brand, owned.model, owned.year].filter(Boolean).join(" ") + " \u0436\u04D9\u043D\u0435 \u043E\u0493\u0430\u043D \u049B\u0430\u0442\u044B\u0441\u0442\u044B \u0431\u0430\u0440\u043B\u044B\u049B \u0434\u0435\u0440\u0435\u043A\u0442\u0435\u0440 \u0436\u043E\u0439\u044B\u043B\u0430\u0434\u044B. \u0411\u04B1\u043B \u04D9\u0440\u0435\u043A\u0435\u0442\u0442\u0456 \u043A\u0435\u0439\u0456\u043D \u049B\u0430\u0439\u0442\u0430\u0440\u0443 \u043C\u04AF\u043C\u043A\u0456\u043D \u0435\u043C\u0435\u0441. \u0420\u0430\u0441\u0442\u0430\u0439\u0441\u044B\u0437 \u0431\u0430?" : locale === "en" ? "\u26A0\uFE0F Delete " + [owned.brand, owned.model, owned.year].filter(Boolean).join(" ") + " and all its related records permanently? This cannot be undone. Reply yes to confirm or no to cancel." : "\u26A0\uFE0F Удалить " + [owned.brand, owned.model, owned.year].filter(Boolean).join(" ") + " и все связанные с ним записи безвозвратно? Это действие нельзя отменить. Напиши «да» для подтверждения или «нет» для отмены.";
                keyboard = { keyboard: [[{ text: locale === "kk" ? "\u0418\u04D9" : locale === "en" ? "Yes" : "Да" }, { text: locale === "kk" ? "\u0416\u043E\u049B" : locale === "en" ? "No" : "Нет" }], [{ text: label("back") }]], resize_keyboard: true };
              }
            } else {
              reply = locale === "kk" ? "\u0422\u0456\u0437\u0456\u043C\u0434\u0435\u0433\u0456 \u043A\u04E9\u043B\u0456\u043A \u043D\u04E9\u043C\u0456\u0440\u0456\u043D \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437." : locale === "en" ? "Choose a vehicle from the list or cancel." : "Выбери автомобиль из списка или отмени удаление.";
              keyboard = { keyboard: (data.vehicles || []).map(item => [{ text: item.label }]).concat([[{ text: label("back") }]]), resize_keyboard: true };
            }
          } else if (state.step === "vehicle_delete_confirm") {
            if (text.toLowerCase() === "\u0434\u0430") {
              const vehicleId = Number(data.vehicle_id);
              const target = await env.DB.prepare("SELECT id FROM vehicles WHERE id = ? AND telegram_id = ?").bind(vehicleId, userId).first();
              if (!target) {
                reply = locale === "kk" ? "\u041A\u04E9\u043B\u0456\u043A \u0431\u04B1\u0440\u044B\u043D \u0436\u043E\u0439\u044B\u043B\u0493\u0430\u043D." : locale === "en" ? "This vehicle has already been deleted." : "Этот автомобиль уже удалён.";
              } else {
                const activeLink = await env.DB.prepare("SELECT vehicle_id FROM user_active_vehicle WHERE telegram_id = ?").bind(userId).first();
                const wasActive = activeLink && Number(activeLink.vehicle_id) === vehicleId;
                await env.DB.batch([
                  env.DB.prepare("DELETE FROM expenses WHERE telegram_id = ? AND vehicle_id = ?").bind(userId, vehicleId),
                  env.DB.prepare("DELETE FROM maintenance WHERE telegram_id = ? AND vehicle_id = ?").bind(userId, vehicleId),
                  env.DB.prepare("DELETE FROM reminders WHERE telegram_id = ? AND vehicle_id = ?").bind(userId, vehicleId),
                  env.DB.prepare("DELETE FROM documents WHERE telegram_id = ? AND vehicle_id = ?").bind(userId, vehicleId),
                  env.DB.prepare("DELETE FROM vehicle_photos WHERE telegram_id = ? AND vehicle_id = ?").bind(userId, vehicleId),
                  env.DB.prepare("DELETE FROM user_active_vehicle WHERE telegram_id = ? AND vehicle_id = ?").bind(userId, vehicleId),
                  env.DB.prepare("DELETE FROM vehicles WHERE id = ? AND telegram_id = ?").bind(vehicleId, userId)
                ]);
                if (wasActive) {
                  const nextVehicle = await env.DB.prepare("SELECT id FROM vehicles WHERE telegram_id = ? ORDER BY id LIMIT 1").bind(userId).first();
                  if (nextVehicle) await env.DB.prepare("INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id").bind(userId, nextVehicle.id).run();
                }
                reply = locale === "kk" ? "\u2705 \u041A\u04E9\u043B\u0456\u043A \u0436\u04D9\u043D\u0435 \u043E\u0493\u0430\u043D \u049B\u0430\u0442\u044B\u0441\u0442\u044B \u0431\u0430\u0440\u043B\u044B\u049B \u0434\u0435\u0440\u0435\u043A\u0442\u0435\u0440 \u0436\u043E\u0439\u044B\u043B\u0434\u044B." : locale === "en" ? "\u2705 Vehicle and all related records have been permanently deleted." : "\u2705 Автомобиль и все связанные с ним записи удалены.";
              }
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              keyboard = settingsKeyboard;
            } else if (text.toLowerCase() === "\u043D\u0435\u0442" || text === "\u2B05\uFE0F \u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u043C\u0435\u043D\u044E") {
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = locale === "kk" ? "\u0416\u043E\u044E \u0431\u043E\u043B\u0434\u044B\u0440\u044B\u043B\u0434\u044B. \u0414\u0435\u0440\u0435\u043A\u0442\u0435\u0440 \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B." : locale === "en" ? "Deletion cancelled. No data was changed." : "Удаление отменено. Данные сохранены.";
              keyboard = settingsKeyboard;
            } else {
              reply = locale === "kk" ? "\u0420\u0430\u0441\u0442\u0430\u0443 \u04AF\u0448\u0456\u043D \u00AB\u0418\u04D9\u00BB \u043D\u0435\u043C\u0435\u0441\u0435 \u00AB\u0416\u043E\u049B\u00BB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437." : locale === "en" ? "Reply yes to confirm or no to cancel." : "Напиши «да» для подтверждения или «нет» для отмены.";
              keyboard = { keyboard: [[{ text: locale === "kk" ? "\u0418\u04D9" : locale === "en" ? "Yes" : "Да" }, { text: locale === "kk" ? "\u0416\u043E\u049B" : locale === "en" ? "No" : "Нет" }], [{ text: label("back") }]], resize_keyboard: true };
            }
          } else if (state.step === "account_delete_confirm") {
            if (text.toLowerCase() === "\u0434\u0430") {
              await env.DB.batch([
                env.DB.prepare("DELETE FROM expenses WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM maintenance WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM documents WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM reminders WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM vehicle_photos WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM user_active_vehicle WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM vehicles WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM vehicles_old WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM user_preferences WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId),
                env.DB.prepare("DELETE FROM processed_updates WHERE chat_id = ? AND update_id < ?").bind(String(chatId), updateId)
              ]);
              reply = locale === "kk" ? "\u2705 \u0410\u043A\u043A\u0430\u0443\u043D\u0442 \u0436\u04D9\u043D\u0435 \u043E\u0493\u0430\u043D \u049B\u0430\u0442\u044B\u0441\u0442\u044B \u0431\u0430\u0440\u043B\u044B\u049B \u0434\u0435\u0440\u0435\u043A\u0442\u0435\u0440 \u0436\u043E\u0439\u044B\u043B\u0434\u044B. \u049A\u0430\u0439\u0442\u0430 \u0431\u0430\u0441\u0442\u0430\u0443 \u04AF\u0448\u0456\u043D /start \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437." : locale === "en" ? "\u2705 Your account and all associated data have been deleted. Send /start to use the bot again." : "\u2705 Твой аккаунт и все связанные данные удалены. Чтобы начать заново, отправь /start.";
              keyboard = languageKeyboard;
            } else if (text.toLowerCase() === "\u043D\u0435\u0442") {
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = locale === "kk" ? "\u0416\u043E\u044E \u0442\u043E\u049B\u0442\u0430\u0442\u044B\u043B\u0434\u044B. \u0414\u0435\u0440\u0435\u043A\u0442\u0435\u0440\u0456\u04A3\u0456\u0437 \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B." : locale === "en" ? "Deletion cancelled. Your data is unchanged." : "Удаление отменено. Данные сохранены.";
              keyboard = settingsKeyboard;
            } else {
              reply = locale === "kk" ? "\u0420\u0430\u0441\u0442\u0430\u0443 \u04AF\u0448\u0456\u043D \xAB\u0438\u04D9\xBB \u043D\u0435\u043C\u0435\u0441\u0435 \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437." : locale === "en" ? "Reply \"yes\" to confirm or \"no\" to cancel." : "Напиши «да» для подтверждения или «нет» для отмены.";
              keyboard = settingsKeyboard;
            }
          } else if (state.step === "vehicle_photo_upload") {
            reply = locale === "kk" ? "📸 Көлігіңіздің фотосын жіберіңіз немесе /cancel арқылы тоқтатыңыз." : locale === "en" ? "📸 Please send a vehicle photo, or use /cancel to stop." : "📸 Отправь фотографию автомобиля или отправь /cancel для отмены.";
            keyboard = { keyboard: [[{ text: "/cancel" }]], resize_keyboard: true };
          } else if (state.step === "mileage_menu") {
            if (text === "1") {
              await saveState("mileage_current", {});
              reply = "\u041D\u0430\u043F\u0438\u0448\u0438 \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.";
            } else if (text === "2") {
              await saveState("oil_last_change", {});
              reply = "\u041D\u0430 \u043A\u0430\u043A\u043E\u043C \u043F\u0440\u043E\u0431\u0435\u0433\u0435 \u0431\u044B\u043B\u0430 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430? \u041D\u0430\u043F\u0438\u0448\u0438 \u0447\u0438\u0441\u043B\u043E \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.";
            } else if (text === "3") {
              await saveState("oil_interval", {});
              reply = "\u0423\u043A\u0430\u0436\u0438 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430 \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445. \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 8000.";
            } else {
              reply = "\u041E\u0442\u043F\u0440\u0430\u0432\u044C 1, 2 \u0438\u043B\u0438 3.";
            }
          } else if (state.step === "mileage_current") {
            const mileage = parseMileage(text);
            if (!Number.isInteger(mileage) || mileage < 0) {
              reply = "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 312600.";
            } else {
              await env.DB.prepare("UPDATE vehicles SET mileage = ? WHERE id = ? AND telegram_id = ?").bind(mileage, activeVehicleId, userId).run();
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = "\u2705 \u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u043E\u0431\u043D\u043E\u0432\u043B\u0451\u043D: " + mileage.toLocaleString("ru-RU") + " \u043A\u043C.";
              const oil = await env.DB.prepare("SELECT oil_change_mileage, oil_change_interval_km, oil_change_notified FROM vehicles WHERE id = ? AND telegram_id = ?").bind(activeVehicleId, userId).first();
              if (oil && oil.oil_change_mileage !== null && oil.oil_change_interval_km) {
                const next = Number(oil.oil_change_mileage) + Number(oil.oil_change_interval_km);
                if (mileage >= next - 500 && Number(oil.oil_change_notified) === 0) {
                  const notice = (locale === "kk" ? "\u{1F6E2}\uFE0F \u041C\u0430\u0439 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443 \u0443\u0430\u049B\u044B\u0442\u044B \u0436\u0430\u049B\u044B\u043D\u0434\u0430\u0434\u044B!" : locale === "en" ? "\u{1F6E2}\uFE0F Oil change is coming up!" : "\u{1F6E2}\uFE0F \u0421\u043A\u043E\u0440\u043E \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430!") + "\n\n" + (locale === "kk" ? "\u0410\u0493\u044B\u043C\u0434\u0430\u0493\u044B \u0436\u04AF\u0440\u0456\u0441: " : locale === "en" ? "Current mileage: " : "\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433: ") + mileage.toLocaleString("ru-RU") + " \u043A\u043C\n" + (locale === "kk" ? "\u041A\u0435\u043B\u0435\u0441\u0456 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443: " : locale === "en" ? "Next change: " : "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0437\u0430\u043C\u0435\u043D\u0430: ") + next.toLocaleString("ru-RU") + " \u043A\u043C.\n" + (locale === "kk" ? "\u041C\u0430\u0439 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443\u0434\u044B \u0436\u043E\u0441\u043F\u0430\u0440\u043B\u0430\u04A3\u044B\u0437." : locale === "en" ? "Please plan the oil change." : "\u041F\u043E\u0440\u0430 \u0437\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0437\u0430\u043C\u0435\u043D\u0443 \u043C\u0430\u0441\u043B\u0430.");
                  const sent = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text: notice }) });
                  const sentResult = await sent.json();
                  if (!sent.ok || !sentResult.ok) throw new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435 \u043E \u0437\u0430\u043C\u0435\u043D\u0435 \u043C\u0430\u0441\u043B\u0430.");
                  await env.DB.prepare("UPDATE vehicles SET oil_change_notified = 1 WHERE id = ? AND telegram_id = ?").bind(activeVehicleId, userId).run();
                }
              }
            }
          } else if (state.step === "oil_last_change") {
            const mileage = parseMileage(text);
            if (!Number.isInteger(mileage) || mileage < 0 || activeVehicle && activeVehicle.mileage !== null && mileage > Number(activeVehicle.mileage)) {
              reply = "\u0423\u043A\u0430\u0436\u0438 \u0446\u0435\u043B\u044B\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430, \u043D\u0435 \u043F\u0440\u0435\u0432\u044B\u0448\u0430\u044E\u0449\u0438\u0439 \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.";
            } else {
              await env.DB.prepare("UPDATE vehicles SET oil_change_mileage = ?, oil_change_notified = 0 WHERE id = ? AND telegram_id = ?").bind(mileage, activeVehicleId, userId).run();
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = "\u2705 \u041F\u0440\u043E\u0431\u0435\u0433 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0439 \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D: " + mileage.toLocaleString("ru-RU") + " \u043A\u043C.";
            }
          } else if (state.step === "oil_interval") {
            const interval = Number(text.replace(/\s/g, ""));
            if (!Number.isInteger(interval) || interval < 1e3 || interval > 5e4) {
              reply = "\u0423\u043A\u0430\u0436\u0438 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C \u043E\u0442 1000 \u0434\u043E 50000 \u043A\u043C.";
            } else {
              await env.DB.prepare("UPDATE vehicles SET oil_change_interval_km = ?, oil_change_notified = 0 WHERE id = ? AND telegram_id = ?").bind(interval, activeVehicleId, userId).run();
              const oil = await env.DB.prepare("SELECT oil_change_mileage FROM vehicles WHERE id = ? AND telegram_id = ?").bind(activeVehicleId, userId).first();
              const next = oil && oil.oil_change_mileage !== null ? Number(oil.oil_change_mileage) + interval : null;
              if (next === null) {
                await saveState("oil_last_change", {});
              } else {
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              }
              reply = "\u2705 \u0418\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D: " + interval.toLocaleString("ru-RU") + " \u043A\u043C." + (next === null ? "\n\u0422\u0435\u043F\u0435\u0440\u044C \u0443\u043A\u0430\u0436\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0439 \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430." : "\n\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0437\u0430\u043C\u0435\u043D\u0430: " + next.toLocaleString("ru-RU") + " \u043A\u043C.\n\u041F\u0440\u0435\u0434\u0443\u043F\u0440\u0435\u0436\u0434\u0435\u043D\u0438\u0435 \u0437\u0430 500 \u043A\u043C: " + (next - 500).toLocaleString("ru-RU") + " \u043A\u043C.");
            }
          } else if (state.step === "vehicle_switch_select") {
            const choice = Number(text);
            const ids = Array.isArray(data.vehicle_ids) ? data.vehicle_ids : [];
            if (!Number.isInteger(choice) || choice < 1 || choice > ids.length) {
              reply = "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.";
              keyboard = vehiclesKeyboard;
            } else {
              const selectedCar = await env.DB.prepare(
                "SELECT id, brand, model FROM vehicles WHERE id = ? AND telegram_id = ?"
              ).bind(ids[choice - 1], userId).first();
              if (!selectedCar) {
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
                reply = "\u042D\u0442\u043E\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u041E\u0442\u043A\u0440\u043E\u0439 \u0441\u043C\u0435\u043D\u0443 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u0437\u0430\u043D\u043E\u0432\u043E.";
              } else {
                await env.DB.prepare(
                  "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
                ).bind(userId, selectedCar.id).run();
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
                reply = "\u2705 \u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u0438\u0437\u043C\u0435\u043D\u0451\u043D:\n\n" + (selectedCar.brand || "") + " " + (selectedCar.model || "");
              }
              keyboard = vehiclesKeyboard;
            }
          } else if (state.step === "expense_edit_select") {
            const choice = Number(text);
            const ids = Array.isArray(data.expense_ids) ? data.expense_ids : [];
            if (!Number.isInteger(choice) || choice < 1 || choice > ids.length) {
              reply = "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.";
              keyboard = expensesKeyboard;
            } else {
              const item = await env.DB.prepare(
                "SELECT id, category, expense_date, amount, notes FROM expenses WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
              ).bind(ids[choice - 1], userId, activeVehicleId).first();
              if (!item) {
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
                reply = "\u042D\u0442\u0430 \u0437\u0430\u043F\u0438\u0441\u044C \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u041E\u0442\u043A\u0440\u043E\u0439 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430\u043D\u043E\u0432\u043E.";
              } else {
                await saveState("expense_edit_category", {
                  expense_id: item.id,
                  category: item.category,
                  expense_date: item.expense_date,
                  amount: item.amount,
                  notes: item.notes || ""
                });
                reply = "\u0412\u044B\u0431\u0440\u0430\u043D\u0430 \u0437\u0430\u043F\u0438\u0441\u044C: " + item.category + ", " + item.expense_date + ", " + Number(item.amount).toLocaleString("ru-RU") + " \u0442\u0433.\n\n\u0423\u043A\u0430\u0436\u0438 \u043D\u043E\u0432\u0443\u044E \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E: \u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E, \u{1F527} \u0420\u0435\u043C\u043E\u043D\u0442, \u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438 \u0438\u043B\u0438 \u{1F4E6} \u0414\u0440\u0443\u0433\u043E\u0435.\n\u0427\u0442\u043E\u0431\u044B \u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0435\u0436\u043D\u044E\u044E, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.";
              }
              keyboard = expenseCategoryKeyboard;
            }
          } else if (state.step === "expense_edit_category") {
            const categories = {
              "\u0442\u043E\u043F\u043B\u0438\u0432\u043E": "\u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E",
              "\u0440\u0435\u043C\u043E\u043D\u0442": "\u{1F527} \u0420\u0435\u043C\u043E\u043D\u0442",
              "\u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438": "\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438",
              "\u0434\u0440\u0443\u0433\u043E\u0435": "\u{1F4E6} \u0414\u0440\u0443\u0433\u043E\u0435"
            };
            const selectedCategory = text.trim().replace(/^[^А-Яа-яЁёA-Za-z]+/, "").trim().toLowerCase();
            if (text.toLowerCase() !== "\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C" && !categories[selectedCategory]) {
              reply = "\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0435\u0451 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435. \u041C\u043E\u0436\u043D\u043E \u0442\u0430\u043A\u0436\u0435 \u043D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.";
            } else {
              if (text.toLowerCase() !== "\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C") {
                data.category = categories[selectedCategory];
              }
              await saveState("expense_edit_date", data);
              reply = "\u0423\u043A\u0430\u0436\u0438 \u043D\u043E\u0432\u0443\u044E \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.";
            }
            keyboard = expenseCategoryKeyboard;
          } else if (state.step === "expense_edit_date") {
            if (text.toLowerCase() === "\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C") {
              await saveState("expense_edit_amount", data);
              reply = "\u0423\u043A\u0430\u0436\u0438 \u043D\u043E\u0432\u0443\u044E \u0441\u0443\u043C\u043C\u0443 \u0432 \u0442\u0435\u043D\u0433\u0435 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.";
            } else {
              const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
              if (!match) {
                reply = "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.";
              } else {
                const day = Number(match[1]);
                const month = Number(match[2]);
                const year = Number(match[3]);
                const date = new Date(Date.UTC(year, month - 1, day));
                if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
                  reply = "\u0422\u0430\u043A\u043E\u0439 \u0434\u0430\u0442\u044B \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0435\u0451 \u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0441\u043D\u043E\u0432\u0430.";
                } else {
                  data.expense_date = text;
                  await saveState("expense_edit_amount", data);
                  reply = "\u0423\u043A\u0430\u0436\u0438 \u043D\u043E\u0432\u0443\u044E \u0441\u0443\u043C\u043C\u0443 \u0432 \u0442\u0435\u043D\u0433\u0435 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.";
                }
              }
            }
            keyboard = expensesKeyboard;
          } else if (state.step === "expense_edit_amount") {
            if (text.toLowerCase() === "\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C") {
              await saveState("expense_edit_notes", data);
              reply = "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043D\u043E\u0432\u044B\u0439 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439? \u041D\u0430\u043F\u0438\u0448\u0438 \u0435\u0433\u043E, \xAB\u043D\u0435\u0442\xBB \u0447\u0442\u043E\u0431\u044B \u043E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0438\u043B\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u0440\u0435\u0436\u043D\u0438\u0439.";
            } else {
              const amount = Number(text.replace(/\s/g, "").replace(",", "."));
              if (!Number.isFinite(amount) || amount <= 0) {
                reply = "\u0421\u0443\u043C\u043C\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F. \u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0443\u043C\u043C\u0443 \u0438\u043B\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.";
              } else {
                data.amount = amount;
                await saveState("expense_edit_notes", data);
                reply = "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043D\u043E\u0432\u044B\u0439 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439? \u041D\u0430\u043F\u0438\u0448\u0438 \u0435\u0433\u043E, \xAB\u043D\u0435\u0442\xBB \u0447\u0442\u043E\u0431\u044B \u043E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0438\u043B\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u0440\u0435\u0436\u043D\u0438\u0439.";
              }
            }
            keyboard = expensesKeyboard;
          } else if (state.step === "expense_edit_notes") {
            if (text.toLowerCase() === "\u043D\u0435\u0442") data.notes = "";
            else if (text.toLowerCase() !== "\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C") data.notes = text;
            const result = await env.DB.prepare(
              "UPDATE expenses SET category = ?, expense_date = ?, amount = ?, notes = ? WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
            ).bind(data.category, data.expense_date, data.amount, data.notes, data.expense_id, userId, activeVehicleId).run();
            await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
            if (result.meta && result.meta.changes > 0) {
              reply = "\u2705 \u0420\u0430\u0441\u0445\u043E\u0434 \u043E\u0431\u043D\u043E\u0432\u043B\u0451\u043D!\n\n\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F: " + data.category + "\n\u0414\u0430\u0442\u0430: " + data.expense_date + "\n\u0421\u0443\u043C\u043C\u0430: " + Number(data.amount).toLocaleString("ru-RU") + " \u0442\u0433" + (data.notes ? "\n\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439: " + data.notes : "");
            } else {
              reply = "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C: \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u043E\u043D\u0430 \u0443\u0436\u0435 \u0443\u0434\u0430\u043B\u0435\u043D\u0430.";
            }
            keyboard = expensesKeyboard;
          } else if (state.step === "expense_delete_select") {
            const choice = Number(text);
            const ids = Array.isArray(data.expense_ids) ? data.expense_ids : [];
            if (!Number.isInteger(choice) || choice < 1 || choice > ids.length) {
              reply = "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.";
            } else {
              const item = await env.DB.prepare(
                "SELECT id, category, expense_date, amount, notes FROM expenses WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
              ).bind(ids[choice - 1], userId, activeVehicleId).first();
              if (!item) {
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
                reply = "\u042D\u0442\u0430 \u0437\u0430\u043F\u0438\u0441\u044C \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u041E\u0442\u043A\u0440\u043E\u0439 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430\u043D\u043E\u0432\u043E.";
              } else {
                await saveState("expense_delete_confirm", { expense_id: item.id });
                reply = "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u044D\u0442\u0443 \u0437\u0430\u043F\u0438\u0441\u044C?\n\n" + item.category + "\n\u0414\u0430\u0442\u0430: " + item.expense_date + "\n\u0421\u0443\u043C\u043C\u0430: " + Number(item.amount).toLocaleString("ru-RU") + " \u0442\u0433" + (item.notes ? "\n\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439: " + item.notes : "") + "\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \xAB\u0434\u0430\xBB \u0434\u043B\u044F \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u044F \u0438\u043B\u0438 \xAB\u043D\u0435\u0442\xBB \u0434\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B.";
              }
            }
            keyboard = expensesKeyboard;
          } else if (state.step === "expense_delete_confirm") {
            await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
            if (text.toLowerCase() === "\u0434\u0430") {
              const result = await env.DB.prepare(
                "DELETE FROM expenses WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
              ).bind(data.expense_id, userId, activeVehicleId).run();
              reply = result.meta && result.meta.changes > 0 ? "\u{1F5D1} \u0420\u0430\u0441\u0445\u043E\u0434 \u0443\u0434\u0430\u043B\u0451\u043D." : "\u0417\u0430\u043F\u0438\u0441\u044C \u0443\u0436\u0435 \u043E\u0442\u0441\u0443\u0442\u0441\u0442\u0432\u0443\u0435\u0442 \u0438\u043B\u0438 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430.";
            } else if (text.toLowerCase() === "\u043D\u0435\u0442") {
              reply = "\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E. \u0417\u0430\u043F\u0438\u0441\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430.";
            } else {
              reply = "\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E: \u0434\u043B\u044F \u0431\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u0438 \u043D\u0443\u0436\u043D\u043E \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C \xAB\u0434\u0430\xBB \u0438\u043B\u0438 \xAB\u043D\u0435\u0442\xBB.";
            }
            keyboard = expensesKeyboard;
          } else if (state.step === "expense_category") {
            const categories = ["\u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E", "\u{1F527} \u0420\u0435\u043C\u043E\u043D\u0442", "\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438", "\u{1F4E6} \u0414\u0440\u0443\u0433\u043E\u0435"];
            if (!categories.includes(text)) {
              reply = "\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u043A\u043D\u043E\u043F\u043A\u043E\u0439: \u0442\u043E\u043F\u043B\u0438\u0432\u043E, \u0440\u0435\u043C\u043E\u043D\u0442, \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438 \u0438\u043B\u0438 \u0434\u0440\u0443\u0433\u043E\u0435.";
              keyboard = expenseCategoryKeyboard;
            } else {
              data.category = text;
              await saveState("expense_date", data);
              reply = "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 22.12.2026.";
              keyboard = expensesKeyboard;
            }
          } else if (state.step === "expense_date") {
            const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
            if (!match) {
              reply = "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 22.12.2026.";
            } else {
              const day = Number(match[1]);
              const month = Number(match[2]);
              const year = Number(match[3]);
              const date = new Date(Date.UTC(year, month - 1, day));
              if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
                reply = "\u0422\u0430\u043A\u043E\u0439 \u0434\u0430\u0442\u044B \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0435\u0451 \u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0441\u043D\u043E\u0432\u0430.";
              } else {
                data.expense_date = text;
                await saveState("expense_amount", data);
                reply = "\u0423\u043A\u0430\u0436\u0438 \u0441\u0443\u043C\u043C\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0442\u0435\u043D\u0433\u0435 \u0446\u0438\u0444\u0440\u0430\u043C\u0438.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 15000.";
              }
            }
          } else if (state.step === "expense_amount") {
            const amount = Number(text.replace(/\s/g, "").replace(",", "."));
            if (!Number.isFinite(amount) || amount <= 0) {
              reply = "\u0421\u0443\u043C\u043C\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F. \u041D\u0430\u043F\u0438\u0448\u0438 \u0435\u0451 \u0446\u0438\u0444\u0440\u0430\u043C\u0438, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 15000.";
            } else {
              data.amount = amount;
              await saveState("expense_notes", data);
              reply = "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439? \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 40 \u043B\u0438\u0442\u0440\u043E\u0432, \u0410\u0418-92.\n\n\u0415\u0441\u043B\u0438 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u044F \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.";
            }
          } else if (state.step === "expense_notes") {
            data.notes = text.toLowerCase() === "\u043D\u0435\u0442" ? "" : text;
            await env.DB.prepare(
              "INSERT OR IGNORE INTO expenses (telegram_id, vehicle_id, category, expense_date, amount, notes, telegram_update_id) VALUES (?, ?, ?, ?, ?, ?, ?)"
            ).bind(userId, activeVehicleId, data.category, data.expense_date, data.amount, data.notes, updateId).run();
            await env.DB.prepare(
              "DELETE FROM user_states WHERE telegram_id = ?"
            ).bind(userId).run();
            reply = "\u2705 \u0420\u0430\u0441\u0445\u043E\u0434 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D!\n\n\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F: " + data.category + "\n\u0414\u0430\u0442\u0430: " + data.expense_date + "\n\u0421\u0443\u043C\u043C\u0430: " + Number(data.amount).toLocaleString("ru-RU") + " \u0442\u0433" + (data.notes ? "\n\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439: " + data.notes : "");
            keyboard = expensesKeyboard;
          } else if (state.step === "reminder_title") {
            if (!text || text.length > 120) {
              reply = "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F (\u043D\u0435 \u0431\u043E\u043B\u0435\u0435 120 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432).";
            } else {
              data.title = text;
              await saveState("reminder_date", data);
              reply = "\u041D\u0430 \u043A\u0430\u043A\u0443\u044E \u0434\u0430\u0442\u0443 \u043F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435?\n\n\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413. \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 25.12.2026.";
              keyboard = remindersKeyboard;
            }
          } else if (state.step === "reminder_date") {
            const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
            if (!match) {
              reply = "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 25.12.2026.";
              keyboard = remindersKeyboard;
            } else {
              const day = Number(match[1]);
              const month = Number(match[2]);
              const year = Number(match[3]);
              const date = new Date(Date.UTC(year, month - 1, day));
              const isoDate = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
              const today = new Date(Date.now() + 5 * 60 * 60 * 1e3).toISOString().slice(0, 10);
              if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
                reply = "\u0422\u0430\u043A\u043E\u0439 \u0434\u0430\u0442\u044B \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0435\u0451 \u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0441\u043D\u043E\u0432\u0430.";
                keyboard = remindersKeyboard;
              } else if (isoDate < today) {
                reply = "\u0414\u0430\u0442\u0430 \u0443\u0436\u0435 \u043F\u0440\u043E\u0448\u043B\u0430. \u0423\u043A\u0430\u0436\u0438 \u0441\u0435\u0433\u043E\u0434\u043D\u044F\u0448\u043D\u044E\u044E \u0438\u043B\u0438 \u0431\u0443\u0434\u0443\u0449\u0443\u044E \u0434\u0430\u0442\u0443.";
                keyboard = remindersKeyboard;
              } else {
                await env.DB.prepare(
                  "INSERT OR IGNORE INTO reminders (telegram_id, vehicle_id, title, reminder_date, telegram_update_id) VALUES (?, ?, ?, ?, ?)"
                ).bind(userId, activeVehicleId, data.title, isoDate, updateId).run();
                await env.DB.prepare(
                  "DELETE FROM user_states WHERE telegram_id = ?"
                ).bind(userId).run();
                reply = "\u2705 \u041D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u043E!\n\n\u0421\u043E\u0431\u044B\u0442\u0438\u0435: " + data.title + "\n\u0414\u0430\u0442\u0430: " + text + "\n\n\u042F \u043D\u0430\u043F\u043E\u043C\u043D\u044E \u0437\u0430 3 \u0434\u043D\u044F \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u044E \u0432 \u0441\u0430\u043C \u0434\u0435\u043D\u044C.";
                keyboard = remindersKeyboard;
              }
            }
          } else if (state.step === "document_select") {
            const selectedNumber = Number(text);
            const ids = Array.isArray(data.document_ids) ? data.document_ids : [];
            if (!Number.isInteger(selectedNumber) || selectedNumber < 1 || selectedNumber > ids.length) {
              reply = locale === "kk" ? "Құжат нөмірін тізімнен таңдаңыз." : locale === "en" ? "Choose a document number from the list." : "Укажи номер документа из списка.";
              keyboard = documentsKeyboard;
            } else {
              const document = await env.DB.prepare(
                "SELECT id, document_type, expiry_date, notes FROM documents WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
              ).bind(Number(ids[selectedNumber - 1]), userId, activeVehicleId).first();
              if (!document) {
                await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
                reply = locale === "kk" ? "Құжат табылмады. Тізімді қайта ашыңыз." : locale === "en" ? "Document not found. Please reopen the list." : "Документ не найден. Открой список ещё раз.";
                keyboard = documentsKeyboard;
              } else {
                await saveState("document_detail", { document_id: Number(document.id) });
                const expiry = document.expiry_date ? document.expiry_date.split("-").reverse().join(".") : (locale === "kk" ? "Мерзімсіз" : locale === "en" ? "No expiry date" : "Без срока окончания");
                let status = "📌";
                if (document.expiry_date) {
                  const today = new Date(Date.now() + 5 * 60 * 60 * 1e3).toISOString().slice(0, 10);
                  const daysLeft = Math.ceil((Date.parse(document.expiry_date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 864e5);
                  status = daysLeft < 0
                    ? (locale === "kk" ? "🔴 МЕРЗІМІ ӨТКЕН" : locale === "en" ? "🔴 EXPIRED" : "🔴 СРОК ИСТЁК")
                    : daysLeft <= 30
                      ? (locale === "kk" ? "🟡 ЖАҚЫНДА АЯҚТАЛАДЫ" : locale === "en" ? "🟡 EXPIRING SOON" : "🟡 СКОРО ЗАКОНЧИТСЯ")
                      : (locale === "kk" ? "🟢 ЖАРАМДЫ" : locale === "en" ? "🟢 VALID" : "🟢 ДЕЙСТВУЕТ");
                }
                reply = (locale === "kk" ? "📄 ҚҰЖАТ КАРТОЧКАСЫ" : locale === "en" ? "📄 DOCUMENT CARD" : "📄 КАРТОЧКА ДОКУМЕНТА") +
                  "\n\n" + document.document_type + "\n" + status +
                  "\n" + (locale === "kk" ? "Жарамдылық мерзімі: " : locale === "en" ? "Expiry date: " : "Срок действия: ") + expiry +
                  (document.notes ? "\n" + (locale === "kk" ? "Ескерту: " : locale === "en" ? "Note: " : "Примечание: ") + document.notes : "");
                keyboard = documentActionsKeyboard;
              }
            }
          } else if (state.step === "document_detail") {
            const document = await env.DB.prepare(
              "SELECT id, document_type, expiry_date, notes FROM documents WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
            ).bind(Number(data.document_id), userId, activeVehicleId).first();
            if (!document) {
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = locale === "kk" ? "Құжат табылмады." : locale === "en" ? "Document not found." : "Документ не найден.";
              keyboard = documentsKeyboard;
            } else if (text === canonicalByAction.document_edit) {
              await saveState("document_edit_date", { document_id: Number(document.id) });
              reply = locale === "kk"
                ? "Жаңа аяқталу күнін КК.АА.ЖЖЖЖ форматында жазыңыз немесе «мерзімсіз» деп жазыңыз."
                : locale === "en"
                  ? "Enter the new expiry date as DD.MM.YYYY, or write “no expiry”."
                  : "Укажи новую дату окончания в формате ДД.ММ.ГГГГ или напиши «без срока».";
              keyboard = documentsKeyboard;
            } else if (text === canonicalByAction.document_delete) {
              await saveState("document_delete_confirm", { document_id: Number(document.id) });
              reply = locale === "kk"
                ? "⚠️ Тек осы құжатты жою керек пе?\n\n«Иә, жою» батырмасын басып растаңыз немесе «Болдырмау» батырмасын таңдаңыз."
                : locale === "en"
                  ? "⚠️ Delete this document only?\n\nChoose “Yes, delete” to confirm or “Cancel” to keep it."
                  : "⚠️ Удалить только этот документ?\n\nНажми «Да, удалить» для подтверждения или «Отмена», чтобы сохранить его.";
              keyboard = { keyboard: [[{ text: locale === "kk" ? "Иә, жою" : locale === "en" ? "Yes, delete" : "Да, удалить" }], [{ text: locale === "kk" ? "Болдырмау" : locale === "en" ? "Cancel" : "Отмена" }]], resize_keyboard: true };
            } else if (text === canonicalByAction.document_history) {
              const history = await env.DB.prepare(
                "SELECT document_type, expiry_date, notes, action, changed_at FROM document_history WHERE document_id = ? AND telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 20"
              ).bind(Number(document.id), userId, activeVehicleId).all();
              const rows = history.results || [];
              reply = (locale === "kk" ? "📜 ҚҰЖАТ ТАРИХЫ" : locale === "en" ? "📜 DOCUMENT HISTORY" : "📜 ИСТОРИЯ ДОКУМЕНТА") + "\n\n";
              if (!rows.length) {
                reply += locale === "kk" ? "Әзірге өзгерістер жоқ." : locale === "en" ? "No changes recorded yet." : "Изменений пока не было.";
              } else {
                rows.forEach((entry, index) => {
                  const oldExpiry = entry.expiry_date ? entry.expiry_date.split("-").reverse().join(".") : (locale === "kk" ? "Мерзімсіз" : locale === "en" ? "No expiry date" : "Без срока окончания");
                  reply += (index + 1) + ". " + (entry.document_type || document.document_type) +
                    "\n" + (locale === "kk" ? "Мерзімі: " : locale === "en" ? "Expiry: " : "Срок: ") + oldExpiry +
                    (entry.notes ? "\n" + (locale === "kk" ? "Ескерту: " : locale === "en" ? "Note: " : "Примечание: ") + entry.notes : "") +
                    "\n" + (entry.action === "deleted" ? (locale === "kk" ? "Жойылды" : locale === "en" ? "Deleted" : "Удалён") : (locale === "kk" ? "Өзгертілді" : locale === "en" ? "Updated" : "Изменён")) +
                    "\n" + entry.changed_at + "\n\n";
                });
              }
              keyboard = documentActionsKeyboard;
            } else if (text === canonicalByAction.document_list) {
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = locale === "kk" ? "Құжаттар тізімін ашу үшін төмендегі батырманы басыңыз." : locale === "en" ? "Tap the button below to open the document list." : "Нажми кнопку ниже, чтобы открыть список документов.";
              keyboard = documentsKeyboard;
            } else {
              reply = locale === "kk" ? "Құжатпен әрекетті таңдаңыз." : locale === "en" ? "Choose an action for this document." : "Выбери действие с документом.";
              keyboard = documentActionsKeyboard;
            }
          } else if (state.step === "document_edit_date") {
            if (text.toLowerCase() === "без срока") {
              data.expiry_date = null;
              await saveState("document_edit_notes", data);
              reply = locale === "kk" ? "Ескертуді енгізіңіз немесе «жоқ» деп жазыңыз." : locale === "en" ? "Enter a note or write “no”." : "Введи примечание или напиши «нет».";
            } else {
              const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
              if (!match) {
                reply = locale === "kk" ? "Күнді КК.АА.ЖЖЖЖ форматында енгізіңіз немесе «мерзімсіз» деп жазыңыз." : locale === "en" ? "Enter DD.MM.YYYY or write “no expiry”." : "Укажи дату в формате ДД.ММ.ГГГГ или напиши «без срока».";
              } else {
                const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
                const date = new Date(Date.UTC(year, month - 1, day));
                const isoDate = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
                const today = new Date(Date.now() + 5 * 60 * 60 * 1e3).toISOString().slice(0, 10);
                if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || isoDate < today) {
                  reply = locale === "kk" ? "Күн дұрыс емес немесе өтіп кеткен. Қайта енгізіңіз." : locale === "en" ? "The date is invalid or in the past. Please try again." : "Дата неверная или уже прошла. Попробуй ещё раз.";
                } else {
                  data.expiry_date = isoDate;
                  await saveState("document_edit_notes", data);
                  reply = locale === "kk" ? "Ескертуді енгізіңіз немесе «жоқ» деп жазыңыз." : locale === "en" ? "Enter a note or write “no”." : "Введи примечание или напиши «нет».";
                }
              }
            }
            keyboard = documentsKeyboard;
          } else if (state.step === "document_edit_notes") {
            data.notes = text.toLowerCase() === "нет" ? "" : text;
            const current = await env.DB.prepare(
              "SELECT id, document_type, expiry_date, notes FROM documents WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
            ).bind(Number(data.document_id), userId, activeVehicleId).first();
            if (!current) {
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = locale === "kk" ? "Құжат табылмады. Өзгерістер сақталмады." : locale === "en" ? "Document not found. Changes were not saved." : "Документ не найден. Изменения не сохранены.";
              keyboard = documentsKeyboard;
            } else {
              await env.DB.batch([
                env.DB.prepare("INSERT INTO document_history (document_id, telegram_id, vehicle_id, document_type, expiry_date, notes, action) VALUES (?, ?, ?, ?, ?, ?, 'updated')").bind(current.id, userId, activeVehicleId, current.document_type, current.expiry_date, current.notes),
                env.DB.prepare("UPDATE documents SET expiry_date = ?, notes = ?, notified_14_days = 0, notified_before = 0, notified_on_day = 0 WHERE id = ? AND telegram_id = ? AND vehicle_id = ?").bind(data.expiry_date, data.notes, current.id, userId, activeVehicleId)
              ]);
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              const newExpiry = data.expiry_date ? data.expiry_date.split("-").reverse().join(".") : (locale === "kk" ? "Мерзімсіз" : locale === "en" ? "No expiry date" : "Без срока окончания");
              reply = (locale === "kk" ? "✅ Құжат жаңартылды. Бұрынғы нұсқасы тарихта сақталды.\n\nЖаңа мерзім: " : locale === "en" ? "✅ Document updated. The previous version is saved in history.\n\nNew expiry: " : "✅ Документ обновлён. Предыдущая версия сохранена в истории.\n\nНовый срок: ") + newExpiry;
              if (data.expiry_date) reply += locale === "kk" ? "\n\n🔔 Еске салу: 14 күн бұрын, 3 күн бұрын және аяқталатын күні." : locale === "en" ? "\n\n🔔 Reminders: 14 days before, 3 days before, and on the expiry date." : "\n\n🔔 Напоминания: за 14 дней, за 3 дня и в день окончания.";
              keyboard = documentsKeyboard;
            }
          } else if (state.step === "document_delete_confirm") {
            if (["да", "да, удалить", "yes, delete", "иә, жою"].includes(text.toLowerCase())) {
              const current = await env.DB.prepare(
                "SELECT id, document_type, expiry_date, notes FROM documents WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
              ).bind(Number(data.document_id), userId, activeVehicleId).first();
              if (current) {
                await env.DB.batch([
                  env.DB.prepare("INSERT INTO document_history (document_id, telegram_id, vehicle_id, document_type, expiry_date, notes, action) VALUES (?, ?, ?, ?, ?, ?, 'deleted')").bind(current.id, userId, activeVehicleId, current.document_type, current.expiry_date, current.notes),
                  env.DB.prepare("DELETE FROM documents WHERE id = ? AND telegram_id = ? AND vehicle_id = ?").bind(current.id, userId, activeVehicleId)
                ]);
                reply = locale === "kk" ? "🗑 Құжат жойылды. Оның тарихы сақталды." : locale === "en" ? "🗑 Document deleted. Its history has been preserved." : "🗑 Документ удалён. Его история сохранена.";
              } else {
                reply = locale === "kk" ? "Құжат табылмады немесе бұрын жойылған." : locale === "en" ? "Document not found or already deleted." : "Документ не найден или уже удалён.";
              }
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              keyboard = documentsKeyboard;
            } else if (["нет", "отмена", "cancel", "болдырмау", "жоқ"].includes(text.toLowerCase()) || text === canonicalByAction.back) {
              await saveState("document_detail", { document_id: Number(data.document_id) });
              reply = locale === "kk" ? "Жою тоқтатылды. Құжат сақталды." : locale === "en" ? "Deletion cancelled. The document was kept." : "Удаление отменено. Документ сохранён.";
              keyboard = documentActionsKeyboard;
            } else {
              reply = locale === "kk" ? "«Иә, жою» немесе «Болдырмау» батырмасын таңдаңыз." : locale === "en" ? "Choose “Yes, delete” or “Cancel”." : "Выбери «Да, удалить» или «Отмена».";
              keyboard = { keyboard: [[{ text: locale === "kk" ? "Иә, жою" : locale === "en" ? "Yes, delete" : "Да, удалить" }], [{ text: locale === "kk" ? "Болдырмау" : locale === "en" ? "Cancel" : "Отмена" }]], resize_keyboard: true };
            }
          } else if (state.step === "document_type") {
            const documentTypes = [
              "\u{1F6E1}\uFE0F \u0421\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0430",
              "\u{1F50D} \u0422\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440",
              "\u{1F4C4} \u0422\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F",
              "\u{1FAAA} \u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u0435"
            ];
            if (!documentTypes.includes(text)) {
              reply = locale === "kk" ? "Төмендегі батырмалардың бірінен құжат түрін таңдаңыз." : locale === "en" ? "Choose a document type using one of the buttons below." : "Выбери тип документа одной из кнопок ниже.";
              keyboard = documentTypeKeyboard;
            } else {
              data.document_type = text;
              await saveState("document_date", data);
              reply = locale === "kk" ? "Құжаттың аяқталу күнін КК.АА.ЖЖЖЖ форматында енгізіңіз.\n\nМерзімі болмаса, «мерзімсіз» деп жазыңыз." : locale === "en" ? "Enter the document expiry date as DD.MM.YYYY.\n\nIf it has no expiry date, write “no expiry”." : "Укажи дату окончания действия документа в формате ДД.ММ.ГГГГ.\n\nЕсли у документа нет срока окончания, напиши «без срока».";
              keyboard = documentsKeyboard;
            }
          } else if (state.step === "document_date") {
            if (text.toLowerCase() === "\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430") {
              data.expiry_date = null;
              await saveState("document_notes", data);
              reply = locale === "kk" ? "Ескерту қосасыз ба? Мысалы: полис нөмірі немесе құжат сериясы.\n\nЕскерту болмаса, «жоқ» деп жазыңыз." : locale === "en" ? "Would you like to add a note? For example, a policy number or document series.\n\nIf not, write “no”." : "Добавить примечание? Например: номер полиса или серия документа.\n\nЕсли примечаний нет, напиши «нет».";
              keyboard = documentsKeyboard;
            } else {
              const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
              if (!match) {
                reply = locale === "kk" ? "Күнді КК.АА.ЖЖЖЖ форматында енгізіңіз немесе «мерзімсіз» деп жазыңыз." : locale === "en" ? "Enter the date as DD.MM.YYYY or write “no expiry”." : "Укажи дату в формате ДД.ММ.ГГГГ или напиши «без срока».";
                keyboard = documentsKeyboard;
              } else {
                const day = Number(match[1]);
                const month = Number(match[2]);
                const year = Number(match[3]);
                const date = new Date(Date.UTC(year, month - 1, day));
                const isoDate = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
                const today = new Date(Date.now() + 5 * 60 * 60 * 1e3).toISOString().slice(0, 10);
                if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
                  reply = "\u0422\u0430\u043A\u043E\u0439 \u0434\u0430\u0442\u044B \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0435\u0451 \u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0441\u043D\u043E\u0432\u0430.";
                } else if (isoDate < today) {
                  reply = locale === "kk" ? "Бұл мерзім өтіп кеткен. Бүгінгі немесе болашақ күнді енгізіңіз." : locale === "en" ? "That date has already passed. Enter today’s or a future date." : "Срок уже прошёл. Укажи сегодняшнюю или будущую дату.";
                } else {
                  data.expiry_date = isoDate;
                  await saveState("document_notes", data);
                  reply = locale === "kk" ? "Ескерту қосасыз ба? Мысалы: полис нөмірі немесе құжат сериясы.\n\nЕскерту болмаса, «жоқ» деп жазыңыз." : locale === "en" ? "Would you like to add a note? For example, a policy number or document series.\n\nIf not, write “no”." : "Добавить примечание? Например: номер полиса или серия документа.\n\nЕсли примечаний нет, напиши «нет».";
                }
                keyboard = documentsKeyboard;
              }
            }
          } else if (state.step === "document_notes") {
            data.notes = text.toLowerCase() === "\u043D\u0435\u0442" ? "" : text;
            await env.DB.prepare(
              "INSERT OR IGNORE INTO documents (telegram_id, vehicle_id, document_type, expiry_date, notes, telegram_update_id) VALUES (?, ?, ?, ?, ?, ?)"
            ).bind(userId, activeVehicleId, data.document_type, data.expiry_date, data.notes, updateId).run();
            await env.DB.prepare(
              "DELETE FROM user_states WHERE telegram_id = ?"
            ).bind(userId).run();
            let displayDate = "\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F";
            if (data.expiry_date) {
              const parts = data.expiry_date.split("-");
              displayDate = parts[2] + "." + parts[1] + "." + parts[0];
            }
            const reminderDates = data.expiry_date ? [14, 3, 0].map((days) => {
              const date = new Date(Date.parse(data.expiry_date + "T00:00:00Z") - days * 864e5).toISOString().slice(0, 10).split("-");
              return { days, date: date[2] + "." + date[1] + "." + date[0] };
            }) : [];
            const reminderInfo = data.expiry_date
              ? locale === "kk"
                ? "\n\n🔔 Еске саламын:\n• 14 күн бұрын — " + reminderDates[0].date + "\n• 3 күн бұрын — " + reminderDates[1].date + "\n• Мерзімі аяқталатын күні — " + reminderDates[2].date
                : locale === "en"
                  ? "\n\n🔔 I’ll remind you:\n• 14 days before — " + reminderDates[0].date + "\n• 3 days before — " + reminderDates[1].date + "\n• On the expiry date — " + reminderDates[2].date
                  : "\n\n🔔 Я напомню:\n• За 14 дней — " + reminderDates[0].date + "\n• За 3 дня — " + reminderDates[1].date + "\n• В день окончания — " + reminderDates[2].date
              : "";
            reply = (locale === "kk" ? "✅ Құжат сақталды!" : locale === "en" ? "✅ Document saved!" : "✅ Документ сохранён!") +
              "\n\n" + (locale === "kk" ? "Құжат: " : locale === "en" ? "Document: " : "Документ: ") + data.document_type +
              "\n" + (locale === "kk" ? "Жарамдылық мерзімі: " : locale === "en" ? "Expiry date: " : "Срок действия: ") + displayDate +
              (data.notes ? "\n" + (locale === "kk" ? "Ескерту: " : locale === "en" ? "Note: " : "Примечание: ") + data.notes : "") + reminderInfo;
            keyboard = documentsKeyboard;
          } else if (state.step === "brand") {
            data.brand = text;
            await saveState("model", data);
            reply = (locale === "kk" ? "Маркасы жазылды: " : locale === "en" ? "Make saved: " : "Записал марку: ") + text + (locale === "kk" ? ". Енді көлік моделін жазыңыз." : locale === "en" ? ". Now enter the vehicle model." : ". Теперь напиши модель автомобиля.");
          } else if (state.step === "model") {
            data.model = text;
            await saveState("year", data);
            reply = locale === "kk" ? "Жақсы. Көліктің шығарылған жылын жазыңыз. Мысалы: 2012." : locale === "en" ? "Great. Enter the vehicle year, for example 2012." : "Хорошо. Теперь напиши год выпуска автомобиля, например 2012.";
          } else if (state.step === "year") {
            const year = Number(text);
            if (!Number.isInteger(year) || year < 1900 || year > 2100) {
              reply = locale === "kk" ? "Шығарылған жылын санмен жазыңыз. Мысалы: 2012." : locale === "en" ? "Enter the vehicle year using digits. Example: 2012." : "Напишите год выпуска цифрами, например 2012.";
            } else {
              data.year = year;
              await saveState("engine", data);
              reply = locale === "kk" ? "Қозғалтқыш түрін жазыңыз: бензин, дизель, электр немесе гибрид." : locale === "en" ? "Enter the engine type: petrol, diesel, electric, or hybrid." : "Укажите тип двигателя: бензин, дизель, электрический или гибридный.";
            }
          } else if (state.step === "engine") {
            data.engine = text;
            await saveState("engine_volume", data);
            reply = locale === "kk" ? "Қозғалтқыш көлемін литрмен жазыңыз, мысалы 2.4. Білмесеңіз, «жоқ» деп жазыңыз." : locale === "en" ? "Enter engine capacity in litres, e.g. 2.4. If unknown, type “no”." : "Укажи объём двигателя в литрах, например 2.4. Если не знаешь, напиши «нет».";
          } else if (state.step === "engine_volume") {
            if (["нет", "жоқ", "no"].includes(text.trim().toLowerCase())) {
              data.engine_volume = null;
              await saveState("mileage", data);
              reply = locale === "kk" ? "Көліктің қазіргі жүрісін километрмен жазыңыз." : locale === "en" ? "Enter the vehicle’s current mileage in kilometres." : "Какой сейчас пробег автомобиля? Напиши число в километрах.";
            } else {
              const volume = Number(text.replace(",", "."));
              if (!Number.isFinite(volume) || volume < 0 || volume > 20) {
                reply = locale === "kk" ? "Көлемді санмен жазыңыз, мысалы 2.4. Белгісіз болса, «жоқ» деп жазыңыз." : locale === "en" ? "Enter the capacity as a number, e.g. 2.4. If unknown, type “no”." : "Напишите объём числом, например 2.4, или слово «нет».";
              } else {
                data.engine_volume = volume;
                await saveState("mileage", data);
                reply = "\u041A\u0430\u043A\u043E\u0439 \u0441\u0435\u0439\u0447\u0430\u0441 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F? \u041D\u0430\u043F\u0438\u0448\u0438 \u0447\u0438\u0441\u043B\u043E \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.";
              }
            }

          } else if (state.step === "mileage") {
            const mileage = parseMileage(text);
            if (!Number.isInteger(mileage) || mileage < 0) {
              reply = locale === "kk" ? "Жүрісті километрмен бүтін сан түрінде жазыңыз. Мысалы: 185000." : locale === "en" ? "Enter mileage as a whole number in kilometres. Example: 185000." : "Напишите пробег целым числом километров, например 185000.";
            } else {
              data.mileage = mileage;
              await saveState("vin", data);
              reply = locale === "kk"
                ? "🚘 VIN немесе рама нөмірін енгізіңіз. Мысалы, VIN: 1HGCM82633A004352 немесе рама: V46-4304945. Егер нөмір жоқ болса, «⏭️ Өткізу» батырмасын басыңыз."
                : locale === "en"
                ? "🚘 Enter the VIN (17 characters) or frame number. Examples: 1HGCM82633A004352 or V46-4304945. If you don't have one, tap “⏭️ Skip”."
                : "🚘 Введите VIN (17 символов) или номер рамы. Например: 1HGCM82633A004352 или V46-4304945. Если номера нет, нажмите «⏭️ Пропустить».";
              keyboard = { keyboard: [[{ text: locale === "kk" ? "⏭️ Өткізу" : locale === "en" ? "⏭️ Skip" : "⏭️ Пропустить" }]], resize_keyboard: true };
            }
          } else if (state.step === "vin") {
            const skipVin = text === "⏭️ Өткізу" || text === "⏭️ Skip" || text === "⏭️ Пропустить";
            const vinInput = skipVin ? null : text.trim().replace(/\s+/g, "").toUpperCase();
            const normalizedVin = vinInput ? vinInput.replace(/-/g, "") : null;
            const isStandardVin = normalizedVin ? /^[A-HJ-NPR-Z0-9]{17}$/.test(normalizedVin) : false;
            const isFrameNumber = vinInput ? /^[A-Z0-9]{1,8}-[A-Z0-9]{1,12}$/.test(vinInput) : false;
            if (!skipVin && !isStandardVin && !isFrameNumber) {
              reply = locale === "kk"
                ? "Нөмір қате. 17 таңбалы VIN немесе V46-4304945 сияқты рама нөмірін енгізіңіз немесе «⏭️ Өткізу» батырмасын басыңыз."
                : locale === "en"
                ? "Invalid number. Enter a 17-character VIN or a frame number such as V46-4304945, or tap “⏭️ Skip”."
                : "Неверный номер. Введите 17-значный VIN или номер рамы, например V46-4304945, либо нажмите «⏭️ Пропустить».";
              keyboard = { keyboard: [[{ text: locale === "kk" ? "⏭️ Өткізу" : locale === "en" ? "⏭️ Skip" : "⏭️ Пропустить" }]], resize_keyboard: true };
            } else {
              data.vin = isStandardVin ? normalizedVin : vinInput;
              if (data.mode === "add") {
                const inserted = await env.DB.prepare(
                  "INSERT INTO vehicles (telegram_id, brand, model, year, engine, engine_volume, mileage, vin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
                ).bind(userId, data.brand, data.model, data.year, data.engine, data.engine_volume, data.mileage, data.vin).run();
                const newVehicleId = inserted.meta && inserted.meta.last_row_id;
                if (!newVehicleId) throw new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u043B\u0443\u0447\u0438\u0442\u044C ID \u043D\u043E\u0432\u043E\u0433\u043E \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.");
                await env.DB.prepare(
                  "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
                ).bind(userId, newVehicleId).run();
              } else {
                const vehicleIdToUpdate = data.vehicle_id || activeVehicleId;
                const updated = await env.DB.prepare(
                  "UPDATE vehicles SET brand = ?, model = ?, year = ?, engine = ?, engine_volume = ?, mileage = ?, vin = ? WHERE id = ? AND telegram_id = ?"
                ).bind(data.brand, data.model, data.year, data.engine, data.engine_volume, data.mileage, data.vin, vehicleIdToUpdate, userId).run();
                if (!updated.meta || updated.meta.changes === 0) throw new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0430.");
                const oil = await env.DB.prepare("SELECT oil_change_mileage, oil_change_interval_km, oil_change_notified FROM vehicles WHERE id = ? AND telegram_id = ?").bind(vehicleIdToUpdate, userId).first();
                if (oil && oil.oil_change_mileage !== null && oil.oil_change_interval_km && data.mileage >= Number(oil.oil_change_mileage) + Number(oil.oil_change_interval_km) - 500 && Number(oil.oil_change_notified) === 0) {
                  const nextOilMileage = Number(oil.oil_change_mileage) + Number(oil.oil_change_interval_km);
                  const notice = (locale === "kk" ? "\u{1F6E2}\uFE0F \u041C\u0430\u0439 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443 \u0443\u0430\u049B\u044B\u0442\u044B \u0436\u0430\u049B\u044B\u043D\u0434\u0430\u0434\u044B!" : locale === "en" ? "\u{1F6E2}\uFE0F Oil change is coming up!" : "\u{1F6E2}\uFE0F \u0421\u043A\u043E\u0440\u043E \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430!") + "\\n\\n" + data.brand + " " + data.model + (locale === "kk" ? "\\n\u0410\u0493\u044B\u043C\u0434\u0430\u0493\u044B \u0436\u04AF\u0440\u0456\u0441: " : locale === "en" ? "\\nCurrent mileage: " : "\\n\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433: ") + data.mileage.toLocaleString("ru-RU") + " \u043A\u043C" + (locale === "kk" ? "\\n\u041A\u0435\u043B\u0435\u0441\u0456 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443: " : locale === "en" ? "\\nNext change: " : "\\n\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0437\u0430\u043C\u0435\u043D\u0430: ") + nextOilMileage.toLocaleString("ru-RU") + " \u043A\u043C." + (locale === "kk" ? "\\n\u041C\u0430\u0439 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443\u0434\u044B \u0436\u043E\u0441\u043F\u0430\u0440\u043B\u0430\u04A3\u044B\u0437." : locale === "en" ? "\\nPlease plan the oil change." : "\\n\u041F\u043E\u0440\u0430 \u0437\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0437\u0430\u043C\u0435\u043D\u0443 \u043C\u0430\u0441\u043B\u0430.");
                  const sent = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ chat_id: chatId, text: notice })
                  });
                  const sentResult = await sent.json();
                  if (!sent.ok || !sentResult.ok) throw new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435 \u043E \u0437\u0430\u043C\u0435\u043D\u0435 \u043C\u0430\u0441\u043B\u0430.");
                  await env.DB.prepare("UPDATE vehicles SET oil_change_notified = 1 WHERE id = ? AND telegram_id = ?").bind(vehicleIdToUpdate, userId).run();
                }
              }
              await env.DB.prepare(
                "DELETE FROM user_states WHERE telegram_id = ?"
              ).bind(userId).run();
              reply = "\u0413\u043E\u0442\u043E\u0432\u043E! \u{1F699} \u0410\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D.\n\n" + data.brand + " " + data.model + "\n\u0413\u043E\u0434: " + data.year + "\n\u0414\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044C: " + data.engine + "\n\u041E\u0431\u044A\u0451\u043C: " + (data.engine_volume === null ? "\u043D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D" : data.engine_volume + " \u043B") + "\n\u041F\u0440\u043E\u0431\u0435\u0433: " + data.mileage + " \u043A\u043C";
              await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
              reply = (locale === "kk" ? "Дайын! 🚘 Көлік сақталды." : locale === "en" ? "Done! 🚘 Vehicle saved." : "Готово! 🚘 Автомобиль сохранён.") +
                "\n\n" + data.brand + " " + data.model +
                "\n" + (locale === "kk" ? "Жылы: " : locale === "en" ? "Year: " : "Год: ") + data.year +
                "\n" + (locale === "kk" ? "Қозғалтқыш: " : locale === "en" ? "Engine: " : "Двигатель: ") + data.engine +
                "\n" + (locale === "kk" ? "Көлемі: " : locale === "en" ? "Capacity: " : "Объём: ") + (data.engine_volume === null ? "—" : data.engine_volume + " L") +
                "\n" + (locale === "kk" ? "Жүріс: " : locale === "en" ? "Mileage: " : "Пробег: ") + data.mileage + (locale === "en" ? " km" : " км") +
                "\n" + (locale === "kk" ? "VIN / рама нөмірі: " : locale === "en" ? "VIN / frame number: " : "VIN / номер рамы: ") + (data.vin || "—");
              keyboard = vehiclesKeyboard;
            }
          } else if (state.step === "service_name") {
            data.service_name = text;
            await saveState("service_date", data);
            reply = "\u041D\u0430\u043F\u0438\u0448\u0438 \u0434\u0430\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044F \u0440\u0430\u0431\u043E\u0442\u044B.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 21.12.2026.";
          } else if (state.step === "service_date") {
            const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
            if (!match) {
              reply = "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 21.12.2026.";
            } else {
              const day = Number(match[1]);
              const month = Number(match[2]);
              const year = Number(match[3]);
              const date = new Date(Date.UTC(year, month - 1, day));
              if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
                reply = "\u0422\u0430\u043A\u043E\u0439 \u0434\u0430\u0442\u044B \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0434\u0430\u0442\u0443 \u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0435\u0451 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.";
              } else {
                data.service_date = text;
                await saveState("service_mileage", data);
                reply = "\u0423\u043A\u0430\u0436\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u043D\u0430 \u043C\u043E\u043C\u0435\u043D\u0442 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.";
              }
            }
          } else if (state.step === "service_mileage") {
            const mileage = parseMileage(text);
            if (!Number.isInteger(mileage) || mileage < 0) {
              reply = "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 185000.";
            } else {
              data.mileage = mileage;
              await saveState("service_cost", data);
              reply = "\u0421\u043A\u043E\u043B\u044C\u043A\u043E \u0441\u0442\u043E\u0438\u043B\u043E \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435 \u0432 \u0442\u0435\u043D\u0433\u0435?\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0443\u043C\u043C\u0443 \u0446\u0438\u0444\u0440\u0430\u043C\u0438. \u0415\u0441\u043B\u0438 \u0440\u0430\u0431\u043E\u0442\u0430 \u0431\u044B\u043B\u0430 \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E\u0439, \u043D\u0430\u043F\u0438\u0448\u0438 0.";
            }
          } else if (state.step === "service_cost") {
            const cost = Number(text.replace(/\s/g, "").replace(",", "."));
            if (!Number.isFinite(cost) || cost < 0) {
              reply = "\u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0442\u043E\u0438\u043C\u043E\u0441\u0442\u044C \u0446\u0438\u0444\u0440\u0430\u043C\u0438, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 15000.";
            } else {
              data.cost = cost;
              await saveState("service_notes", data);
              reply = "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0435?\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u043E \u043C\u0430\u0441\u043B\u043E 5W-30.\n\n\u0415\u0441\u043B\u0438 \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0439 \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.";
            }
          } else if (state.step === "service_notes") {
            data.notes = text.toLowerCase() === "\u043D\u0435\u0442" ? "" : text;
            await env.DB.prepare(
              "INSERT OR IGNORE INTO maintenance (telegram_id, vehicle_id, service_name, service_date, mileage, cost, notes, telegram_update_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
            ).bind(
              userId,
              activeVehicleId,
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
            reply = "\u2705 \u0417\u0430\u043F\u0438\u0441\u044C \u043E\u0431 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430!\n\n\u0420\u0430\u0431\u043E\u0442\u0430: " + data.service_name + "\n\u0414\u0430\u0442\u0430: " + data.service_date + "\n\u041F\u0440\u043E\u0431\u0435\u0433: " + data.mileage + " \u043A\u043C\n\u0421\u0442\u043E\u0438\u043C\u043E\u0441\u0442\u044C: " + data.cost + " \u0442\u0433" + (data.notes ? "\n\u041F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0435: " + data.notes : "");
            keyboard = maintenanceKeyboard;
          } else {
            await env.DB.prepare(
              "DELETE FROM user_states WHERE telegram_id = ?"
            ).bind(userId).run();
            reply = "\u0421\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435 \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u0438 \u0441\u0431\u0440\u043E\u0448\u0435\u043D\u043E. \u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B.";
          }
        } else {
          reply = "\u041D\u0435 \u0441\u043E\u0432\u0441\u0435\u043C \u043F\u043E\u043D\u044F\u043B. \u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u043E\u043C\u0430\u043D\u0434\u0443 \u0432 \u043C\u0435\u043D\u044E \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /start.";
        }
      }
      const interfaceTranslations = {
        "\u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B \u0432 \u043C\u0435\u043D\u044E.": ["\u041C\u04D9\u0437\u0456\u0440\u0434\u0435\u043D \u049B\u0430\u0436\u0435\u0442\u0442\u0456 \u0431\u04E9\u043B\u0456\u043C\u0434\u0456 \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437.", "\u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B \u0432 \u043C\u0435\u043D\u044E.", "Choose a section from the menu."],
        "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0434\u043E\u0431\u0430\u0432\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C. \u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\xBB.": ["\u0410\u043B\u0434\u044B\u043C\u0435\u043D \u043A\u04E9\u043B\u0456\u043A \u049B\u043E\u0441\u044B\u04A3\u044B\u0437. \xAB\u2795 \u041A\u04E9\u043B\u0456\u043A \u049B\u043E\u0441\u0443\xBB \u0442\u04AF\u0439\u043C\u0435\u0441\u0456\u043D \u0431\u0430\u0441\u044B\u04A3\u044B\u0437.", "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0434\u043E\u0431\u0430\u0432\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C. \u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\xBB.", "First add a vehicle. Tap \u201C\u2795 Add vehicle\u201D."],
        "\u041F\u0440\u0438\u0432\u0435\u0442! \u042F \u0442\u0432\u043E\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\u043D\u044B\u0439 \u043F\u043E\u043C\u043E\u0449\u043D\u0438\u043A. \u{1F699}\n\n\u042F \u043F\u043E\u043C\u043E\u0433\u0443 \u0441\u043B\u0435\u0434\u0438\u0442\u044C \u0437\u0430 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435\u043C \u043C\u0430\u0448\u0438\u043D\u044B, \u0440\u0430\u0441\u0445\u043E\u0434\u0430\u043C\u0438 \u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430\u043C\u0438.": ["\u0421\u04D9\u043B\u0435\u043C! \u041C\u0435\u043D \u0441\u0435\u043D\u0456\u04A3 \u043A\u04E9\u043C\u0435\u043A\u0448\u0456\u04A3\u043C\u0456\u043D. \u{1F699}\n\n\u041A\u04E9\u043B\u0456\u043A\u043A\u0435 \u049B\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443\u0434\u0456, \u0448\u044B\u0493\u044B\u043D\u0434\u0430\u0440 \u043C\u0435\u043D \u049B\u04B1\u0436\u0430\u0442\u0442\u0430\u0440\u0434\u044B \u0431\u0430\u049B\u044B\u043B\u0430\u0443\u0493\u0430 \u043A\u04E9\u043C\u0435\u043A\u0442\u0435\u0441\u0435\u043C\u0456\u043D.", "\u041F\u0440\u0438\u0432\u0435\u0442! \u042F \u0442\u0432\u043E\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\u043D\u044B\u0439 \u043F\u043E\u043C\u043E\u0449\u043D\u0438\u043A. \u{1F699}\n\n\u042F \u043F\u043E\u043C\u043E\u0433\u0443 \u0441\u043B\u0435\u0434\u0438\u0442\u044C \u0437\u0430 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435\u043C \u043C\u0430\u0448\u0438\u043D\u044B, \u0440\u0430\u0441\u0445\u043E\u0434\u0430\u043C\u0438 \u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430\u043C\u0438.", "Hello! I'm your vehicle assistant. \u{1F699}\n\nI can help you track maintenance, expenses, and documents."],
        "\u0422\u0435\u043A\u0443\u0449\u0430\u044F \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u044F \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u0430. \u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B.": ["\u0410\u0493\u044B\u043C\u0434\u0430\u0493\u044B \u04D9\u0440\u0435\u043A\u0435\u0442 \u0442\u043E\u049B\u0442\u0430\u0442\u044B\u043B\u0434\u044B. \u049A\u0430\u0436\u0435\u0442\u0442\u0456 \u0431\u04E9\u043B\u0456\u043C\u0434\u0456 \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437.", "\u0422\u0435\u043A\u0443\u0449\u0430\u044F \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u044F \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u0430. \u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B.", "The current operation was cancelled. Choose a section."],
        "\u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u043C\u0435\u043D\u044E. \u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B.": ["\u0411\u0430\u0441\u0442\u044B \u043C\u04D9\u0437\u0456\u0440. \u049A\u0430\u0436\u0435\u0442\u0442\u0456 \u0431\u04E9\u043B\u0456\u043C\u0434\u0456 \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437.", "\u0413\u043B\u0430\u0432\u043D\u043E\u0435 \u043C\u0435\u043D\u044E. \u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B.", "Main menu. Choose a section."],
        "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D.": ["\u0411\u0435\u043B\u0441\u0435\u043D\u0434\u0456 \u043A\u04E9\u043B\u0456\u043A \u0442\u0430\u0431\u044B\u043B\u043C\u0430\u0434\u044B.", "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D.", "Active vehicle not found."],
        "\u{1F527} \u0420\u0430\u0437\u0434\u0435\u043B \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F\n\n\u0417\u0434\u0435\u0441\u044C \u043C\u043E\u0436\u043D\u043E \u0437\u0430\u043F\u0438\u0441\u044B\u0432\u0430\u0442\u044C \u0440\u0435\u043C\u043E\u043D\u0442, \u0437\u0430\u043C\u0435\u043D\u0443 \u043C\u0430\u0441\u043B\u0430, \u0444\u0438\u043B\u044C\u0442\u0440\u043E\u0432, \u0442\u043E\u0440\u043C\u043E\u0437\u043E\u0432 \u0438 \u0434\u0440\u0443\u0433\u0438\u0435 \u0440\u0430\u0431\u043E\u0442\u044B.": ["\u{1F527} \u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u0431\u04E9\u043B\u0456\u043C\u0456\n\n\u041C\u04B1\u043D\u0434\u0430 \u0436\u04E9\u043D\u0434\u0435\u0443, \u043C\u0430\u0439\u0434\u044B, \u0441\u04AF\u0437\u0433\u0456\u043B\u0435\u0440\u0434\u0456, \u0442\u0435\u0436\u0435\u0433\u0456\u0448\u0442\u0435\u0440\u0434\u0456 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443 \u0436\u04D9\u043D\u0435 \u0431\u0430\u0441\u049B\u0430 \u0436\u04B1\u043C\u044B\u0441\u0442\u0430\u0440\u0434\u044B \u0442\u0456\u0440\u043A\u0435\u0443\u0433\u0435 \u0431\u043E\u043B\u0430\u0434\u044B.", "\u{1F527} \u0420\u0430\u0437\u0434\u0435\u043B \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F\n\n\u0417\u0434\u0435\u0441\u044C \u043C\u043E\u0436\u043D\u043E \u0437\u0430\u043F\u0438\u0441\u044B\u0432\u0430\u0442\u044C \u0440\u0435\u043C\u043E\u043D\u0442, \u0437\u0430\u043C\u0435\u043D\u0443 \u043C\u0430\u0441\u043B\u0430, \u0444\u0438\u043B\u044C\u0442\u0440\u043E\u0432, \u0442\u043E\u0440\u043C\u043E\u0437\u043E\u0432 \u0438 \u0434\u0440\u0443\u0433\u0438\u0435 \u0440\u0430\u0431\u043E\u0442\u044B.", "\u{1F527} Maintenance\n\nRecord repairs, oil changes, filter and brake replacements, and other work here."],
        "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F \u043F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442\u0430.\n\n\u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435\xBB, \u0447\u0442\u043E\u0431\u044B \u0437\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u043F\u0435\u0440\u0432\u0443\u044E \u0440\u0430\u0431\u043E\u0442\u0443.": ["\u{1F4D6} \u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u0442\u0430\u0440\u0438\u0445\u044B \u04D9\u0437\u0456\u0440\u0433\u0435 \u0431\u043E\u0441.\n\n\u0410\u043B\u0493\u0430\u0448\u049B\u044B \u0436\u04B1\u043C\u044B\u0441\u0442\u044B \u0442\u0456\u0440\u043A\u0435\u0443 \u04AF\u0448\u0456\u043D \xAB\u2795 \u049A\u044B\u0437\u043C\u0435\u0442 \u049B\u043E\u0441\u0443\xBB \u0442\u04AF\u0439\u043C\u0435\u0441\u0456\u043D \u0431\u0430\u0441\u044B\u04A3\u044B\u0437.", "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F \u043F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442\u0430.\n\n\u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435\xBB, \u0447\u0442\u043E\u0431\u044B \u0437\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u043F\u0435\u0440\u0432\u0443\u044E \u0440\u0430\u0431\u043E\u0442\u0443.", "\u{1F4D6} Maintenance history is empty.\n\nTap \u201C\u2795 Add service\u201D to record the first job."],
        "\u{1F4B0} \u0423\u0447\u0451\u0442 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u043D\u0430 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C.\n\n\u0417\u0434\u0435\u0441\u044C \u043C\u043E\u0436\u043D\u043E \u0434\u043E\u0431\u0430\u0432\u043B\u044F\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434\u044B, \u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0438\u0441\u0442\u043E\u0440\u0438\u044E \u0438 \u043E\u0431\u0449\u0443\u044E \u0441\u0443\u043C\u043C\u0443.": ["\u{1F4B0} \u041A\u04E9\u043B\u0456\u043A \u0448\u044B\u0493\u044B\u043D\u0434\u0430\u0440\u044B\u043D \u0435\u0441\u0435\u043F\u043A\u0435 \u0430\u043B\u0443.\n\n\u041C\u04B1\u043D\u0434\u0430 \u0448\u044B\u0493\u044B\u043D\u0434\u0430\u0440\u0434\u044B \u049B\u043E\u0441\u044B\u043F, \u0442\u0430\u0440\u0438\u0445\u044B \u043C\u0435\u043D \u0436\u0430\u043B\u043F\u044B \u0441\u043E\u043C\u0430\u0441\u044B\u043D \u043A\u04E9\u0440\u0443\u0433\u0435 \u0431\u043E\u043B\u0430\u0434\u044B.", "\u{1F4B0} \u0423\u0447\u0451\u0442 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u043D\u0430 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C.\n\n\u0417\u0434\u0435\u0441\u044C \u043C\u043E\u0436\u043D\u043E \u0434\u043E\u0431\u0430\u0432\u043B\u044F\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434\u044B, \u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0438\u0441\u0442\u043E\u0440\u0438\u044E \u0438 \u043E\u0431\u0449\u0443\u044E \u0441\u0443\u043C\u043C\u0443.", "\u{1F4B0} Vehicle expense tracking.\n\nAdd expenses and view their history and total."],
        "\u2795 \u041D\u043E\u0432\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043E \u0440\u0430\u0441\u0445\u043E\u0434\u0435.\n\n\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u0440\u0430\u0441\u0445\u043E\u0434\u0430.": ["\u2795 \u0416\u0430\u04A3\u0430 \u0448\u044B\u0493\u044B\u043D \u0436\u0430\u0437\u0431\u0430\u0441\u044B.\n\n\u0428\u044B\u0493\u044B\u043D \u0441\u0430\u043D\u0430\u0442\u044B\u043D \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437.", "\u2795 \u041D\u043E\u0432\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043E \u0440\u0430\u0441\u0445\u043E\u0434\u0435.\n\n\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u0440\u0430\u0441\u0445\u043E\u0434\u0430.", "\u2795 New expense entry.\n\nChoose an expense category."],
        "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0434\u043B\u044F \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0438\u043B\u0438 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u044F.": ["\u04E8\u0437\u0433\u0435\u0440\u0442\u0443\u0433\u0435 \u043D\u0435\u043C\u0435\u0441\u0435 \u0436\u043E\u044E\u0493\u0430 \u0430\u0440\u043D\u0430\u043B\u0493\u0430\u043D \u0448\u044B\u0493\u044B\u043D\u0434\u0430\u0440 \u0436\u043E\u049B.", "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0434\u043B\u044F \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0438\u043B\u0438 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u044F.", "There are no expenses to edit or delete."],
        "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u043F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442\u0430.\n\n\u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434\xBB, \u0447\u0442\u043E\u0431\u044B \u0437\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u043F\u0435\u0440\u0432\u0443\u044E \u0442\u0440\u0430\u0442\u0443.": ["\u{1F4D6} \u0428\u044B\u0493\u044B\u043D\u0434\u0430\u0440 \u0442\u0430\u0440\u0438\u0445\u044B \u04D9\u0437\u0456\u0440\u0433\u0435 \u0431\u043E\u0441.\n\n\u0410\u043B\u0493\u0430\u0448\u049B\u044B \u0448\u044B\u0493\u044B\u043D\u0434\u044B \u0442\u0456\u0440\u043A\u0435\u0443 \u04AF\u0448\u0456\u043D \xAB\u2795 \u0428\u044B\u0493\u044B\u043D \u049B\u043E\u0441\u0443\xBB \u0442\u04AF\u0439\u043C\u0435\u0441\u0456\u043D \u0431\u0430\u0441\u044B\u04A3\u044B\u0437.", "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u043F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442\u0430.\n\n\u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0440\u0430\u0441\u0445\u043E\u0434\xBB, \u0447\u0442\u043E\u0431\u044B \u0437\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u043F\u0435\u0440\u0432\u0443\u044E \u0442\u0440\u0430\u0442\u0443.", "\u{1F4D6} Expense history is empty.\n\nTap \u201C\u2795 Add expense\u201D to record the first one."],
        "\u{1F4CA} \u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u043F\u0438\u0441\u0430\u043D\u043D\u044B\u0445 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432.": ["\u{1F4CA} \u04D8\u0437\u0456\u0440\u0433\u0435 \u0442\u0456\u0440\u043A\u0435\u043B\u0433\u0435\u043D \u0448\u044B\u0493\u044B\u043D\u0434\u0430\u0440 \u0436\u043E\u049B.", "\u{1F4CA} \u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u043F\u0438\u0441\u0430\u043D\u043D\u044B\u0445 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432.", "\u{1F4CA} No expenses have been recorded yet."],
        "\u23f0 \u041d\u0410\u041f\u041e\u041c\u0418\u041d\u0410\u041d\u0418\u042f \u041f\u041e \u0410\u0412\u0422\u041e\u041c\u041e\u0411\u0418\u041b\u042e\n\n\u041d\u0435 \u0434\u0435\u0440\u0436\u0438 \u0432\u0430\u0436\u043d\u044b\u0435 \u0434\u0430\u0442\u044b \u0432 \u0433\u043e\u043b\u043e\u0432\u0435 \u2014 \u044f \u043f\u043e\u043c\u043e\u0433\u0443 \u043d\u0438\u0447\u0435\u0433\u043e \u043d\u0435 \u0437\u0430\u0431\u044b\u0442\u044c.\n\n\ud83d\udee0\ufe0f \u0417\u0430\u043c\u0435\u043d\u0430 \u043c\u0430\u0441\u043b\u0430, \u043e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435, \u0441\u0442\u0440\u0430\u0445\u043e\u0432\u043a\u0430, \u0442\u0435\u0445\u043e\u0441\u043c\u043e\u0442\u0440 \u0438 \u0434\u0440\u0443\u0433\u0438\u0435 \u0432\u0430\u0436\u043d\u044b\u0435 \u0441\u043e\u0431\u044b\u0442\u0438\u044f.\n\n\ud83d\udd14 \u042f \u043d\u0430\u043f\u043e\u043c\u043d\u044e \u0437\u0430 3 \u0434\u043d\u044f \u0434\u043e \u0434\u0430\u0442\u044b \u0438 \u043f\u043e\u0432\u0442\u043e\u0440\u044e \u0443\u0432\u0435\u0434\u043e\u043c\u043b\u0435\u043d\u0438\u0435 \u0432 \u0441\u0430\u043c \u0434\u0435\u043d\u044c.\n\n\ud83d\udcc5 \u041d\u0430\u043f\u043e\u043c\u0438\u043d\u0430\u043d\u0438\u044f \u0441\u043e\u0445\u0440\u0430\u043d\u044f\u044e\u0442\u0441\u044f \u043e\u0442\u0434\u0435\u043b\u044c\u043d\u043e \u0434\u043b\u044f \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u043e\u0433\u043e \u0430\u0432\u0442\u043e\u043c\u043e\u0431\u0438\u043b\u044f.": ["\u23f0 \u041a\u04e8\u041b\u0406\u041a\u041a\u0415 \u0410\u0420\u041d\u0410\u041b\u0492\u0410\u041d \u0415\u0421\u041a\u0415 \u0421\u0410\u041b\u0492\u042b\u0428\u0422\u0410\u0420\n\n\u041c\u0430\u04a3\u044b\u0437\u0434\u044b \u043a\u04af\u043d\u0434\u0435\u0440\u0434\u0456 \u0435\u0441\u0442\u0435 \u0441\u0430\u049b\u0442\u0430\u0443\u0434\u044b\u04a3 \u049b\u0430\u0436\u0435\u0442\u0456 \u0436\u043e\u049b \u2014 \u043c\u0435\u043d \u0435\u0448\u0442\u0435\u04a3\u0435\u043d\u0456 \u04b1\u043c\u044b\u0442\u043f\u0430\u0443\u0493\u0430 \u043a\u04e9\u043c\u0435\u043a\u0442\u0435\u0441\u0435\u043c\u0456\u043d.\n\n\ud83d\udee0\ufe0f \u041c\u0430\u0439 \u0430\u0443\u044b\u0441\u0442\u044b\u0440\u0443, \u0442\u0435\u0445\u043d\u0438\u043a\u0430\u043b\u044b\u049b \u049b\u044b\u0437\u043c\u0435\u0442 \u043a\u04e9\u0440\u0441\u0435\u0442\u0443, \u0441\u0430\u049b\u0442\u0430\u043d\u0434\u044b\u0440\u0443, \u0442\u0435\u0445\u043d\u0438\u043a\u0430\u043b\u044b\u049b \u0431\u0430\u0439\u049b\u0430\u0443 \u0436\u04d9\u043d\u0435 \u0431\u0430\u0441\u049b\u0430 \u043c\u0430\u04a3\u044b\u0437\u0434\u044b \u043e\u049b\u0438\u0493\u0430\u043b\u0430\u0440.\n\n\ud83d\udd14 \u0411\u0435\u043b\u0433\u0456\u043b\u0435\u043d\u0433\u0435\u043d \u043a\u04af\u043d\u043d\u0435\u043d 3 \u043a\u04af\u043d \u0431\u04b1\u0440\u044b\u043d \u0435\u0441\u043a\u0435\u0440\u0442\u0456\u043f, \u0441\u043e\u043b \u043a\u04af\u043d\u0456 \u049b\u0430\u0439\u0442\u0430 \u0445\u0430\u0431\u0430\u0440\u043b\u0430\u0439\u043c\u044b\u043d.\n\n\ud83d\udcc5 \u0415\u0441\u043a\u0435 \u0441\u0430\u043b\u0493\u044b\u0448\u0442\u0430\u0440 \u0442\u0430\u04a3\u0434\u0430\u043b\u0493\u0430\u043d \u043a\u04e9\u043b\u0456\u043a \u04af\u0448\u0456\u043d \u0431\u04e9\u043b\u0435\u043a \u0441\u0430\u049b\u0442\u0430\u043b\u0430\u0434\u044b.", "\u23f0 \u041d\u0410\u041f\u041e\u041c\u0418\u041d\u0410\u041d\u0418\u042f \u041f\u041e \u0410\u0412\u0422\u041e\u041c\u041e\u0411\u0418\u041b\u042e\n\n\u041d\u0435 \u0434\u0435\u0440\u0436\u0438 \u0432\u0430\u0436\u043d\u044b\u0435 \u0434\u0430\u0442\u044b \u0432 \u0433\u043e\u043b\u043e\u0432\u0435 \u2014 \u044f \u043f\u043e\u043c\u043e\u0433\u0443 \u043d\u0438\u0447\u0435\u0433\u043e \u043d\u0435 \u0437\u0430\u0431\u044b\u0442\u044c.\n\n\ud83d\udee0\ufe0f \u0417\u0430\u043c\u0435\u043d\u0430 \u043c\u0430\u0441\u043b\u0430, \u043e\u0431\u0441\u043b\u0443\u0436\u0438\u0432\u0430\u043d\u0438\u0435, \u0441\u0442\u0440\u0430\u0445\u043e\u0432\u043a\u0430, \u0442\u0435\u0445\u043e\u0441\u043c\u043e\u0442\u0440 \u0438 \u0434\u0440\u0443\u0433\u0438\u0435 \u0432\u0430\u0436\u043d\u044b\u0435 \u0441\u043e\u0431\u044b\u0442\u0438\u044f.\n\n\ud83d\udd14 \u042f \u043d\u0430\u043f\u043e\u043c\u043d\u044e \u0437\u0430 3 \u0434\u043d\u044f \u0434\u043e \u0434\u0430\u0442\u044b \u0438 \u043f\u043e\u0432\u0442\u043e\u0440\u044e \u0443\u0432\u0435\u0434\u043e\u043c\u043b\u0435\u043d\u0438\u0435 \u0432 \u0441\u0430\u043c \u0434\u0435\u043d\u044c.\n\n\ud83d\udcc5 \u041d\u0430\u043f\u043e\u043c\u0438\u043d\u0430\u043d\u0438\u044f \u0441\u043e\u0445\u0440\u0430\u043d\u044f\u044e\u0442\u0441\u044f \u043e\u0442\u0434\u0435\u043b\u044c\u043d\u043e \u0434\u043b\u044f \u0432\u044b\u0431\u0440\u0430\u043d\u043d\u043e\u0433\u043e \u0430\u0432\u0442\u043e\u043c\u043e\u0431\u0438\u043b\u044f.", "\u23f0 VEHICLE REMINDERS\n\nNo need to keep important dates in your head \u2014 I\u2019ll help you remember.\n\n\ud83d\udee0\ufe0f Oil changes, servicing, insurance, inspections, and other important events.\n\n\ud83d\udd14 I\u2019ll remind you 3 days before the date and send another reminder on the day itself.\n\n\ud83d\udcc5 Reminders are saved separately for the selected vehicle."],
        "\u{1F4D6} \u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0445 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442.\n\n\u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435\xBB, \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u043F\u0435\u0440\u0432\u043E\u0435.": ["\u{1F4D6} \u0411\u0435\u043B\u0441\u0435\u043D\u0434\u0456 \u0435\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448\u0442\u0430\u0440 \u0436\u043E\u049B.\n\n\u0411\u0456\u0440\u0456\u043D\u0448\u0456\u0441\u0456\u043D \u0436\u0430\u0441\u0430\u0443 \u04AF\u0448\u0456\u043D \xAB\u2795 \u0415\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448 \u049B\u043E\u0441\u0443\xBB \u0442\u04AF\u0439\u043C\u0435\u0441\u0456\u043D \u0431\u0430\u0441\u044B\u04A3\u044B\u0437.", "\u{1F4D6} \u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0445 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442.\n\n\u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435\xBB, \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u043F\u0435\u0440\u0432\u043E\u0435.", "\u{1F4D6} There are no active reminders.\n\nTap \u201C\u2795 Add reminder\u201D to create one."],
        "\u{1F4CB} \u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F. \u0417\u0434\u0435\u0441\u044C \u043C\u043E\u0436\u043D\u043E \u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0441\u0440\u043E\u043A\u0438 \u0441\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0438, \u0442\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440\u0430, \u0442\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442\u0430 \u0438 \u0432\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0433\u043E \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u044F.": ["\u{1F4CB} \u041A\u04E9\u043B\u0456\u043A \u049B\u04B1\u0436\u0430\u0442\u0442\u0430\u0440\u044B. \u041C\u04B1\u043D\u0434\u0430 \u0441\u0430\u049B\u0442\u0430\u043D\u0434\u044B\u0440\u0443, \u0442\u0435\u0445\u043D\u0438\u043A\u0430\u043B\u044B\u049B \u0431\u0430\u0439\u049B\u0430\u0443, \u043A\u04E9\u043B\u0456\u043A \u0442\u0456\u0440\u043A\u0435\u0443 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456 \u0436\u04D9\u043D\u0435 \u0436\u04AF\u0440\u0433\u0456\u0437\u0443\u0448\u0456 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456\u043D\u0456\u04A3 \u043C\u0435\u0440\u0437\u0456\u043C\u0434\u0435\u0440\u0456\u043D \u0441\u0430\u049B\u0442\u0430\u0443\u0493\u0430 \u0431\u043E\u043B\u0430\u0434\u044B.", "\u{1F4CB} \u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F. \u0417\u0434\u0435\u0441\u044C \u043C\u043E\u0436\u043D\u043E \u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0441\u0440\u043E\u043A\u0438 \u0441\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0438, \u0442\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440\u0430, \u0442\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442\u0430 \u0438 \u0432\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0433\u043E \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u044F.", "\u{1F4CB} Vehicle documents. Keep track of insurance, inspection, registration, and driving licence expiry dates here."],
        "\u0412\u044B\u0431\u0435\u0440\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0445\u043E\u0447\u0435\u0448\u044C \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C.": ["\u049A\u043E\u0441\u049B\u044B\u04A3\u044B\u0437 \u043A\u0435\u043B\u0435\u0442\u0456\u043D \u049B\u04B1\u0436\u0430\u0442\u0442\u044B \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437.", "\u0412\u044B\u0431\u0435\u0440\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0445\u043E\u0447\u0435\u0448\u044C \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C.", "Choose the document you want to add."],
        "\u{1F4D6} \u0421\u043F\u0438\u0441\u043E\u043A \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432 \u043F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442. \u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\xBB, \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u0435\u0440\u0432\u044B\u0439 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442.": ["\u{1F4D6} \u049A\u04B1\u0436\u0430\u0442\u0442\u0430\u0440 \u0442\u0456\u0437\u0456\u043C\u0456 \u04D9\u0437\u0456\u0440\u0433\u0435 \u0431\u043E\u0441. \u0411\u0456\u0440\u0456\u043D\u0448\u0456 \u049B\u04B1\u0436\u0430\u0442\u0442\u044B \u0441\u0430\u049B\u0442\u0430\u0443 \u04AF\u0448\u0456\u043D \xAB\u2795 \u049A\u04B1\u0436\u0430\u0442 \u049B\u043E\u0441\u0443\xBB \u0442\u04AF\u0439\u043C\u0435\u0441\u0456\u043D \u0431\u0430\u0441\u044B\u04A3\u044B\u0437.", "\u{1F4D6} \u0421\u043F\u0438\u0441\u043E\u043A \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432 \u043F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442. \u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\xBB, \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u0435\u0440\u0432\u044B\u0439 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442.", "\u{1F4D6} The document list is empty. Tap \u201C\u2795 Add document\u201D to save the first one."],
        "\u{1F504} \u0412\u044B\u0431\u0435\u0440\u0438 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0441\u0434\u0435\u043B\u0430\u0442\u044C \u0430\u043A\u0442\u0438\u0432\u043D\u044B\u043C:\n\n": ["\u{1F504} \u0411\u0435\u043B\u0441\u0435\u043D\u0434\u0456 \u0435\u0442\u043A\u0456\u04A3\u0456\u0437 \u043A\u0435\u043B\u0435\u0442\u0456\u043D \u043A\u04E9\u043B\u0456\u043A\u0442\u0456 \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437:\n\n", "\u{1F504} \u0412\u044B\u0431\u0435\u0440\u0438 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0441\u0434\u0435\u043B\u0430\u0442\u044C \u0430\u043A\u0442\u0438\u0432\u043D\u044B\u043C:\n\n", "\u{1F504} Choose the vehicle to make active:\n\n"],
        "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F:\n\n": ["\u{1F4D6} \u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u0442\u0430\u0440\u0438\u0445\u044B:\n\n", "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F:\n\n", "\u{1F4D6} Maintenance history:\n\n"],
        "\u{1F4D6} \u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u044B:\n\n": ["\u{1F4D6} \u0421\u043E\u04A3\u0493\u044B \u0448\u044B\u0493\u044B\u043D\u0434\u0430\u0440:\n\n", "\u{1F4D6} \u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u044B:\n\n", "\u{1F4D6} Recent expenses:\n\n"],
        "\u{1F4CA} \u0418\u0442\u043E\u0433\u0438 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430 \u0432\u0441\u0451 \u0432\u0440\u0435\u043C\u044F:\n\n": ["\u{1F4CA} \u0411\u0430\u0440\u043B\u044B\u049B \u0443\u0430\u049B\u044B\u0442\u0442\u0430\u0493\u044B \u0448\u044B\u0493\u044B\u043D\u0434\u0430\u0440 \u049B\u043E\u0440\u044B\u0442\u044B\u043D\u0434\u044B\u0441\u044B:\n\n", "\u{1F4CA} \u0418\u0442\u043E\u0433\u0438 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430 \u0432\u0441\u0451 \u0432\u0440\u0435\u043C\u044F:\n\n", "\u{1F4CA} All-time expense totals:\n\n"],
        "\u{1F4D6} \u0422\u0432\u043E\u0438 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F:\n\n": ["\u{1F4D6} \u0415\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448\u0442\u0430\u0440\u044B\u04A3\u044B\u0437:\n\n", "\u{1F4D6} \u0422\u0432\u043E\u0438 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F:\n\n", "\u{1F4D6} Your reminders:\n\n"],
        "\u{1F4D6} \u0422\u0432\u043E\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B:\n\n": ["\u{1F4D6} \u049A\u04B1\u0436\u0430\u0442\u0442\u0430\u0440\u044B\u04A3\u044B\u0437:\n\n", "\u{1F4D6} \u0422\u0432\u043E\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B:\n\n", "\u{1F4D6} Your documents:\n\n"],
        "\u0421\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435 \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u0438 \u0441\u0431\u0440\u043E\u0448\u0435\u043D\u043E. \u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B.": ["\u041E\u043F\u0435\u0440\u0430\u0446\u0438\u044F \u043A\u04AF\u0439\u0456 \u0442\u0430\u0437\u0430\u0440\u0442\u044B\u043B\u0434\u044B. \u049A\u0430\u0436\u0435\u0442\u0442\u0456 \u0431\u04E9\u043B\u0456\u043C\u0434\u0456 \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437.", "\u0421\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435 \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u0438 \u0441\u0431\u0440\u043E\u0448\u0435\u043D\u043E. \u0412\u044B\u0431\u0435\u0440\u0438 \u043D\u0443\u0436\u043D\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B.", "Operation state has been reset. Choose a section."],
        "\u041D\u0435 \u0441\u043E\u0432\u0441\u0435\u043C \u043F\u043E\u043D\u044F\u043B. \u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u043E\u043C\u0430\u043D\u0434\u0443 \u0432 \u043C\u0435\u043D\u044E \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /start.": ["\u0422\u04AF\u0441\u0456\u043D\u0431\u0435\u0434\u0456\u043C. \u041C\u04D9\u0437\u0456\u0440\u0434\u0435\u043D \u043F\u04D9\u0440\u043C\u0435\u043D\u0434\u0456 \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437 \u043D\u0435\u043C\u0435\u0441\u0435 /start \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437.", "\u041D\u0435 \u0441\u043E\u0432\u0441\u0435\u043C \u043F\u043E\u043D\u044F\u043B. \u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u043E\u043C\u0430\u043D\u0434\u0443 \u0432 \u043C\u0435\u043D\u044E \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /start.", "I didn't quite understand. Choose a menu command or send /start."],
        "\u2795 \u041D\u043E\u0432\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043E\u0431 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0438.\n\n\u041D\u0430\u043F\u0438\u0448\u0438, \u043A\u0430\u043A\u0443\u044E \u0440\u0430\u0431\u043E\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u043B\u0438.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430 \u0438 \u043C\u0430\u0441\u043B\u044F\u043D\u043E\u0433\u043E \u0444\u0438\u043B\u044C\u0442\u0440\u0430.\n\n\u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.": ["\u2795 \u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u0431\u043E\u0439\u044B\u043D\u0448\u0430 \u0436\u0430\u04A3\u0430 \u0436\u0430\u0437\u0431\u0430.\n\n\u049A\u0430\u043D\u0434\u0430\u0439 \u0436\u04B1\u043C\u044B\u0441 \u043E\u0440\u044B\u043D\u0434\u0430\u043B\u0493\u0430\u043D\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.\n\n\u041C\u044B\u0441\u0430\u043B\u044B: \u043C\u0430\u0439 \u043C\u0435\u043D \u043C\u0430\u0439 \u0441\u04AF\u0437\u0433\u0456\u0441\u0456\u043D \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443.\n\n\u0411\u043E\u043B\u0434\u044B\u0440\u043C\u0430\u0443 \u04AF\u0448\u0456\u043D /cancel \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437.", "\u2795 \u041D\u043E\u0432\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043E\u0431 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0438.\n\n\u041D\u0430\u043F\u0438\u0448\u0438, \u043A\u0430\u043A\u0443\u044E \u0440\u0430\u0431\u043E\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u043B\u0438.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430 \u0438 \u043C\u0430\u0441\u043B\u044F\u043D\u043E\u0433\u043E \u0444\u0438\u043B\u044C\u0442\u0440\u0430.\n\n\u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.", "\u2795 New maintenance entry.\n\nDescribe the work performed.\n\nFor example: oil and oil filter change.\n\nSend /cancel to cancel."],
        "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u043C \u0435\u0449\u0451 \u043E\u0434\u0438\u043D \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C.\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u043C\u0430\u0440\u043A\u0443 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F (\u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, Mitsubishi). \u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.": ["\u2795 \u0422\u0430\u0493\u044B \u0431\u0456\u0440 \u043A\u04E9\u043B\u0456\u043A \u049B\u043E\u0441\u0430\u0439\u044B\u049B.\n\n\u041A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u043C\u0430\u0440\u043A\u0430\u0441\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437 (\u043C\u044B\u0441\u0430\u043B\u044B, Mitsubishi). \u0411\u043E\u043B\u0434\u044B\u0440\u043C\u0430\u0443 \u04AF\u0448\u0456\u043D /cancel \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437.", "\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u043C \u0435\u0449\u0451 \u043E\u0434\u0438\u043D \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C.\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u043C\u0430\u0440\u043A\u0443 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F (\u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, Mitsubishi). \u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.", "\u2795 Let's add another vehicle.\n\nEnter the make (for example, Mitsubishi). Send /cancel to cancel."],
        "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u044F\u0435\u043C \u0434\u0430\u043D\u043D\u044B\u0435 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0433\u043E \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u043C\u0430\u0440\u043A\u0443 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.": ["\u270F\uFE0F \u0411\u0435\u043B\u0441\u0435\u043D\u0434\u0456 \u043A\u04E9\u043B\u0456\u043A \u0434\u0435\u0440\u0435\u043A\u0442\u0435\u0440\u0456\u043D \u04E9\u0437\u0433\u0435\u0440\u0442\u0435\u043C\u0456\u0437.\n\n\u041A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u043C\u0430\u0440\u043A\u0430\u0441\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u044F\u0435\u043C \u0434\u0430\u043D\u043D\u044B\u0435 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0433\u043E \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u043C\u0430\u0440\u043A\u0443 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.", "\u270F\uFE0F Editing the active vehicle.\n\nEnter the vehicle make."],
        "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D. \u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\xBB.": ["\u0411\u0435\u043B\u0441\u0435\u043D\u0434\u0456 \u043A\u04E9\u043B\u0456\u043A \u0442\u0430\u0431\u044B\u043B\u043C\u0430\u0434\u044B. \xAB\u2795 \u041A\u04E9\u043B\u0456\u043A \u049B\u043E\u0441\u0443\xBB \u0442\u04AF\u0439\u043C\u0435\u0441\u0456\u043D \u0431\u0430\u0441\u044B\u04A3\u044B\u0437.", "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D. \u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\xBB.", "Active vehicle not found. Tap \u201C\u2795 Add vehicle\u201D."],
        "\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u043A\u043D\u043E\u043F\u043A\u043E\u0439: \u0442\u043E\u043F\u043B\u0438\u0432\u043E, \u0440\u0435\u043C\u043E\u043D\u0442, \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438 \u0438\u043B\u0438 \u0434\u0440\u0443\u0433\u043E\u0435.": ["\u0421\u0430\u043D\u0430\u0442\u0442\u044B \u0431\u0430\u0442\u044B\u0440\u043C\u0430\u043C\u0435\u043D \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437: \u0436\u0430\u043D\u0430\u0440\u043C\u0430\u0439, \u0436\u04E9\u043D\u0434\u0435\u0443, \u049B\u043E\u0441\u0430\u043B\u049B\u044B \u0431\u04E9\u043B\u0448\u0435\u043A\u0442\u0435\u0440 \u043D\u0435\u043C\u0435\u0441\u0435 \u0431\u0430\u0441\u049B\u0430.", "\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u043A\u043D\u043E\u043F\u043A\u043E\u0439: \u0442\u043E\u043F\u043B\u0438\u0432\u043E, \u0440\u0435\u043C\u043E\u043D\u0442, \u0437\u0430\u043F\u0447\u0430\u0441\u0442\u0438 \u0438\u043B\u0438 \u0434\u0440\u0443\u0433\u043E\u0435.", "Choose a category using the buttons: fuel, repair, spare parts, or other."],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u043C\u0430\u0440\u043A\u0443 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F (\u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, Mitsubishi). \u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.": ["\u041A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u043C\u0430\u0440\u043A\u0430\u0441\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437 (\u043C\u044B\u0441\u0430\u043B\u044B, Mitsubishi). \u0411\u043E\u043B\u0434\u044B\u0440\u043C\u0430\u0443 \u04AF\u0448\u0456\u043D /cancel \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437.", "\u041D\u0430\u043F\u0438\u0448\u0438 \u043C\u0430\u0440\u043A\u0443 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F (\u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, Mitsubishi). \u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.", "Enter the vehicle make (for example, Mitsubishi). Send /cancel to cancel."],
        "\u0425\u043E\u0440\u043E\u0448\u043E. \u0422\u0435\u043F\u0435\u0440\u044C \u043D\u0430\u043F\u0438\u0448\u0438 \u0433\u043E\u0434 \u0432\u044B\u043F\u0443\u0441\u043A\u0430 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2012.": ["\u0416\u0430\u049B\u0441\u044B. \u0415\u043D\u0434\u0456 \u043A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u0448\u044B\u049B\u049B\u0430\u043D \u0436\u044B\u043B\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 2012.", "\u0425\u043E\u0440\u043E\u0448\u043E. \u0422\u0435\u043F\u0435\u0440\u044C \u043D\u0430\u043F\u0438\u0448\u0438 \u0433\u043E\u0434 \u0432\u044B\u043F\u0443\u0441\u043A\u0430 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2012.", "Good. Now enter the vehicle year, for example 2012."],
        "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0442\u0438\u043F \u0434\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044F: \u0431\u0435\u043D\u0437\u0438\u043D, \u0434\u0438\u0437\u0435\u043B\u044C, \u044D\u043B\u0435\u043A\u0442\u0440\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u0438\u043B\u0438 \u0433\u0438\u0431\u0440\u0438\u0434\u043D\u044B\u0439.": ["\u049A\u043E\u0437\u0493\u0430\u043B\u0442\u049B\u044B\u0448 \u0442\u04AF\u0440\u0456\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437: \u0431\u0435\u043D\u0437\u0438\u043D, \u0434\u0438\u0437\u0435\u043B\u044C, \u044D\u043B\u0435\u043A\u0442\u0440 \u043D\u0435\u043C\u0435\u0441\u0435 \u0433\u0438\u0431\u0440\u0438\u0434.", "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0442\u0438\u043F \u0434\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044F: \u0431\u0435\u043D\u0437\u0438\u043D, \u0434\u0438\u0437\u0435\u043B\u044C, \u044D\u043B\u0435\u043A\u0442\u0440\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u0438\u043B\u0438 \u0433\u0438\u0431\u0440\u0438\u0434\u043D\u044B\u0439.", "Enter the engine type: petrol, diesel, electric, or hybrid."],
        "\u0423\u043A\u0430\u0436\u0438 \u043E\u0431\u044A\u0451\u043C \u0434\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044F \u0432 \u043B\u0438\u0442\u0440\u0430\u0445, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2.4. \u0415\u0441\u043B\u0438 \u043D\u0435 \u0437\u043D\u0430\u0435\u0448\u044C, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.": ["\u049A\u043E\u0437\u0493\u0430\u043B\u0442\u049B\u044B\u0448 \u043A\u04E9\u043B\u0435\u043C\u0456\u043D \u043B\u0438\u0442\u0440\u043C\u0435\u043D \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437, \u043C\u044B\u0441\u0430\u043B\u044B 2.4. \u0411\u0456\u043B\u043C\u0435\u0441\u0435\u04A3\u0456\u0437, \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0423\u043A\u0430\u0436\u0438 \u043E\u0431\u044A\u0451\u043C \u0434\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044F \u0432 \u043B\u0438\u0442\u0440\u0430\u0445, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2.4. \u0415\u0441\u043B\u0438 \u043D\u0435 \u0437\u043D\u0430\u0435\u0448\u044C, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.", "Enter the engine size in litres, for example 2.4. If unknown, type \u201Cno\u201D."],
        "\u041A\u0430\u043A\u043E\u0439 \u0441\u0435\u0439\u0447\u0430\u0441 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F? \u041D\u0430\u043F\u0438\u0448\u0438 \u0447\u0438\u0441\u043B\u043E \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.": ["\u041A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u049B\u0430\u0437\u0456\u0440\u0433\u0456 \u0436\u04AF\u0440\u0456\u0441\u0456 \u049B\u0430\u043D\u0448\u0430? \u041A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u043C\u0435\u043D \u0441\u0430\u043D\u0434\u044B \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u041A\u0430\u043A\u043E\u0439 \u0441\u0435\u0439\u0447\u0430\u0441 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F? \u041D\u0430\u043F\u0438\u0448\u0438 \u0447\u0438\u0441\u043B\u043E \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.", "What is the vehicle's current mileage? Enter the number of kilometres."],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u0434\u0430\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044F \u0440\u0430\u0431\u043E\u0442\u044B.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 21.12.2026.": ["\u0416\u04B1\u043C\u044B\u0441\u0442\u044B\u04A3 \u043E\u0440\u044B\u043D\u0434\u0430\u043B\u0493\u0430\u043D \u043A\u04AF\u043D\u0456\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.\n\n\u041C\u044B\u0441\u0430\u043B\u044B: 21.12.2026.", "\u041D\u0430\u043F\u0438\u0448\u0438 \u0434\u0430\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044F \u0440\u0430\u0431\u043E\u0442\u044B.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 21.12.2026.", "Enter the date the work was performed.\n\nFor example: 21.12.2026."],
        "\u0423\u043A\u0430\u0436\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u043D\u0430 \u043C\u043E\u043C\u0435\u043D\u0442 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.": ["\u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u043A\u0435\u0437\u0456\u043D\u0434\u0435\u0433\u0456 \u043A\u04E9\u043B\u0456\u043A \u0436\u04AF\u0440\u0456\u0441\u0456\u043D \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u043C\u0435\u043D \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437.", "\u0423\u043A\u0430\u0436\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u043D\u0430 \u043C\u043E\u043C\u0435\u043D\u0442 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.", "Enter the vehicle mileage at the time of service in kilometres."],
        "\u0421\u043A\u043E\u043B\u044C\u043A\u043E \u0441\u0442\u043E\u0438\u043B\u043E \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435 \u0432 \u0442\u0435\u043D\u0433\u0435?\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0443\u043C\u043C\u0443 \u0446\u0438\u0444\u0440\u0430\u043C\u0438. \u0415\u0441\u043B\u0438 \u0440\u0430\u0431\u043E\u0442\u0430 \u0431\u044B\u043B\u0430 \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E\u0439, \u043D\u0430\u043F\u0438\u0448\u0438 0.": ["\u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u049B\u0430\u043D\u0448\u0430 \u0442\u0435\u04A3\u0433\u0435 \u0442\u04B1\u0440\u0434\u044B?\n\n\u0421\u043E\u043C\u0430\u043D\u044B \u0446\u0438\u0444\u0440\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437. \u0415\u0433\u0435\u0440 \u0436\u04B1\u043C\u044B\u0441 \u0442\u0435\u0433\u0456\u043D \u0431\u043E\u043B\u0441\u0430, 0 \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0421\u043A\u043E\u043B\u044C\u043A\u043E \u0441\u0442\u043E\u0438\u043B\u043E \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435 \u0432 \u0442\u0435\u043D\u0433\u0435?\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0443\u043C\u043C\u0443 \u0446\u0438\u0444\u0440\u0430\u043C\u0438. \u0415\u0441\u043B\u0438 \u0440\u0430\u0431\u043E\u0442\u0430 \u0431\u044B\u043B\u0430 \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E\u0439, \u043D\u0430\u043F\u0438\u0448\u0438 0.", "How much did the service cost in tenge?\n\nEnter the amount in digits. If it was free, enter 0."],
        "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0435?\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u043E \u043C\u0430\u0441\u043B\u043E 5W-30.\n\n\u0415\u0441\u043B\u0438 \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0439 \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.": ["\u0415\u0441\u043A\u0435\u0440\u0442\u043F\u0435 \u049B\u043E\u0441\u0443 \u043A\u0435\u0440\u0435\u043A \u043F\u0435?\n\n\u041C\u044B\u0441\u0430\u043B\u044B: 5W-30 \u043C\u0430\u0439\u044B \u049B\u043E\u043B\u0434\u0430\u043D\u044B\u043B\u0434\u044B.\n\n\u0415\u0441\u043A\u0435\u0440\u0442\u043F\u0435 \u0431\u043E\u043B\u043C\u0430\u0441\u0430, \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0435?\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u043E \u043C\u0430\u0441\u043B\u043E 5W-30.\n\n\u0415\u0441\u043B\u0438 \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0439 \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.", "Add a note?\n\nFor example: 5W-30 oil used.\n\nIf there is no note, type \u201Cno\u201D."]
      };
      const interfaceTranslation = interfaceTranslations[reply];
      if (interfaceTranslation) reply = interfaceTranslation[locale === "kk" ? 0 : locale === "en" ? 2 : 1];
      const workflowTranslations = {
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.": [
          "\u0410\u0493\u044B\u043C\u0434\u0430\u0493\u044B \u0436\u04AF\u0440\u0456\u0441\u0442\u0456 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u043C\u0435\u043D \u0431\u04AF\u0442\u0456\u043D \u0441\u0430\u043D \u0442\u04AF\u0440\u0456\u043D\u0434\u0435 \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.",
          "\u041D\u0430\u043F\u0438\u0448\u0438 \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.",
          "Enter the current mileage as a whole number in kilometres."
        ],
        "\u041D\u0430 \u043A\u0430\u043A\u043E\u043C \u043F\u0440\u043E\u0431\u0435\u0433\u0435 \u0431\u044B\u043B\u0430 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430? \u041D\u0430\u043F\u0438\u0448\u0438 \u0447\u0438\u0441\u043B\u043E \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.": [
          "\u041C\u0430\u0439 \u0441\u043E\u04A3\u0493\u044B \u0440\u0435\u0442 \u049B\u0430\u043D\u0434\u0430\u0439 \u0436\u04AF\u0440\u0456\u0441\u0442\u0435 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u044B\u043B\u0434\u044B? \u041A\u0438\u043B\u043E\u043C\u0435\u0442\u0440 \u0441\u0430\u043D\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.",
          "\u041D\u0430 \u043A\u0430\u043A\u043E\u043C \u043F\u0440\u043E\u0431\u0435\u0433\u0435 \u0431\u044B\u043B\u0430 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430? \u041D\u0430\u043F\u0438\u0448\u0438 \u0447\u0438\u0441\u043B\u043E \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.",
          "At what mileage was the oil last changed? Enter the number of kilometres."
        ],
        "\u0423\u043A\u0430\u0436\u0438 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430 \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445. \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 8000.": [
          "\u041C\u0430\u0439\u0434\u044B \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443 \u0430\u0440\u0430\u043B\u044B\u0493\u044B\u043D \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u043C\u0435\u043D \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437. \u041C\u044B\u0441\u0430\u043B\u044B: 8000.",
          "\u0423\u043A\u0430\u0436\u0438 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430 \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445. \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 8000.",
          "Enter the oil change interval in kilometres. For example: 8000."
        ],
        "\u041E\u0442\u043F\u0440\u0430\u0432\u044C 1, 2 \u0438\u043B\u0438 3.": [
          "1, 2 \u043D\u0435\u043C\u0435\u0441\u0435 3 \u0441\u0430\u043D\u044B\u043D \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437.",
          "\u041E\u0442\u043F\u0440\u0430\u0432\u044C 1, 2 \u0438\u043B\u0438 3.",
          "Send 1, 2, or 3."
        ],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 312600.": [
          "\u0416\u04AF\u0440\u0456\u0441\u0442\u0456 \u0431\u04AF\u0442\u0456\u043D \u0441\u0430\u043D\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 312600.",
          "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 312600.",
          "Enter the mileage as a whole number, for example 312600."
        ],
        "\u0423\u043A\u0430\u0436\u0438 \u0446\u0435\u043B\u044B\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430, \u043D\u0435 \u043F\u0440\u0435\u0432\u044B\u0448\u0430\u044E\u0449\u0438\u0439 \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.": [
          "\u041C\u0430\u0439 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u044B\u043B\u0493\u0430\u043D \u043A\u0435\u0437\u0434\u0435\u0433\u0456 \u0436\u04AF\u0440\u0456\u0441\u0442\u0456 \u0431\u04AF\u0442\u0456\u043D \u0441\u0430\u043D\u043C\u0435\u043D \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437. \u041E\u043B \u043A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u0430\u0493\u044B\u043C\u0434\u0430\u0493\u044B \u0436\u04AF\u0440\u0456\u0441\u0456\u043D\u0435\u043D \u0430\u0441\u043F\u0430\u0443\u044B \u043A\u0435\u0440\u0435\u043A.",
          "\u0423\u043A\u0430\u0436\u0438 \u0446\u0435\u043B\u044B\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430, \u043D\u0435 \u043F\u0440\u0435\u0432\u044B\u0448\u0430\u044E\u0449\u0438\u0439 \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.",
          "Enter the whole-number mileage at the last oil change. It cannot exceed the vehicle's current mileage."
        ],
        "\u0423\u043A\u0430\u0436\u0438 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C \u043E\u0442 1000 \u0434\u043E 50000 \u043A\u043C.": [
          "\u0410\u0440\u0430\u043B\u044B\u049B\u0442\u044B 1000\u201350000 \u043A\u043C \u0434\u0438\u0430\u043F\u0430\u0437\u043E\u043D\u044B\u043D\u0434\u0430\u0493\u044B \u0431\u04AF\u0442\u0456\u043D \u0441\u0430\u043D\u043C\u0435\u043D \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437.",
          "\u0423\u043A\u0430\u0436\u0438 \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C \u043E\u0442 1000 \u0434\u043E 50000 \u043A\u043C.",
          "Enter the interval as a whole number between 1,000 and 50,000 km."
        ],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.": [
          "\u0422\u0456\u0437\u0456\u043C\u0434\u0435\u0433\u0456 \u043A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u043D\u04E9\u043C\u0456\u0440\u0456\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437 \u043D\u0435\u043C\u0435\u0441\u0435 /cancel \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437.",
          "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.",
          "Enter the vehicle number from the list or send /cancel."
        ],
        "\u042D\u0442\u043E\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u041E\u0442\u043A\u0440\u043E\u0439 \u0441\u043C\u0435\u043D\u0443 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u0437\u0430\u043D\u043E\u0432\u043E.": [
          "\u0411\u04B1\u043B \u043A\u04E9\u043B\u0456\u043A \u0435\u043D\u0434\u0456 \u049B\u043E\u043B\u0436\u0435\u0442\u0456\u043C\u0441\u0456\u0437. \u041A\u04E9\u043B\u0456\u043A\u0442\u0456 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443 \u0431\u04E9\u043B\u0456\u043C\u0456\u043D \u049B\u0430\u0439\u0442\u0430 \u0430\u0448\u044B\u04A3\u044B\u0437.",
          "\u042D\u0442\u043E\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u041E\u0442\u043A\u0440\u043E\u0439 \u0441\u043C\u0435\u043D\u0443 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u0437\u0430\u043D\u043E\u0432\u043E.",
          "This vehicle is no longer available. Open vehicle switching again."
        ],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.": [
          "\u0422\u0456\u0437\u0456\u043C\u0434\u0435\u0433\u0456 \u0448\u044B\u0493\u044B\u043D \u043D\u04E9\u043C\u0456\u0440\u0456\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437 \u043D\u0435\u043C\u0435\u0441\u0435 /cancel \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437.",
          "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.",
          "Enter the expense number from the list or send /cancel."
        ],
        "\u042D\u0442\u0430 \u0437\u0430\u043F\u0438\u0441\u044C \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u041E\u0442\u043A\u0440\u043E\u0439 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430\u043D\u043E\u0432\u043E.": [
          "\u0411\u04B1\u043B \u0436\u0430\u0437\u0431\u0430 \u0435\u043D\u0434\u0456 \u049B\u043E\u043B\u0436\u0435\u0442\u0456\u043C\u0441\u0456\u0437. \u0428\u044B\u0493\u044B\u043D\u0434\u0430\u0440\u0434\u044B \u04E9\u0437\u0433\u0435\u0440\u0442\u0443 \u0431\u04E9\u043B\u0456\u043C\u0456\u043D \u049B\u0430\u0439\u0442\u0430 \u0430\u0448\u044B\u04A3\u044B\u0437.",
          "\u042D\u0442\u0430 \u0437\u0430\u043F\u0438\u0441\u044C \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u041E\u0442\u043A\u0440\u043E\u0439 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430\u043D\u043E\u0432\u043E.",
          "This entry is no longer available. Open expense editing again."
        ],
        "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 22.12.2026.": [
          "\u041A\u04AF\u043D\u0434\u0456 \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 22.12.2026.",
          "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 22.12.2026.",
          "Enter the date as DD.MM.YYYY, for example 22.12.2026."
        ],
        "\u0422\u0430\u043A\u043E\u0439 \u0434\u0430\u0442\u044B \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0435\u0451 \u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0441\u043D\u043E\u0432\u0430.": [
          "\u041C\u04B1\u043D\u0434\u0430\u0439 \u043A\u04AF\u043D \u0436\u043E\u049B. \u041A\u04AF\u043D\u0434\u0456 \u0442\u0435\u043A\u0441\u0435\u0440\u0456\u043F, \u049B\u0430\u0439\u0442\u0430 \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.",
          "\u0422\u0430\u043A\u043E\u0439 \u0434\u0430\u0442\u044B \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0435\u0451 \u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0441\u043D\u043E\u0432\u0430.",
          "That date does not exist. Check it and try again."
        ],
        "\u0423\u043A\u0430\u0436\u0438 \u0441\u0443\u043C\u043C\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0442\u0435\u043D\u0433\u0435 \u0446\u0438\u0444\u0440\u0430\u043C\u0438.": [
          "\u0428\u044B\u0493\u044B\u043D \u0441\u043E\u043C\u0430\u0441\u044B\u043D \u0442\u0435\u04A3\u0433\u0435\u043C\u0435\u043D \u0446\u0438\u0444\u0440\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.",
          "\u0423\u043A\u0430\u0436\u0438 \u0441\u0443\u043C\u043C\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0442\u0435\u043D\u0433\u0435 \u0446\u0438\u0444\u0440\u0430\u043C\u0438.",
          "Enter the expense amount in tenge using digits."
        ],
        "\u0421\u0443\u043C\u043C\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F. \u041D\u0430\u043F\u0438\u0448\u0438 \u0435\u0451 \u0446\u0438\u0444\u0440\u0430\u043C\u0438, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 15000.": [
          "\u0421\u043E\u043C\u0430 \u043D\u04E9\u043B\u0434\u0435\u043D \u04AF\u043B\u043A\u0435\u043D \u0431\u043E\u043B\u0443\u044B \u043A\u0435\u0440\u0435\u043A. \u0426\u0438\u0444\u0440\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 15000.",
          "\u0421\u0443\u043C\u043C\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F. \u041D\u0430\u043F\u0438\u0448\u0438 \u0435\u0451 \u0446\u0438\u0444\u0440\u0430\u043C\u0438, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 15000.",
          "The amount must be greater than zero. Enter digits, for example 15000."
        ],
        "\u041D\u0430 \u043A\u0430\u043A\u0443\u044E \u0434\u0430\u0442\u0443 \u043F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435?": [
          "\u0415\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448\u0442\u044B \u049B\u0430\u0439 \u043A\u04AF\u043D\u0433\u0435 \u049B\u043E\u044E \u043A\u0435\u0440\u0435\u043A?",
          "\u041D\u0430 \u043A\u0430\u043A\u0443\u044E \u0434\u0430\u0442\u0443 \u043F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435?",
          "What date should the reminder be set for?"
        ],
        "\u0414\u0430\u0442\u0430 \u0443\u0436\u0435 \u043F\u0440\u043E\u0448\u043B\u0430. \u0423\u043A\u0430\u0436\u0438 \u0441\u0435\u0433\u043E\u0434\u043D\u044F\u0448\u043D\u044E\u044E \u0438\u043B\u0438 \u0431\u0443\u0434\u0443\u0449\u0443\u044E \u0434\u0430\u0442\u0443.": [
          "\u0411\u04B1\u043B \u043A\u04AF\u043D \u04E9\u0442\u0456\u043F \u043A\u0435\u0442\u0442\u0456. \u0411\u04AF\u0433\u0456\u043D\u0433\u0456 \u043D\u0435\u043C\u0435\u0441\u0435 \u0431\u043E\u043B\u0430\u0448\u0430\u049B \u043A\u04AF\u043D\u0434\u0456 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437.",
          "\u0414\u0430\u0442\u0430 \u0443\u0436\u0435 \u043F\u0440\u043E\u0448\u043B\u0430. \u0423\u043A\u0430\u0436\u0438 \u0441\u0435\u0433\u043E\u0434\u043D\u044F\u0448\u043D\u044E\u044E \u0438\u043B\u0438 \u0431\u0443\u0434\u0443\u0449\u0443\u044E \u0434\u0430\u0442\u0443.",
          "That date has passed. Enter today\u2019s date or a future date."
        ],
        "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.": [
          "\u049A\u04B1\u0436\u0430\u0442\u0442\u044B\u04A3 \u0436\u0430\u0440\u0430\u043C\u0434\u044B\u043B\u044B\u049B \u043C\u0435\u0440\u0437\u0456\u043C\u0456\u043D\u0456\u04A3 \u0430\u044F\u049B\u0442\u0430\u043B\u0443 \u043A\u04AF\u043D\u0456\u043D \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437.",
          "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.",
          "Enter the document expiry date in DD.MM.YYYY format."
        ],
        "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430\xBB.": [
          "\u041A\u04AF\u043D\u0434\u0456 \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437 \u043D\u0435\u043C\u0435\u0441\u0435 \xAB\u043C\u0435\u0440\u0437\u0456\u043C\u0441\u0456\u0437\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.",
          "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430\xBB.",
          "Enter the date as DD.MM.YYYY or type \u201Cno expiry\u201D."
        ],
        "\u0421\u0440\u043E\u043A \u0443\u0436\u0435 \u043F\u0440\u043E\u0448\u0451\u043B. \u0423\u043A\u0430\u0436\u0438 \u0441\u0435\u0433\u043E\u0434\u043D\u044F\u0448\u043D\u044E\u044E \u0438\u043B\u0438 \u0431\u0443\u0434\u0443\u0449\u0443\u044E \u0434\u0430\u0442\u0443.": [
          "\u041C\u0435\u0440\u0437\u0456\u043C\u0456 \u04E9\u0442\u0456\u043F \u043A\u0435\u0442\u043A\u0435\u043D. \u0411\u04AF\u0433\u0456\u043D\u0433\u0456 \u043D\u0435\u043C\u0435\u0441\u0435 \u0431\u043E\u043B\u0430\u0448\u0430\u049B \u043A\u04AF\u043D\u0434\u0456 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437.",
          "\u0421\u0440\u043E\u043A \u0443\u0436\u0435 \u043F\u0440\u043E\u0448\u0451\u043B. \u0423\u043A\u0430\u0436\u0438 \u0441\u0435\u0433\u043E\u0434\u043D\u044F\u0448\u043D\u044E\u044E \u0438\u043B\u0438 \u0431\u0443\u0434\u0443\u0449\u0443\u044E \u0434\u0430\u0442\u0443.",
          "The expiry date has passed. Enter today\u2019s date or a future date."
        ],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u0433\u043E\u0434 \u0432\u044B\u043F\u0443\u0441\u043A\u0430 \u0446\u0438\u0444\u0440\u0430\u043C\u0438, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2012.": [
          "\u0428\u044B\u0493\u0430\u0440\u044B\u043B\u0493\u0430\u043D \u0436\u044B\u043B\u044B\u043D \u0446\u0438\u0444\u0440\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 2012.",
          "\u041D\u0430\u043F\u0438\u0448\u0438 \u0433\u043E\u0434 \u0432\u044B\u043F\u0443\u0441\u043A\u0430 \u0446\u0438\u0444\u0440\u0430\u043C\u0438, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2012.",
          "Enter the model year using digits, for example 2012."
        ],
        "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0442\u0438\u043F \u0434\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044F: \u0431\u0435\u043D\u0437\u0438\u043D, \u0434\u0438\u0437\u0435\u043B\u044C, \u044D\u043B\u0435\u043A\u0442\u0440\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u0438\u043B\u0438 \u0433\u0438\u0431\u0440\u0438\u0434\u043D\u044B\u0439.": [
          "\u049A\u043E\u0437\u0493\u0430\u043B\u0442\u049B\u044B\u0448 \u0442\u04AF\u0440\u0456\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437: \u0431\u0435\u043D\u0437\u0438\u043D, \u0434\u0438\u0437\u0435\u043B\u044C, \u044D\u043B\u0435\u043A\u0442\u0440 \u043D\u0435\u043C\u0435\u0441\u0435 \u0433\u0438\u0431\u0440\u0438\u0434.",
          "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0442\u0438\u043F \u0434\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044F: \u0431\u0435\u043D\u0437\u0438\u043D, \u0434\u0438\u0437\u0435\u043B\u044C, \u044D\u043B\u0435\u043A\u0442\u0440\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u0438\u043B\u0438 \u0433\u0438\u0431\u0440\u0438\u0434\u043D\u044B\u0439.",
          "Enter the engine type: petrol, diesel, electric, or hybrid."
        ],
        "\u041A\u0430\u043A\u043E\u0439 \u0441\u0435\u0439\u0447\u0430\u0441 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F? \u041D\u0430\u043F\u0438\u0448\u0438 \u0447\u0438\u0441\u043B\u043E \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.": [
          "\u041A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u049B\u0430\u0437\u0456\u0440\u0433\u0456 \u0436\u04AF\u0440\u0456\u0441\u0456 \u049B\u0430\u043D\u0448\u0430? \u041A\u0438\u043B\u043E\u043C\u0435\u0442\u0440 \u0441\u0430\u043D\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.",
          "\u041A\u0430\u043A\u043E\u0439 \u0441\u0435\u0439\u0447\u0430\u0441 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F? \u041D\u0430\u043F\u0438\u0448\u0438 \u0447\u0438\u0441\u043B\u043E \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.",
          "What is the vehicle\u2019s current mileage? Enter the number of kilometres."
        ],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u043E\u0432, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 185000.": [
          "\u0416\u04AF\u0440\u0456\u0441\u0442\u0456 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u043C\u0435\u043D \u0431\u04AF\u0442\u0456\u043D \u0441\u0430\u043D \u0442\u04AF\u0440\u0456\u043D\u0434\u0435 \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 185000.",
          "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u043E\u0432, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 185000.",
          "Enter the mileage as a whole number of kilometres, for example 185000."
        ],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F (\u043D\u0435 \u0431\u043E\u043B\u0435\u0435 120 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432).": ["\u0415\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448 \u0430\u0442\u0430\u0443\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437 (120 \u0442\u0430\u04A3\u0431\u0430\u0434\u0430\u043D \u0430\u0441\u043F\u0430\u0441\u044B\u043D).", "\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F (\u043D\u0435 \u0431\u043E\u043B\u0435\u0435 120 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432).", "Enter a reminder title (up to 120 characters)."],
        "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 25.12.2026.": ["\u041A\u04AF\u043D\u0434\u0456 \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 25.12.2026.", "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 25.12.2026.", "Enter the date as DD.MM.YYYY, for example 25.12.2026."],
        "\u0412\u044B\u0431\u0435\u0440\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442 \u043E\u0434\u043D\u043E\u0439 \u0438\u0437 \u043A\u043D\u043E\u043F\u043E\u043A.": ["\u049A\u04B1\u0436\u0430\u0442\u0442\u044B \u0431\u0430\u0442\u044B\u0440\u043C\u0430\u043B\u0430\u0440\u0434\u044B\u04A3 \u0431\u0456\u0440\u0456\u043D \u0431\u0430\u0441\u044B\u043F \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437.", "\u0412\u044B\u0431\u0435\u0440\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442 \u043E\u0434\u043D\u043E\u0439 \u0438\u0437 \u043A\u043D\u043E\u043F\u043E\u043A.", "Choose a document using one of the buttons."],
        "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0435? \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u043D\u043E\u043C\u0435\u0440 \u043F\u043E\u043B\u0438\u0441\u0430 \u0438\u043B\u0438 \u0441\u0435\u0440\u0438\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430.\n\n\u0415\u0441\u043B\u0438 \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0439 \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.": ["\u0415\u0441\u043A\u0435\u0440\u0442\u043F\u0435 \u049B\u043E\u0441\u0443 \u043A\u0435\u0440\u0435\u043A \u043F\u0435? \u041C\u044B\u0441\u0430\u043B\u044B: \u043F\u043E\u043B\u0438\u0441 \u043D\u04E9\u043C\u0456\u0440\u0456 \u043D\u0435\u043C\u0435\u0441\u0435 \u049B\u04B1\u0436\u0430\u0442 \u0441\u0435\u0440\u0438\u044F\u0441\u044B.\n\n\u0415\u0441\u043A\u0435\u0440\u0442\u043F\u0435 \u0431\u043E\u043B\u043C\u0430\u0441\u0430, \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0435? \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u043D\u043E\u043C\u0435\u0440 \u043F\u043E\u043B\u0438\u0441\u0430 \u0438\u043B\u0438 \u0441\u0435\u0440\u0438\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430.\n\n\u0415\u0441\u043B\u0438 \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0439 \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.", "Add a note? For example, the policy number or document series.\n\nIf there is no note, type \u201Cno\u201D."],
        "\u0425\u043E\u0440\u043E\u0448\u043E. \u0422\u0435\u043F\u0435\u0440\u044C \u043D\u0430\u043F\u0438\u0448\u0438 \u0433\u043E\u0434 \u0432\u044B\u043F\u0443\u0441\u043A\u0430 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2012.": ["\u0416\u0430\u049B\u0441\u044B. \u0415\u043D\u0434\u0456 \u043A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u0448\u044B\u0493\u0430\u0440\u044B\u043B\u0493\u0430\u043D \u0436\u044B\u043B\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 2012.", "\u0425\u043E\u0440\u043E\u0448\u043E. \u0422\u0435\u043F\u0435\u0440\u044C \u043D\u0430\u043F\u0438\u0448\u0438 \u0433\u043E\u0434 \u0432\u044B\u043F\u0443\u0441\u043A\u0430 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2012.", "Good. Now enter the vehicle's model year, for example 2012."],
        "\u0423\u043A\u0430\u0436\u0438 \u043E\u0431\u044A\u0451\u043C \u0434\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044F \u0432 \u043B\u0438\u0442\u0440\u0430\u0445, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2.4. \u0415\u0441\u043B\u0438 \u043D\u0435 \u0437\u043D\u0430\u0435\u0448\u044C, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.": ["\u049A\u043E\u0437\u0493\u0430\u043B\u0442\u049B\u044B\u0448 \u043A\u04E9\u043B\u0435\u043C\u0456\u043D \u043B\u0438\u0442\u0440\u043C\u0435\u043D \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 2.4. \u0411\u0456\u043B\u043C\u0435\u0441\u0435\u04A3\u0456\u0437, \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0423\u043A\u0430\u0436\u0438 \u043E\u0431\u044A\u0451\u043C \u0434\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044F \u0432 \u043B\u0438\u0442\u0440\u0430\u0445, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2.4. \u0415\u0441\u043B\u0438 \u043D\u0435 \u0437\u043D\u0430\u0435\u0448\u044C, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.", "Enter the engine size in litres, for example 2.4. If you don't know, type \u201Cno\u201D."],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u043E\u0431\u044A\u0451\u043C \u0447\u0438\u0441\u043B\u043E\u043C, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2.4, \u0438\u043B\u0438 \u0441\u043B\u043E\u0432\u043E \xAB\u043D\u0435\u0442\xBB.": ["\u041A\u04E9\u043B\u0435\u043C\u0434\u0456 \u0441\u0430\u043D\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 2.4 \u043D\u0435\u043C\u0435\u0441\u0435 \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u041D\u0430\u043F\u0438\u0448\u0438 \u043E\u0431\u044A\u0451\u043C \u0447\u0438\u0441\u043B\u043E\u043C, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 2.4, \u0438\u043B\u0438 \u0441\u043B\u043E\u0432\u043E \xAB\u043D\u0435\u0442\xBB.", "Enter the engine size as a number, for example 2.4, or type \u201Cno\u201D."],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u0434\u0430\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044F \u0440\u0430\u0431\u043E\u0442\u044B.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 21.12.2026.": ["\u0416\u04B1\u043C\u044B\u0441\u0442\u044B\u04A3 \u043E\u0440\u044B\u043D\u0434\u0430\u043B\u0493\u0430\u043D \u043A\u04AF\u043D\u0456\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.\n\n\u041C\u044B\u0441\u0430\u043B\u044B: 21.12.2026.", "\u041D\u0430\u043F\u0438\u0448\u0438 \u0434\u0430\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044F \u0440\u0430\u0431\u043E\u0442\u044B.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 21.12.2026.", "Enter the date the work was completed.\n\nFor example: 21.12.2026."],
        "\u0423\u043A\u0430\u0436\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u043D\u0430 \u043C\u043E\u043C\u0435\u043D\u0442 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.": ["\u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u043A\u0435\u0437\u0456\u043D\u0434\u0435\u0433\u0456 \u043A\u04E9\u043B\u0456\u043A \u0436\u04AF\u0440\u0456\u0441\u0456\u043D \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u043C\u0435\u043D \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437.", "\u0423\u043A\u0430\u0436\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F \u043D\u0430 \u043C\u043E\u043C\u0435\u043D\u0442 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F \u0432 \u043A\u0438\u043B\u043E\u043C\u0435\u0442\u0440\u0430\u0445.", "Enter the vehicle mileage at the time of service in kilometres."],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 185000.": ["\u0416\u04AF\u0440\u0456\u0441\u0442\u0456 \u0431\u04AF\u0442\u0456\u043D \u0441\u0430\u043D\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 185000.", "\u041D\u0430\u043F\u0438\u0448\u0438 \u043F\u0440\u043E\u0431\u0435\u0433 \u0446\u0435\u043B\u044B\u043C \u0447\u0438\u0441\u043B\u043E\u043C, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 185000.", "Enter the mileage as a whole number, for example 185000."],
        "\u0421\u043A\u043E\u043B\u044C\u043A\u043E \u0441\u0442\u043E\u0438\u043B\u043E \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435 \u0432 \u0442\u0435\u043D\u0433\u0435?\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0443\u043C\u043C\u0443 \u0446\u0438\u0444\u0440\u0430\u043C\u0438. \u0415\u0441\u043B\u0438 \u0440\u0430\u0431\u043E\u0442\u0430 \u0431\u044B\u043B\u0430 \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E\u0439, \u043D\u0430\u043F\u0438\u0448\u0438 0.": ["\u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u049B\u0430\u043D\u0448\u0430 \u0442\u0435\u04A3\u0433\u0435 \u0442\u04B1\u0440\u0434\u044B?\n\n\u0421\u043E\u043C\u0430\u043D\u044B \u0446\u0438\u0444\u0440\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437. \u0415\u0433\u0435\u0440 \u0436\u04B1\u043C\u044B\u0441 \u0442\u0435\u0433\u0456\u043D \u0431\u043E\u043B\u0441\u0430, 0 \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0421\u043A\u043E\u043B\u044C\u043A\u043E \u0441\u0442\u043E\u0438\u043B\u043E \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435 \u0432 \u0442\u0435\u043D\u0433\u0435?\n\n\u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0443\u043C\u043C\u0443 \u0446\u0438\u0444\u0440\u0430\u043C\u0438. \u0415\u0441\u043B\u0438 \u0440\u0430\u0431\u043E\u0442\u0430 \u0431\u044B\u043B\u0430 \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E\u0439, \u043D\u0430\u043F\u0438\u0448\u0438 0.", "How much did the service cost in tenge?\n\nEnter the amount using digits. If it was free, enter 0."],
        "\u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0442\u043E\u0438\u043C\u043E\u0441\u0442\u044C \u0446\u0438\u0444\u0440\u0430\u043C\u0438, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 15000.": ["\u049A\u04B1\u043D\u044B\u043D \u0446\u0438\u0444\u0440\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 15000.", "\u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0442\u043E\u0438\u043C\u043E\u0441\u0442\u044C \u0446\u0438\u0444\u0440\u0430\u043C\u0438, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 15000.", "Enter the cost using digits, for example 15000."],
        "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0435?\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u043E \u043C\u0430\u0441\u043B\u043E 5W-30.\n\n\u0415\u0441\u043B\u0438 \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0439 \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.": ["\u0415\u0441\u043A\u0435\u0440\u0442\u043F\u0435 \u049B\u043E\u0441\u0443 \u043A\u0435\u0440\u0435\u043A \u043F\u0435?\n\n\u041C\u044B\u0441\u0430\u043B\u044B: 5W-30 \u043C\u0430\u0439\u044B \u049B\u043E\u043B\u0434\u0430\u043D\u044B\u043B\u0434\u044B.\n\n\u0415\u0441\u043A\u0435\u0440\u0442\u043F\u0435 \u0431\u043E\u043B\u043C\u0430\u0441\u0430, \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0435?\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u043E \u043C\u0430\u0441\u043B\u043E 5W-30.\n\n\u0415\u0441\u043B\u0438 \u043F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0439 \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.", "Add a note?\n\nFor example: 5W-30 oil used.\n\nIf there is no note, type \u201Cno\u201D."],
        "\u041D\u0430\u043F\u0438\u0448\u0438, \u043A\u0430\u043A\u0443\u044E \u0440\u0430\u0431\u043E\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u043B\u0438.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430 \u0438 \u043C\u0430\u0441\u043B\u044F\u043D\u043E\u0433\u043E \u0444\u0438\u043B\u044C\u0442\u0440\u0430.\n\n\u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.": ["\u049A\u0430\u043D\u0434\u0430\u0439 \u0436\u04B1\u043C\u044B\u0441 \u043E\u0440\u044B\u043D\u0434\u0430\u043B\u0493\u0430\u043D\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.\n\n\u041C\u044B\u0441\u0430\u043B\u044B: \u043C\u0430\u0439 \u043C\u0435\u043D \u043C\u0430\u0439 \u0441\u04AF\u0437\u0433\u0456\u0441\u0456\u043D \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443.\n\n\u0411\u0430\u0441 \u0442\u0430\u0440\u0442\u0443 \u04AF\u0448\u0456\u043D /cancel \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437.", "\u041D\u0430\u043F\u0438\u0448\u0438, \u043A\u0430\u043A\u0443\u044E \u0440\u0430\u0431\u043E\u0442\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0438\u043B\u0438.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430 \u0438 \u043C\u0430\u0441\u043B\u044F\u043D\u043E\u0433\u043E \u0444\u0438\u043B\u044C\u0442\u0440\u0430.\n\n\u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.", "Describe the work performed.\n\nFor example: engine oil and oil filter change.\n\nSend /cancel to cancel."],
        "\u041D\u0430\u043F\u0438\u0448\u0438, \u043E \u0447\u0451\u043C \u043D\u0430\u043F\u043E\u043C\u043D\u0438\u0442\u044C.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430, \u0442\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440 \u0438\u043B\u0438 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u0435 \u0441\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0438.\n\n\u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.": ["\u041D\u0435 \u0442\u0443\u0440\u0430\u043B\u044B \u0435\u0441\u043A\u0435 \u0441\u0430\u043B\u0443 \u043A\u0435\u0440\u0435\u0433\u0456\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.\n\n\u041C\u044B\u0441\u0430\u043B\u044B: \u043C\u0430\u0439 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443, \u0442\u0435\u0445\u043D\u0438\u043A\u0430\u043B\u044B\u049B \u0431\u0430\u0439\u049B\u0430\u0443 \u043D\u0435\u043C\u0435\u0441\u0435 \u0441\u0430\u049B\u0442\u0430\u043D\u0434\u044B\u0440\u0443 \u043C\u0435\u0440\u0437\u0456\u043C\u0456\u043D\u0456\u04A3 \u0430\u044F\u049B\u0442\u0430\u043B\u0443\u044B.\n\n\u0411\u0430\u0441 \u0442\u0430\u0440\u0442\u0443 \u04AF\u0448\u0456\u043D /cancel \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437.", "\u041D\u0430\u043F\u0438\u0448\u0438, \u043E \u0447\u0451\u043C \u043D\u0430\u043F\u043E\u043C\u043D\u0438\u0442\u044C.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430, \u0442\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440 \u0438\u043B\u0438 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u0435 \u0441\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0438.\n\n\u0414\u043B\u044F \u043E\u0442\u043C\u0435\u043D\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u044C /cancel.", "What should I remind you about?\n\nFor example: oil change, vehicle inspection, or insurance expiry.\n\nSend /cancel to cancel."],
        "\u041D\u0430 \u043A\u0430\u043A\u0443\u044E \u0434\u0430\u0442\u0443 \u043F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435?\n\n\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413. \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 25.12.2026.": ["\u0415\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448\u0442\u044B \u049B\u0430\u0439 \u043A\u04AF\u043D\u0433\u0435 \u049B\u043E\u044E \u043A\u0435\u0440\u0435\u043A?\n\n\u041A\u04AF\u043D\u0434\u0456 \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437. \u041C\u044B\u0441\u0430\u043B\u044B: 25.12.2026.", "\u041D\u0430 \u043A\u0430\u043A\u0443\u044E \u0434\u0430\u0442\u0443 \u043F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435?\n\n\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413. \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 25.12.2026.", "What date should the reminder be set for?\n\nEnter the date as DD.MM.YYYY. For example: 25.12.2026."],
        "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 22.12.2026.": ["\u0428\u044B\u0493\u044B\u043D \u043A\u04AF\u043D\u0456\u043D \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437.\n\n\u041C\u044B\u0441\u0430\u043B\u044B: 22.12.2026.", "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 22.12.2026.", "Enter the expense date as DD.MM.YYYY.\n\nFor example: 22.12.2026."],
        "\u0423\u043A\u0430\u0436\u0438 \u0441\u0443\u043C\u043C\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0442\u0435\u043D\u0433\u0435 \u0446\u0438\u0444\u0440\u0430\u043C\u0438.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 15000.": ["\u0428\u044B\u0493\u044B\u043D \u0441\u043E\u043C\u0430\u0441\u044B\u043D \u0442\u0435\u04A3\u0433\u0435\u043C\u0435\u043D \u0446\u0438\u0444\u0440\u043C\u0435\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.\n\n\u041C\u044B\u0441\u0430\u043B\u044B: 15000.", "\u0423\u043A\u0430\u0436\u0438 \u0441\u0443\u043C\u043C\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0442\u0435\u043D\u0433\u0435 \u0446\u0438\u0444\u0440\u0430\u043C\u0438.\n\n\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 15000.", "Enter the expense amount in tenge using digits.\n\nFor example: 15000."],
        "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439? \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 40 \u043B\u0438\u0442\u0440\u043E\u0432, \u0410\u0418-92.\n\n\u0415\u0441\u043B\u0438 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u044F \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.": ["\u0422\u04AF\u0441\u0456\u043D\u0456\u043A\u0442\u0435\u043C\u0435 \u049B\u043E\u0441\u0443 \u043A\u0435\u0440\u0435\u043A \u043F\u0435? \u041C\u044B\u0441\u0430\u043B\u044B: 40 \u043B\u0438\u0442\u0440, \u0410\u0418-92.\n\n\u0422\u04AF\u0441\u0456\u043D\u0456\u043A\u0442\u0435\u043C\u0435 \u0431\u043E\u043B\u043C\u0430\u0441\u0430, \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439? \u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440: 40 \u043B\u0438\u0442\u0440\u043E\u0432, \u0410\u0418-92.\n\n\u0415\u0441\u043B\u0438 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u044F \u043D\u0435\u0442, \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043D\u0435\u0442\xBB.", "Add a comment? For example: 40 litres, AI-92.\n\nIf there is no comment, type \u201Cno\u201D."],
        "\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0435\u0451 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435. \u041C\u043E\u0436\u043D\u043E \u0442\u0430\u043A\u0436\u0435 \u043D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.": ["\u0421\u0430\u043D\u0430\u0442\u0442\u044B \u0431\u0430\u0442\u044B\u0440\u043C\u0430\u043C\u0435\u043D \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437 \u043D\u0435\u043C\u0435\u0441\u0435 \u0430\u0442\u0430\u0443\u044B\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437. \u0421\u043E\u043D\u0434\u0430\u0439-\u0430\u049B \xAB\u049B\u0430\u043B\u0434\u044B\u0440\u0443\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u0443\u0493\u0430 \u0431\u043E\u043B\u0430\u0434\u044B.", "\u0412\u044B\u0431\u0435\u0440\u0438 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0435\u0451 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435. \u041C\u043E\u0436\u043D\u043E \u0442\u0430\u043A\u0436\u0435 \u043D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.", "Choose a category using a button or type its name. You can also type \u201Ckeep\u201D."],
        "\u0423\u043A\u0430\u0436\u0438 \u043D\u043E\u0432\u0443\u044E \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.": ["\u0416\u0430\u04A3\u0430 \u043A\u04AF\u043D\u0434\u0456 \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437 \u043D\u0435\u043C\u0435\u0441\u0435 \xAB\u049B\u0430\u043B\u0434\u044B\u0440\u0443\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0423\u043A\u0430\u0436\u0438 \u043D\u043E\u0432\u0443\u044E \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.", "Enter the new date as DD.MM.YYYY or type \u201Ckeep\u201D."],
        "\u0423\u043A\u0430\u0436\u0438 \u043D\u043E\u0432\u0443\u044E \u0441\u0443\u043C\u043C\u0443 \u0432 \u0442\u0435\u043D\u0433\u0435 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.": ["\u0416\u0430\u04A3\u0430 \u0441\u043E\u043C\u0430\u043D\u044B \u0442\u0435\u04A3\u0433\u0435\u043C\u0435\u043D \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437 \u043D\u0435\u043C\u0435\u0441\u0435 \xAB\u049B\u0430\u043B\u0434\u044B\u0440\u0443\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0423\u043A\u0430\u0436\u0438 \u043D\u043E\u0432\u0443\u044E \u0441\u0443\u043C\u043C\u0443 \u0432 \u0442\u0435\u043D\u0433\u0435 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.", "Enter the new amount in tenge or type \u201Ckeep\u201D."],
        "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043D\u043E\u0432\u044B\u0439 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439? \u041D\u0430\u043F\u0438\u0448\u0438 \u0435\u0433\u043E, \xAB\u043D\u0435\u0442\xBB \u0447\u0442\u043E\u0431\u044B \u043E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0438\u043B\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u0440\u0435\u0436\u043D\u0438\u0439.": ["\u0416\u0430\u04A3\u0430 \u0442\u04AF\u0441\u0456\u043D\u0456\u043A\u0442\u0435\u043C\u0435 \u049B\u043E\u0441\u0443 \u043A\u0435\u0440\u0435\u043A \u043F\u0435? \u041E\u043D\u044B \u0436\u0430\u0437\u044B\u04A3\u044B\u0437, \u04E9\u0448\u0456\u0440\u0443 \u04AF\u0448\u0456\u043D \xAB\u0436\u043E\u049B\xBB, \u0430\u043B \u0431\u04B1\u0440\u044B\u043D\u0493\u044B\u0441\u044B\u043D \u0441\u0430\u049B\u0442\u0430\u0443 \u04AF\u0448\u0456\u043D \xAB\u049B\u0430\u043B\u0434\u044B\u0440\u0443\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043D\u043E\u0432\u044B\u0439 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439? \u041D\u0430\u043F\u0438\u0448\u0438 \u0435\u0433\u043E, \xAB\u043D\u0435\u0442\xBB \u0447\u0442\u043E\u0431\u044B \u043E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0438\u043B\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u0440\u0435\u0436\u043D\u0438\u0439.", "Add a new comment? Enter it, type \u201Cno\u201D to clear it, or \u201Ckeep\u201D to retain the previous one."],
        "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.": ["\u0428\u044B\u0493\u044B\u043D \u043A\u04AF\u043D\u0456\u043D \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437.", "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0440\u0430\u0441\u0445\u043E\u0434\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.", "Enter the expense date as DD.MM.YYYY."],
        "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.": ["\u041A\u04AF\u043D\u0434\u0456 \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437 \u043D\u0435\u043C\u0435\u0441\u0435 \xAB\u049B\u0430\u043B\u0434\u044B\u0440\u0443\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413 \u0438\u043B\u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.", "Enter the date as DD.MM.YYYY or type \u201Ckeep\u201D."],
        "\u0421\u0443\u043C\u043C\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F. \u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0443\u043C\u043C\u0443 \u0438\u043B\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.": ["\u0421\u043E\u043C\u0430 \u043D\u04E9\u043B\u0434\u0435\u043D \u04AF\u043B\u043A\u0435\u043D \u0431\u043E\u043B\u0443\u044B \u043A\u0435\u0440\u0435\u043A. \u0421\u043E\u043C\u0430\u043D\u044B \u0436\u0430\u0437\u044B\u04A3\u044B\u0437 \u043D\u0435\u043C\u0435\u0441\u0435 \xAB\u049B\u0430\u043B\u0434\u044B\u0440\u0443\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0421\u0443\u043C\u043C\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F. \u041D\u0430\u043F\u0438\u0448\u0438 \u0441\u0443\u043C\u043C\u0443 \u0438\u043B\u0438 \xAB\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C\xBB.", "The amount must be greater than zero. Enter the amount or type \u201Ckeep\u201D."],
        "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C: \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u043E\u043D\u0430 \u0443\u0436\u0435 \u0443\u0434\u0430\u043B\u0435\u043D\u0430.": ["\u0416\u0430\u0437\u0431\u0430\u043D\u044B \u0436\u0430\u04A3\u0430\u0440\u0442\u0443 \u043C\u04AF\u043C\u043A\u0456\u043D \u0431\u043E\u043B\u043C\u0430\u0434\u044B: \u043E\u043B \u0436\u043E\u0439\u044B\u043B\u0493\u0430\u043D \u0431\u043E\u043B\u0443\u044B \u043C\u04AF\u043C\u043A\u0456\u043D.", "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C: \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u043E\u043D\u0430 \u0443\u0436\u0435 \u0443\u0434\u0430\u043B\u0435\u043D\u0430.", "Could not update the entry: it may have been deleted."],
        "\u042D\u0442\u0430 \u0437\u0430\u043F\u0438\u0441\u044C \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u041E\u0442\u043A\u0440\u043E\u0439 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430\u043D\u043E\u0432\u043E.": ["\u0411\u04B1\u043B \u0436\u0430\u0437\u0431\u0430 \u0435\u043D\u0434\u0456 \u049B\u043E\u043B\u0436\u0435\u0442\u0456\u043C\u0441\u0456\u0437. \u0428\u044B\u0493\u044B\u043D\u0434\u0430\u0440\u0434\u044B \u0436\u043E\u044E \u0431\u04E9\u043B\u0456\u043C\u0456\u043D \u049B\u0430\u0439\u0442\u0430 \u0430\u0448\u044B\u04A3\u044B\u0437.", "\u042D\u0442\u0430 \u0437\u0430\u043F\u0438\u0441\u044C \u0443\u0436\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u041E\u0442\u043A\u0440\u043E\u0439 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0437\u0430\u043D\u043E\u0432\u043E.", "This entry is no longer available. Open expense deletion again."],
        "\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E. \u0417\u0430\u043F\u0438\u0441\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430.": ["\u0416\u043E\u044E \u0442\u043E\u049B\u0442\u0430\u0442\u044B\u043B\u0434\u044B. \u0416\u0430\u0437\u0431\u0430 \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B.", "\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E. \u0417\u0430\u043F\u0438\u0441\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430.", "Deletion cancelled. Entry saved."],
        "\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E: \u0434\u043B\u044F \u0431\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u0438 \u043D\u0443\u0436\u043D\u043E \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C \xAB\u0434\u0430\xBB \u0438\u043B\u0438 \xAB\u043D\u0435\u0442\xBB.": ["\u0416\u043E\u044E \u0442\u043E\u049B\u0442\u0430\u0442\u044B\u043B\u0434\u044B: \u049B\u0430\u0443\u0456\u043F\u0441\u0456\u0437\u0434\u0456\u043A \u04AF\u0448\u0456\u043D \xAB\u0438\u04D9\xBB \u043D\u0435\u043C\u0435\u0441\u0435 \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0443\u0430\u043F \u0431\u0435\u0440\u0456\u04A3\u0456\u0437.", "\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E: \u0434\u043B\u044F \u0431\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u0438 \u043D\u0443\u0436\u043D\u043E \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C \xAB\u0434\u0430\xBB \u0438\u043B\u0438 \xAB\u043D\u0435\u0442\xBB.", "Deletion cancelled: for safety, reply \u201Cyes\u201D or \u201Cno\u201D."],
        "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.\n\n\u0415\u0441\u043B\u0438 \u0443 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430 \u043D\u0435\u0442 \u0441\u0440\u043E\u043A\u0430 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F (\u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \u0442\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442), \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430\xBB.": ["\u049A\u04B1\u0436\u0430\u0442\u0442\u044B\u04A3 \u0436\u0430\u0440\u0430\u043C\u0434\u044B\u043B\u044B\u049B \u043C\u0435\u0440\u0437\u0456\u043C\u0456\u043D\u0456\u04A3 \u0430\u044F\u049B\u0442\u0430\u043B\u0443 \u043A\u04AF\u043D\u0456\u043D \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437.\n\n\u0415\u0433\u0435\u0440 \u049B\u04B1\u0436\u0430\u0442\u0442\u044B\u04A3 \u0430\u044F\u049B\u0442\u0430\u043B\u0443 \u043C\u0435\u0440\u0437\u0456\u043C\u0456 \u0431\u043E\u043B\u043C\u0430\u0441\u0430 (\u043C\u044B\u0441\u0430\u043B\u044B, \u043A\u04E9\u043B\u0456\u043A \u0442\u0456\u0440\u043A\u0435\u0443 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456), \xAB\u043C\u0435\u0440\u0437\u0456\u043C\u0441\u0456\u0437\xBB \u0434\u0435\u043F \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.\n\n\u0415\u0441\u043B\u0438 \u0443 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430 \u043D\u0435\u0442 \u0441\u0440\u043E\u043A\u0430 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F (\u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \u0442\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442), \u043D\u0430\u043F\u0438\u0448\u0438 \xAB\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430\xBB.", "Enter the document expiry date as DD.MM.YYYY.\n\nIf the document has no expiry date (for example, vehicle registration), type \u201Cno expiry\u201D."],
        "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 21.12.2026.": ["\u041A\u04AF\u043D\u0434\u0456 \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u04A3\u0456\u0437, \u043C\u044B\u0441\u0430\u043B\u044B: 21.12.2026.", "\u0423\u043A\u0430\u0436\u0438 \u0434\u0430\u0442\u0443 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 21.12.2026.", "Enter the date as DD.MM.YYYY, for example 21.12.2026."],
        "\u0422\u0430\u043A\u043E\u0439 \u0434\u0430\u0442\u044B \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0434\u0430\u0442\u0443 \u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0435\u0451 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.": ["\u041C\u04B1\u043D\u0434\u0430\u0439 \u043A\u04AF\u043D \u0436\u043E\u049B. \u041A\u04AF\u043D\u0434\u0456 \u0442\u0435\u043A\u0441\u0435\u0440\u0456\u043F, \u041A\u041A.\u0410\u0410.\u0416\u0416\u0416\u0416 \u0444\u043E\u0440\u043C\u0430\u0442\u044B\u043D\u0434\u0430 \u049B\u0430\u0439\u0442\u0430 \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "\u0422\u0430\u043A\u043E\u0439 \u0434\u0430\u0442\u044B \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0434\u0430\u0442\u0443 \u0438 \u043D\u0430\u043F\u0438\u0448\u0438 \u0435\u0451 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 \u0414\u0414.\u041C\u041C.\u0413\u0413\u0413\u0413.", "That date does not exist. Check it and enter it again as DD.MM.YYYY."]
      };
      const workflowTranslation = workflowTranslations[reply];
      if (workflowTranslation) reply = workflowTranslation[locale === "kk" ? 0 : locale === "en" ? 2 : 1];
      const dynamicLabels = [
        ["\u041D\u0430\u043F\u0438\u0448\u0438 \u043D\u043E\u043C\u0435\u0440 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.", "\u041A\u04E9\u043B\u0456\u043A\u0442\u0456\u04A3 \u043D\u04E9\u043C\u0456\u0440\u0456\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "Enter the vehicle number."],
        ["\u0427\u0442\u043E\u0431\u044B \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0434\u0430\u043D\u043D\u044B\u0435, \u043D\u0430\u0436\u043C\u0438 \xAB\u270F\uFE0F \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\xBB.", "\u0414\u0435\u0440\u0435\u043A\u0442\u0435\u0440\u0434\u0456 \u04E9\u0437\u0433\u0435\u0440\u0442\u0443 \u04AF\u0448\u0456\u043D \xAB\u270F\uFE0F \u041A\u04E9\u043B\u0456\u043A\u0442\u0456 \u04E9\u0437\u0433\u0435\u0440\u0442\u0443\xBB \u0442\u04AF\u0439\u043C\u0435\u0441\u0456\u043D \u0431\u0430\u0441\u044B\u04A3\u044B\u0437.", "To edit the details, tap \u201C\u270F\uFE0F Edit vehicle\u201D."],
        ["\u0423 \u0442\u0435\u0431\u044F \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u0435\u0439. \u041D\u0430\u0436\u043C\u0438 \xAB\u2795 \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\xBB.", "\u04D8\u0437\u0456\u0440\u0433\u0435 \u043A\u04E9\u043B\u0456\u0433\u0456\u04A3\u0456\u0437 \u0436\u043E\u049B. \xAB\u2795 \u041A\u04E9\u043B\u0456\u043A \u049B\u043E\u0441\u0443\xBB \u0442\u04AF\u0439\u043C\u0435\u0441\u0456\u043D \u0431\u0430\u0441\u044B\u04A3\u044B\u0437.", "You do not have any vehicles yet. Tap \u201C\u2795 Add vehicle\u201D."],
        ["\u2014 \u0441\u0435\u0439\u0447\u0430\u0441 \u0432\u044B\u0431\u0440\u0430\u043D", "\u2014 \u049B\u0430\u0437\u0456\u0440 \u0442\u0430\u04A3\u0434\u0430\u043B\u0493\u0430\u043D", "\u2014 currently selected"],
        ["\u0411\u0435\u0437 \u043C\u0430\u0440\u043A\u0438", "\u041C\u0430\u0440\u043A\u0430\u0441\u044B \u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u043B\u043C\u0435\u0433\u0435\u043D", "No make"],
        ["\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433: ", "\u0410\u0493\u044B\u043C\u0434\u0430\u0493\u044B \u0436\u04AF\u0440\u0456\u0441: ", "Current mileage: "],
        ["\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430: ", "\u041C\u0430\u0439 \u0441\u043E\u04A3\u0493\u044B \u0440\u0435\u0442 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u044B\u043B\u0493\u0430\u043D \u0436\u04AF\u0440\u0456\u0441: ", "Last oil change: "],
        ["\u0418\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0437\u0430\u043C\u0435\u043D\u044B: ", "\u0410\u0443\u044B\u0441\u0442\u044B\u0440\u0443 \u0430\u0440\u0430\u043B\u044B\u0493\u044B: ", "Change interval: "],
        ["\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0437\u0430\u043C\u0435\u043D\u0430: ", "\u041A\u0435\u043B\u0435\u0441\u0456 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443: ", "Next change: "],
        ["\u041F\u0440\u0435\u0434\u0443\u043F\u0440\u0435\u0436\u0434\u0435\u043D\u0438\u0435 \u0437\u0430 500 \u043A\u043C: ", "500 \u043A\u043C \u049B\u0430\u043B\u0493\u0430\u043D\u0434\u0430 \u0435\u0441\u043A\u0435\u0440\u0442\u0443: ", "Warning at 500 km before: "],
        ["\u041E\u0442\u043F\u0440\u0430\u0432\u044C \u0446\u0438\u0444\u0440\u0443 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F:", "\u04D8\u0440\u0435\u043A\u0435\u0442 \u043D\u04E9\u043C\u0456\u0440\u0456\u043D \u0436\u0456\u0431\u0435\u0440\u0456\u04A3\u0456\u0437:", "Send the action number:"],
        ["\u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433", "\u0430\u0493\u044B\u043C\u0434\u0430\u0493\u044B \u0436\u04AF\u0440\u0456\u0441\u0442\u0456 \u04E9\u0437\u0433\u0435\u0440\u0442\u0443", "change current mileage"],
        ["\u0443\u043A\u0430\u0437\u0430\u0442\u044C \u043F\u0440\u043E\u0431\u0435\u0433 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0439 \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430", "\u043C\u0430\u0439 \u0441\u043E\u04A3\u0493\u044B \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u044B\u043B\u0493\u0430\u043D \u043A\u0435\u0437\u0434\u0435\u0433\u0456 \u0436\u04AF\u0440\u0456\u0441\u0442\u0456 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443", "set mileage at last oil change"],
        ["\u0437\u0430\u0434\u0430\u0442\u044C \u0438\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430", "\u043C\u0430\u0439 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443 \u0430\u0440\u0430\u043B\u044B\u0493\u044B\u043D \u043E\u0440\u043D\u0430\u0442\u0443", "set oil change interval"],
        ["\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F: ", "\u0421\u0430\u043D\u0430\u0442: ", "Category: "],
        ["\u0414\u0430\u0442\u0430: ", "\u041A\u04AF\u043D\u0456: ", "Date: "],
        ["\u0421\u0443\u043C\u043C\u0430: ", "\u0421\u043E\u043C\u0430: ", "Amount: "],
        ["\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439: ", "\u0422\u04AF\u0441\u0456\u043D\u0456\u043A\u0442\u0435\u043C\u0435: ", "Comment: "],
        ["\u041F\u0440\u0438\u043C\u0435\u0447\u0430\u043D\u0438\u0435: ", "\u0415\u0441\u043A\u0435\u0440\u0442\u043F\u0435: ", "Note: "],
        ["\u0412\u0441\u0435\u0433\u043E: ", "\u0411\u0430\u0440\u043B\u044B\u0493\u044B: ", "Total: "],
        ["\u0421\u043E\u0431\u044B\u0442\u0438\u0435: ", "\u041E\u049B\u0438\u0493\u0430: ", "Event: "],
        ["\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442: ", "\u049A\u04B1\u0436\u0430\u0442: ", "Document: "],
        ["\u0421\u0440\u043E\u043A \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F: ", "\u0416\u0430\u0440\u0430\u043C\u0434\u044B\u043B\u044B\u049B \u043C\u0435\u0440\u0437\u0456\u043C\u0456: ", "Expiry date: "],
        ["\u041F\u0440\u043E\u0431\u0435\u0433: ", "\u0416\u04AF\u0440\u0456\u0441: ", "Mileage: "],
        ["\u0421\u0442\u043E\u0438\u043C\u043E\u0441\u0442\u044C: ", "\u049A\u04B1\u043D\u044B: ", "Cost: "],
        ["\u041C\u0430\u0440\u043A\u0430: ", "\u041C\u0430\u0440\u043A\u0430\u0441\u044B: ", "Make: "],
        ["\u041C\u043E\u0434\u0435\u043B\u044C: ", "\u041C\u043E\u0434\u0435\u043B\u0456: ", "Model: "],
        ["\u0413\u043E\u0434 \u0432\u044B\u043F\u0443\u0441\u043A\u0430: ", "\u0428\u044B\u049B\u049B\u0430\u043D \u0436\u044B\u043B\u044B: ", "Year: "],
        ["\u0414\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044C: ", "\u049A\u043E\u0437\u0493\u0430\u043B\u0442\u049B\u044B\u0448: ", "Engine: "],
        ["\u041E\u0431\u044A\u0451\u043C \u0434\u0432\u0438\u0433\u0430\u0442\u0435\u043B\u044F: ", "\u049A\u043E\u0437\u0493\u0430\u043B\u0442\u049B\u044B\u0448 \u043A\u04E9\u043B\u0435\u043C\u0456: ", "Engine size: "],
        ["\u0413\u043E\u0442\u043E\u0432\u043E! \u{1F699} \u0410\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D.", "\u0414\u0430\u0439\u044B\u043D! \u{1F699} \u041A\u04E9\u043B\u0456\u043A \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B.", "Done! \u{1F699} Vehicle saved."],
        ["\u2705 \u0420\u0430\u0441\u0445\u043E\u0434 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D!", "\u2705 \u0428\u044B\u0493\u044B\u043D \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B!", "\u2705 Expense saved!"],
        ["\u2705 \u0420\u0430\u0441\u0445\u043E\u0434 \u043E\u0431\u043D\u043E\u0432\u043B\u0451\u043D!", "\u2705 \u0428\u044B\u0493\u044B\u043D \u0436\u0430\u04A3\u0430\u0440\u0442\u044B\u043B\u0434\u044B!", "\u2705 Expense updated!"],
        ["\u2705 \u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D!", "\u2705 \u049A\u04B1\u0436\u0430\u0442 \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B!", "\u2705 Document saved!"],
        ["\u2705 \u041D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u043E!", "\u2705 \u0415\u0441\u043A\u0435 \u0441\u0430\u043B\u0493\u044B\u0448 \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B!", "\u2705 Reminder saved!"],
        ["\u2705 \u0417\u0430\u043F\u0438\u0441\u044C \u043E\u0431 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430!", "\u2705 \u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u0436\u0430\u0437\u0431\u0430\u0441\u044B \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B!", "\u2705 Maintenance entry saved!"],
        ["\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u044D\u0442\u0443 \u0437\u0430\u043F\u0438\u0441\u044C?", "\u0411\u04B1\u043B \u0436\u0430\u0437\u0431\u0430\u043D\u044B \u0436\u043E\u044F\u0441\u044B\u0437 \u0431\u0430?", "Delete this entry?"],
        ["\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E. \u0417\u0430\u043F\u0438\u0441\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430.", "\u0416\u043E\u044E \u0442\u043E\u049B\u0442\u0430\u0442\u044B\u043B\u0434\u044B. \u0416\u0430\u0437\u0431\u0430 \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B.", "Deletion cancelled. Entry saved."],
        ["\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435 \u043E\u0442\u043C\u0435\u043D\u0435\u043D\u043E: \u0434\u043B\u044F \u0431\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u0438 \u043D\u0443\u0436\u043D\u043E \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C \xAB\u0434\u0430\xBB \u0438\u043B\u0438 \xAB\u043D\u0435\u0442\xBB.", "\u0416\u043E\u044E \u0442\u043E\u049B\u0442\u0430\u0442\u044B\u043B\u0434\u044B: \u049B\u0430\u0443\u0456\u043F\u0441\u0456\u0437\u0434\u0456\u043A \u04AF\u0448\u0456\u043D \xAB\u0438\u04D9\xBB \u043D\u0435\u043C\u0435\u0441\u0435 \xAB\u0436\u043E\u049B\xBB \u0434\u0435\u043F \u0436\u0430\u0443\u0430\u043F \u0431\u0435\u0440\u0456\u04A3\u0456\u0437.", "Deletion cancelled: for safety, reply \u201Cyes\u201D or \u201Cno\u201D."],
        ["\u041C\u0430\u0441\u043B\u0430", "\u041C\u0430\u0439\u043B\u0430\u0440", "Oils"],
        ["\u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E", "\u26FD \u0416\u0430\u043D\u0430\u0440\u043C\u0430\u0439", "\u26FD Fuel"],
        ["\u{1F527} \u0420\u0435\u043C\u043E\u043D\u0442", "\u{1F527} \u0416\u04E9\u043D\u0434\u0435\u0443", "\u{1F527} Repair"],
        ["\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438", "\u{1F529} \u049A\u043E\u0441\u0430\u043B\u049B\u044B \u0431\u04E9\u043B\u0448\u0435\u043A\u0442\u0435\u0440", "\u{1F529} Spare parts"],
        ["\u{1F4E6} \u0414\u0440\u0443\u0433\u043E\u0435", "\u{1F4E6} \u0411\u0430\u0441\u049B\u0430", "\u{1F4E6} Other"],
        ["\u{1F6E1}\uFE0F \u0421\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0430", "\u{1F6E1}\uFE0F \u0421\u0430\u049B\u0442\u0430\u043D\u0434\u044B\u0440\u0443", "\u{1F6E1}\uFE0F Insurance"],
        ["\u{1F50D} \u0422\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440", "\u{1F50D} \u0422\u0435\u0445\u043D\u0438\u043A\u0430\u043B\u044B\u049B \u0431\u0430\u0439\u049B\u0430\u0443", "\u{1F50D} Inspection"],
        ["\u{1F4C4} \u0422\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F", "\u{1F4C4} \u041A\u04E9\u043B\u0456\u043A \u0442\u0456\u0440\u043A\u0435\u0443 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1F4C4} Vehicle registration"],
        ["\u{1FAAA} \u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u0435", "\u{1FAAA} \u0416\u04AF\u0440\u0433\u0456\u0437\u0443\u0448\u0456 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1FAAA} Driver\u2019s license"],
        ["\u{1F4CF} \u041F\u0440\u043E\u0431\u0435\u0433 \u2014 ", "\u{1F4CF} \u0416\u04AF\u0440\u0456\u0441 \u2014 ", "\u{1F4CF} Mileage \u2014 "],
        ["\u{1F504} \u0412\u044B\u0431\u0435\u0440\u0438 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0441\u0434\u0435\u043B\u0430\u0442\u044C \u0430\u043A\u0442\u0438\u0432\u043D\u044B\u043C:", "\u{1F504} \u0411\u0435\u043B\u0441\u0435\u043D\u0434\u0456 \u0435\u0442\u043A\u0456\u04A3\u0456\u0437 \u043A\u0435\u043B\u0435\u0442\u0456\u043D \u043A\u04E9\u043B\u0456\u043A\u0442\u0456 \u0442\u0430\u04A3\u0434\u0430\u04A3\u044B\u0437:", "\u{1F504} Choose the vehicle to make active:"],
        ["\u{1F697} \u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C:", "\u{1F697} \u0411\u0435\u043B\u0441\u0435\u043D\u0434\u0456 \u043A\u04E9\u043B\u0456\u043A:", "\u{1F697} Active vehicle:"],
        ["\u0413\u043E\u0434: ", "\u0428\u044B\u049B\u049B\u0430\u043D \u0436\u044B\u043B\u044B: ", "Year: "],
        ["\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433 \u043E\u0431\u043D\u043E\u0432\u043B\u0451\u043D: ", "\u0410\u0493\u044B\u043C\u0434\u0430\u0493\u044B \u0436\u04AF\u0440\u0456\u0441 \u0436\u0430\u04A3\u0430\u0440\u0442\u044B\u043B\u0434\u044B: ", "Current mileage updated: "],
        ["\u041F\u0440\u043E\u0431\u0435\u0433 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0439 \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D: ", "\u041C\u0430\u0439 \u0441\u043E\u04A3\u0493\u044B \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u044B\u043B\u0493\u0430\u043D \u0436\u04AF\u0440\u0456\u0441 \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B: ", "Last oil change mileage saved: "],
        ["\u0418\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0437\u0430\u043C\u0435\u043D\u044B \u043C\u0430\u0441\u043B\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D: ", "\u041C\u0430\u0439 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443 \u0430\u0440\u0430\u043B\u044B\u0493\u044B \u0441\u0430\u049B\u0442\u0430\u043B\u0434\u044B: ", "Oil change interval saved: "],
        ["\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0439 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u0438\u0437\u043C\u0435\u043D\u0451\u043D:", "\u0411\u0435\u043B\u0441\u0435\u043D\u0434\u0456 \u043A\u04E9\u043B\u0456\u043A \u04E9\u0437\u0433\u0435\u0440\u0442\u0456\u043B\u0434\u0456:", "Active vehicle changed:"],
        ["\u0412\u044B\u0431\u0440\u0430\u043D\u0430 \u0437\u0430\u043F\u0438\u0441\u044C: ", "\u0422\u0430\u04A3\u0434\u0430\u043B\u0493\u0430\u043D \u0436\u0430\u0437\u0431\u0430: ", "Selected entry: "],
        ["\u0417\u0430\u043F\u0438\u0441\u0430\u043B \u043C\u0430\u0440\u043A\u0443: ", "\u041C\u0430\u0440\u043A\u0430\u0441\u044B \u0436\u0430\u0437\u044B\u043B\u0434\u044B: ", "Make recorded: "],
        ["\u0422\u0435\u043F\u0435\u0440\u044C \u043D\u0430\u043F\u0438\u0448\u0438 \u043C\u043E\u0434\u0435\u043B\u044C \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F.", "\u0415\u043D\u0434\u0456 \u043A\u04E9\u043B\u0456\u043A \u043C\u043E\u0434\u0435\u043B\u0456\u043D \u0436\u0430\u0437\u044B\u04A3\u044B\u0437.", "Now enter the vehicle model."]
      ];
      if (locale !== "ru") {
        const translated = /* @__PURE__ */ __name2((value) => locale === "kk" ? value[0] : value[1], "translated");
        const categoryNames = {
          "\u26FD \u0422\u043E\u043F\u043B\u0438\u0432\u043E": ["\u26FD \u0416\u0430\u043D\u0430\u0440\u043C\u0430\u0439", "\u26FD Fuel"],
          "\u{1F527} \u0420\u0435\u043C\u043E\u043D\u0442": ["\u{1F527} \u0416\u04E9\u043D\u0434\u0435\u0443", "\u{1F527} Repair"],
          "\u{1F529} \u0417\u0430\u043F\u0447\u0430\u0441\u0442\u0438": ["\u{1F529} \u049A\u043E\u0441\u0430\u043B\u049B\u044B \u0431\u04E9\u043B\u0448\u0435\u043A\u0442\u0435\u0440", "\u{1F529} Spare parts"],
          "\u{1F4E6} \u0414\u0440\u0443\u0433\u043E\u0435": ["\u{1F4E6} \u0411\u0430\u0441\u049B\u0430", "\u{1F4E6} Other"]
        };
        const documentNames = {
          "\u{1F6E1}\uFE0F \u0421\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0430": ["\u{1F6E1}\uFE0F \u0421\u0430\u049B\u0442\u0430\u043D\u0434\u044B\u0440\u0443", "\u{1F6E1}\uFE0F Insurance"],
          "\u{1F50D} \u0422\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440": ["\u{1F50D} \u0422\u0435\u0445\u043D\u0438\u043A\u0430\u043B\u044B\u049B \u0431\u0430\u0439\u049B\u0430\u0443", "\u{1F50D} Inspection"],
          "\u{1F4C4} \u0422\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F": ["\u{1F4C4} \u041A\u04E9\u043B\u0456\u043A \u0442\u0456\u0440\u043A\u0435\u0443 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1F4C4} Vehicle registration"],
          "\u{1FAAA} \u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u0435": ["\u{1FAAA} \u0416\u04AF\u0440\u0433\u0456\u0437\u0443\u0448\u0456 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1FAAA} Driver's license"]
        };
        const categoryPrefix = locale === "kk" ? "\u0421\u0430\u043D\u0430\u0442: " : "Category: ";
        const documentPrefix = locale === "kk" ? "\u049A\u04B1\u0436\u0430\u0442: " : "Document: ";
        const expiryPrefix = locale === "kk" ? "\u0416\u0430\u0440\u0430\u043C\u0434\u044B\u043B\u044B\u049B \u043C\u0435\u0440\u0437\u0456\u043C\u0456: " : "Expiry date: ";
        const statusValues = {
          "\u043D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D": locale === "kk" ? "\u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u043B\u043C\u0435\u0433\u0435\u043D" : "not set",
          "\u043D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D\u0430": locale === "kk" ? "\u043A\u04E9\u0440\u0441\u0435\u0442\u0456\u043B\u043C\u0435\u0433\u0435\u043D" : "not set",
          "\u043D\u0435 \u0437\u0430\u0434\u0430\u043D": locale === "kk" ? "\u043E\u0440\u043D\u0430\u0442\u044B\u043B\u043C\u0430\u0493\u0430\u043D" : "not set",
          "\u043D\u0435 \u0440\u0430\u0441\u0441\u0447\u0438\u0442\u0430\u043D\u0430": locale === "kk" ? "\u0435\u0441\u0435\u043F\u0442\u0435\u043B\u043C\u0435\u0433\u0435\u043D" : "not calculated",
          "\u043D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u043E": locale === "kk" ? "\u0431\u0435\u043B\u0433\u0456\u0441\u0456\u0437" : "unknown",
          "\u0431\u0435\u0437 \u0441\u0440\u043E\u043A\u0430": locale === "kk" ? "\u043C\u0435\u0440\u0437\u0456\u043C\u0441\u0456\u0437" : "no expiry"
        };
        reply = reply.split("\n").map((line) => {
          if (line === "\u{1F4D6} \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u044F:") {
            line = locale === "kk" ? "\u{1F4D6} \u049A\u044B\u0437\u043C\u0435\u0442 \u043A\u04E9\u0440\u0441\u0435\u0442\u0443 \u0442\u0430\u0440\u0438\u0445\u044B:" : "\u{1F4D6} Maintenance history:";
          }
          const singleVehiclePrefix = "\u0423 \u0442\u0435\u0431\u044F \u043F\u043E\u043A\u0430 \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u0434\u0438\u043D \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C \u2014 ";
          if (line.startsWith(singleVehiclePrefix)) {
            line = (locale === "kk" ? "\u0421\u0456\u0437\u0434\u0435 \u04D9\u0437\u0456\u0440\u0433\u0435 \u0431\u0456\u0440 \u0493\u0430\u043D\u0430 \u043A\u04E9\u043B\u0456\u043A \u0431\u0430\u0440 \u2014 " : "You only have one vehicle so far \u2014 ") + line.slice(singleVehiclePrefix.length);
          }
          for (const [ru, kk, en] of dynamicLabels) {
            const target = locale === "kk" ? kk : en;
            if (ru.endsWith(": ") && line.startsWith(ru)) {
              line = target + line.slice(ru.length);
            } else if (line === ru) {
              line = target;
            }
          }
          if (line.startsWith("\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F: ") || line.startsWith(categoryPrefix)) {
            const value = line.slice(line.indexOf(": ") + 2);
            if (categoryNames[value]) line = categoryPrefix + translated(categoryNames[value]);
          }
          if (line.startsWith("\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442: ") || line.startsWith(documentPrefix)) {
            const value = line.slice(line.indexOf(": ") + 2);
            if (documentNames[value]) line = documentPrefix + translated(documentNames[value]);
          }
          if (line.startsWith("\u0421\u0440\u043E\u043A \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F: ") || line.startsWith(expiryPrefix)) {
            const value = line.slice(line.indexOf(": ") + 2);
            if (statusValues[value]) line = expiryPrefix + statusValues[value];
          }
          const fieldPrefixes = [
            "\u0410\u0493\u044B\u043C\u0434\u0430\u0493\u044B \u0436\u04AF\u0440\u0456\u0441: ",
            "Current mileage: ",
            "\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0440\u043E\u0431\u0435\u0433: ",
            "\u041C\u0430\u0439 \u0441\u043E\u04A3\u0493\u044B \u0440\u0435\u0442 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u044B\u043B\u0493\u0430\u043D \u0436\u04AF\u0440\u0456\u0441: ",
            "Last oil change: ",
            "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F \u0437\u0430\u043C\u0435\u043D\u0430 \u043C\u0430\u0441\u043B\u0430: ",
            "\u0410\u0443\u044B\u0441\u0442\u044B\u0440\u0443 \u0430\u0440\u0430\u043B\u044B\u0493\u044B: ",
            "Change interval: ",
            "\u0418\u043D\u0442\u0435\u0440\u0432\u0430\u043B \u0437\u0430\u043C\u0435\u043D\u044B: ",
            "\u041A\u0435\u043B\u0435\u0441\u0456 \u0430\u0443\u044B\u0441\u0442\u044B\u0440\u0443: ",
            "Next change: ",
            "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0437\u0430\u043C\u0435\u043D\u0430: ",
            "\u0416\u04AF\u0440\u0456\u0441: ",
            "Mileage: ",
            "\u041F\u0440\u043E\u0431\u0435\u0433: "
          ];
          for (const prefix of fieldPrefixes) {
            if (line.startsWith(prefix)) {
              const value = line.slice(prefix.length);
              if (statusValues[value]) line = prefix + statusValues[value];
              break;
            }
          }
          if (/^\d+\s*[.—-]\s*/.test(line)) {
            for (const [ru, kk, en] of dynamicLabels) {
              if (!ru.endsWith(": ") && line.includes(ru)) {
                line = line.replace(ru, locale === "kk" ? kk : en);
              }
            }
          }
          return line;
        }).join("\n");
      }
      if (updateId !== null) {
        await env.DB.prepare(
          "UPDATE processed_updates SET chat_id = ?, response_text = ?, response_markup = ? WHERE update_id = ?"
        ).bind(String(chatId), (replyPhoto ? "__TG_PHOTO__" + replyPhoto + "\n" : "") + (replyParseMode === "HTML" ? "__TG_HTML__\n" : "") + reply, JSON.stringify(keyboard), updateId).run();
      }
      updateHandled = true;
      await sendReply(reply, keyboard, replyParseMode, replyPhoto);
      await updatePinnedUserStats();
      return new Response("OK");
    } catch (error) {
      console.error("\u041E\u0448\u0438\u0431\u043A\u0430 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044C\u043D\u043E\u0433\u043E \u043F\u043E\u043C\u043E\u0449\u043D\u0438\u043A\u0430:", error);
      if (updateClaimed && !updateHandled && updateId !== null) {
        try {
          await env.DB.prepare(
            "DELETE FROM processed_updates WHERE update_id = ?"
          ).bind(updateId).run();
        } catch (cleanupError) {
          console.error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0441\u0432\u043E\u0431\u043E\u0434\u0438\u0442\u044C update_id:", cleanupError);
        }
      }
      return new Response("Error", { status: 500 });
    }
  },
  async scheduled(controller, env) {
    if (!env.BOT_TOKEN || !env.DB) {
      console.error("BOT_TOKEN \u0438\u043B\u0438 DB \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u044B \u0434\u043B\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0439.");
      return;
    }
    try {
      await env.DB.prepare(
        "DELETE FROM processed_updates WHERE processed_at < datetime('now', '-30 days')"
      ).run();
    } catch (error) {
      console.error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0441\u0442\u0430\u0440\u044B\u0435 processed_updates:", error);
    }
    const localDateParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Almaty",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date());
    const localDate = Object.fromEntries(localDateParts.map((part) => [part.type, part.value]));
    const today = localDate.year + "-" + localDate.month + "-" + localDate.day;
    const plusThree = new Date(Date.parse(today + "T00:00:00Z") + 3 * 864e5).toISOString().slice(0, 10);
    const plusFourteen = new Date(Date.parse(today + "T00:00:00Z") + 14 * 864e5).toISOString().slice(0, 10);
    const sendReminder = /* @__PURE__ */ __name2(async (item, message, flagColumn) => {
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
        throw new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435: " + (result.description || response.status));
      }
      await env.DB.prepare(
        "UPDATE reminders SET " + flagColumn + " = 1 WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
      ).bind(item.id, item.telegram_id, item.vehicle_id).run();
    }, "sendReminder");
    const sendDocumentNotice = /* @__PURE__ */ __name2(async (item, message, flagColumn) => {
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
        throw new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435 \u043E \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0435: " + (result.description || response.status));
      }
      await env.DB.prepare(
        "UPDATE documents SET " + flagColumn + " = 1 WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
      ).bind(item.id, item.telegram_id, item.vehicle_id).run();
    }, "sendDocumentNotice");
    const localizedDocumentName = /* @__PURE__ */ __name2((name, lang) => {
      const names = {
        "\u{1F6E1}\uFE0F \u0421\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0430": ["\u{1F6E1}\uFE0F \u0421\u0430\u049B\u0442\u0430\u043D\u0434\u044B\u0440\u0443", "\u{1F6E1}\uFE0F \u0421\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0430", "\u{1F6E1}\uFE0F Insurance"],
        "\u{1F50D} \u0422\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440": ["\u{1F50D} \u0422\u0435\u0445\u043D\u0438\u043A\u0430\u043B\u044B\u049B \u0431\u0430\u0439\u049B\u0430\u0443", "\u{1F50D} \u0422\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440", "\u{1F50D} Inspection"],
        "\u{1F4C4} \u0422\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F": ["\u{1F4C4} \u041A\u04E9\u043B\u0456\u043A \u0442\u0456\u0440\u043A\u0435\u0443 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1F4C4} \u0422\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F", "\u{1F4C4} Vehicle registration"],
        "\u{1FAAA} \u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u0435": ["\u{1FAAA} \u0416\u04AF\u0440\u0433\u0456\u0437\u0443\u0448\u0456 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1FAAA} \u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u0435", "\u{1FAAA} Driver's license"]
      };
      const values = names[name];
      return values ? values[lang === "kk" ? 0 : lang === "en" ? 2 : 1] : name;
    }, "localizedDocumentName");
    const documentsInFourteenDays = await env.DB.prepare(
      "SELECT d.id, d.telegram_id, d.vehicle_id, d.document_type, d.expiry_date, COALESCE(p.language, 'ru') AS language FROM documents d JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = d.telegram_id WHERE d.expiry_date = ? AND d.notified_14_days = 0"
    ).bind(plusFourteen).all();
    for (const item of documentsInFourteenDays.results || []) {
      try {
        const [year, month, day] = item.expiry_date.split("-");
        await sendDocumentNotice(
          item,
          (item.language === "kk" ? "🔔 Құжаттың жарамдылық мерзімі 14 күннен кейін аяқталады!" : item.language === "en" ? "🔔 This document expires in 14 days!" : "🔔 Через 14 дней закончится срок действия документа!") +
            "\n\n" + localizedDocumentName(item.document_type, item.language) +
            (item.language === "kk" ? "\nАяқталу күні: " : item.language === "en" ? "\nExpiry date: " : "\nДата окончания: ") + day + "." + month + "." + year +
            (item.language === "kk" ? "\n\nШығындарға алдын ала дайындалуды ұмытпаңыз." : item.language === "en" ? "\n\nThere is time to prepare for the renewal cost." : "\n\nЕсть время подготовиться к расходам на продление."),
          "notified_14_days"
        );
      } catch (error) {
        console.error("Ошибка отправки 14-дневного уведомления о документе:", error);
      }
    }
    const expiringDocuments = await env.DB.prepare(
      "SELECT d.id, d.telegram_id, d.vehicle_id, d.document_type, d.expiry_date, COALESCE(p.language, 'ru') AS language FROM documents d JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = d.telegram_id WHERE d.expiry_date = ? AND d.notified_before = 0"
    ).bind(plusThree).all();
    for (const item of expiringDocuments.results || []) {
      try {
        const [year, month, day] = item.expiry_date.split("-");
        await sendDocumentNotice(
          item,
          (item.language === "kk" ? "\u23F0 \u049A\u04B1\u0436\u0430\u0442\u0442\u044B\u04A3 \u049B\u043E\u043B\u0434\u0430\u043D\u044B\u043B\u0443 \u043C\u0435\u0440\u0437\u0456\u043C\u0456 3 \u043A\u04AF\u043D\u043D\u0435\u043D \u043A\u0435\u0439\u0456\u043D \u0430\u044F\u049B\u0442\u0430\u043B\u0430\u0434\u044B!" : item.language === "en" ? "\u23F0 This document expires in 3 days!" : "\u23F0 \u0427\u0435\u0440\u0435\u0437 3 \u0434\u043D\u044F \u0437\u0430\u043A\u0430\u043D\u0447\u0438\u0432\u0430\u0435\u0442\u0441\u044F \u0441\u0440\u043E\u043A \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430!") + "\n\n" + localizedDocumentName(item.document_type, item.language) + (item.language === "kk" ? "\n\u0410\u044F\u049B\u0442\u0430\u043B\u0443 \u043A\u04AF\u043D\u0456: " : item.language === "en" ? "\nExpiry date: " : "\n\u0414\u0430\u0442\u0430 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F: ") + day + "." + month + "." + year + (item.language === "kk" ? "\n\n\u04B0\u0437\u0430\u0440\u0442\u0443 \u049B\u0430\u0436\u0435\u0442 \u043F\u0435, \u0442\u0435\u043A\u0441\u0435\u0440\u0456\u04A3\u0456\u0437." : item.language === "en" ? "\n\nCheck whether it needs renewal." : "\n\n\u041F\u0440\u043E\u0432\u0435\u0440\u044C, \u043D\u0443\u0436\u043D\u043E \u043B\u0438 \u0435\u0433\u043E \u043F\u0440\u043E\u0434\u043B\u0438\u0442\u044C."),
          "notified_before"
        );
      } catch (error) {
        console.error("\u041E\u0448\u0438\u0431\u043A\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438 \u043F\u0440\u0435\u0434\u0432\u0430\u0440\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0433\u043E \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F \u043E \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0435:", error);
      }
    }
    const documentsDue = await env.DB.prepare(
      "SELECT d.id, d.telegram_id, d.vehicle_id, d.document_type, d.expiry_date, COALESCE(p.language, 'ru') AS language FROM documents d JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = d.telegram_id WHERE d.expiry_date = ? AND d.notified_on_day = 0"
    ).bind(today).all();
    for (const item of documentsDue.results || []) {
      try {
        const [year, month, day] = item.expiry_date.split("-");
        await sendDocumentNotice(
          item,
          (item.language === "kk" ? "\u{1F514} \u0411\u04AF\u0433\u0456\u043D \u049B\u04B1\u0436\u0430\u0442\u0442\u044B\u04A3 \u049B\u043E\u043B\u0434\u0430\u043D\u044B\u043B\u0443 \u043C\u0435\u0440\u0437\u0456\u043C\u0456 \u0430\u044F\u049B\u0442\u0430\u043B\u0430\u0434\u044B!" : item.language === "en" ? "\u{1F514} This document expires today!" : "\u{1F514} \u0421\u0435\u0433\u043E\u0434\u043D\u044F \u0437\u0430\u043A\u0430\u043D\u0447\u0438\u0432\u0430\u0435\u0442\u0441\u044F \u0441\u0440\u043E\u043A \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430!") + "\n\n" + localizedDocumentName(item.document_type, item.language) + (item.language === "kk" ? "\n\u0410\u044F\u049B\u0442\u0430\u043B\u0443 \u043A\u04AF\u043D\u0456: " : item.language === "en" ? "\nExpiry date: " : "\n\u0414\u0430\u0442\u0430 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F: ") + day + "." + month + "." + year + (item.language === "kk" ? "\n\n\u049A\u04B1\u0436\u0430\u0442\u0442\u044B \u0442\u0435\u043A\u0441\u0435\u0440\u0443\u0434\u0456 \u043D\u0435\u043C\u0435\u0441\u0435 \u04B1\u0437\u0430\u0440\u0442\u0443\u0434\u044B \u04B1\u043C\u044B\u0442\u043F\u0430\u04A3\u044B\u0437." : item.language === "en" ? "\n\nRemember to check or renew it." : "\n\n\u041D\u0435 \u0437\u0430\u0431\u0443\u0434\u044C \u043F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u0438\u043B\u0438 \u043F\u0440\u043E\u0434\u043B\u0438\u0442\u044C \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442."),
          "notified_on_day"
        );
      } catch (error) {
        console.error("\u041E\u0448\u0438\u0431\u043A\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F \u0432 \u0434\u0435\u043D\u044C \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430:", error);
      }
    }
    const upcoming = await env.DB.prepare(
      "SELECT r.id, r.telegram_id, r.vehicle_id, r.title, r.reminder_date, COALESCE(p.language, 'ru') AS language FROM reminders r JOIN vehicles v ON v.id = r.vehicle_id AND v.telegram_id = r.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = r.telegram_id WHERE r.reminder_date = ? AND r.notified_before = 0"
    ).bind(plusThree).all();
    for (const item of upcoming.results || []) {
      try {
        const [year, month, day] = item.reminder_date.split("-");
        await sendReminder(
          item,
          (item.language === "kk" ? "\u23F0 3 \u043A\u04AF\u043D\u043D\u0435\u043D \u043A\u0435\u0439\u0456\u043D \u0435\u0441\u043A\u0435 \u0441\u0430\u043B\u0443!" : item.language === "en" ? "\u23F0 Reminder in 3 days!" : "\u23F0 \u041D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435 \u0447\u0435\u0440\u0435\u0437 3 \u0434\u043D\u044F!") + "\n\n" + item.title + (item.language === "kk" ? "\n\u041A\u04AF\u043D\u0456: " : item.language === "en" ? "\nDate: " : "\n\u0414\u0430\u0442\u0430: ") + day + "." + month + "." + year + (item.language === "kk" ? "\n\n\u0414\u0430\u0439\u044B\u043D\u0434\u0430\u043B\u0443\u0493\u0430 \u0443\u0430\u049B\u044B\u0442\u044B\u04A3\u044B\u0437 \u0431\u0430\u0440." : item.language === "en" ? "\n\nYou have time to prepare." : "\n\n\u0415\u0441\u0442\u044C \u0432\u0440\u0435\u043C\u044F \u043F\u043E\u0434\u0433\u043E\u0442\u043E\u0432\u0438\u0442\u044C\u0441\u044F."),
          "notified_before"
        );
      } catch (error) {
        console.error("\u041E\u0448\u0438\u0431\u043A\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438 \u043F\u0440\u0435\u0434\u0432\u0430\u0440\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0433\u043E \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F:", error);
      }
    }
    const due = await env.DB.prepare(
      "SELECT r.id, r.telegram_id, r.vehicle_id, r.title, r.reminder_date, COALESCE(p.language, 'ru') AS language FROM reminders r JOIN vehicles v ON v.id = r.vehicle_id AND v.telegram_id = r.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = r.telegram_id WHERE r.reminder_date = ? AND r.notified_on_day = 0"
    ).bind(today).all();
    for (const item of due.results || []) {
      try {
        await sendReminder(
          item,
          (item.language === "kk" ? "\u{1F514} \u0411\u04AF\u0433\u0456\u043D \u0436\u043E\u0441\u043F\u0430\u0440\u043B\u0430\u043D\u0493\u0430\u043D \u043E\u049B\u0438\u0493\u0430 \u0431\u0430\u0440!" : item.language === "en" ? "\u{1F514} An event is scheduled for today!" : "\u{1F514} \u0421\u0435\u0433\u043E\u0434\u043D\u044F \u0437\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u0435!") + "\n\n" + item.title + (item.language === "kk" ? "\n\u04B0\u043C\u044B\u0442\u043F\u0430\u04A3\u044B\u0437!" : item.language === "en" ? "\nDon't forget!" : "\n\u041D\u0435 \u0437\u0430\u0431\u0443\u0434\u044C!"),
          "notified_on_day"
        );
      } catch (error) {
        console.error("\u041E\u0448\u0438\u0431\u043A\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F \u043D\u0430 \u0434\u0435\u043D\u044C \u0441\u043E\u0431\u044B\u0442\u0438\u044F:", error);
      }
    }
  }
};
export {
  worker_default as default
};
//# sourceMappingURL=worker.js.map
