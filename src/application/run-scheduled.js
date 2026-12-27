/**
 * Scheduled application workflow.
 * Extracted without changing query predicates, date calculations, notification
 * text, Telegram payloads, or sent-flag ordering.
 */
export async function runScheduled(controller, env) {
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
        throw new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0435: " + (result.description || response.status));
      }
      await env.DB.prepare(
        "UPDATE reminders SET " + flagColumn + " = 1 WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
      ).bind(item.id, item.telegram_id, item.vehicle_id).run();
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
        throw new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435 \u043E \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0435: " + (result.description || response.status));
      }
      await env.DB.prepare(
        "UPDATE documents SET " + flagColumn + " = 1 WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
      ).bind(item.id, item.telegram_id, item.vehicle_id).run();
    };
    const localizedDocumentName = ((name, lang) => {
      const names = {
        "\u{1F6E1}\uFE0F \u0421\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0430": ["\u{1F6E1}\uFE0F \u0421\u0430\u049B\u0442\u0430\u043D\u0434\u044B\u0440\u0443", "\u{1F6E1}\uFE0F \u0421\u0442\u0440\u0430\u0445\u043E\u0432\u043A\u0430", "\u{1F6E1}\uFE0F Insurance"],
        "\u{1F50D} \u0422\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440": ["\u{1F50D} \u0422\u0435\u0445\u043D\u0438\u043A\u0430\u043B\u044B\u049B \u0431\u0430\u0439\u049B\u0430\u0443", "\u{1F50D} \u0422\u0435\u0445\u043E\u0441\u043C\u043E\u0442\u0440", "\u{1F50D} Inspection"],
        "\u{1F4C4} \u0422\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F": ["\u{1F4C4} \u041A\u04E9\u043B\u0456\u043A \u0442\u0456\u0440\u043A\u0435\u0443 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1F4C4} \u0422\u0435\u0445\u043F\u0430\u0441\u043F\u043E\u0440\u0442 \u0430\u0432\u0442\u043E\u043C\u043E\u0431\u0438\u043B\u044F", "\u{1F4C4} Vehicle registration"],
        "\u{1FAAA} \u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u0435": ["\u{1FAAA} \u0416\u04AF\u0440\u0433\u0456\u0437\u0443\u0448\u0456 \u043A\u0443\u04D9\u043B\u0456\u0433\u0456", "\u{1FAAA} \u0412\u043E\u0434\u0438\u0442\u0435\u043B\u044C\u0441\u043A\u043E\u0435 \u0443\u0434\u043E\u0441\u0442\u043E\u0432\u0435\u0440\u0435\u043D\u0438\u0435", "\u{1FAAA} Driver's license"]
      };
      const values = names[name];
      return values ? values[lang === "kk" ? 0 : lang === "en" ? 2 : 1] : name;
    };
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
