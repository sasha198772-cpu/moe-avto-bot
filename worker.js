// Проверка автоматической сборки GitHub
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
 const message = update.message;
 const isPrivateMessage = Boolean(
 message &&
 message.chat &&
 message.chat.type === "private" &&
 message.from &&
 message.from.id === message.chat.id
 );

 // Регистрируем обновление до обработки, чтобы параллельный повтор не запустил её второй раз.
 if (Number.isInteger(update.update_id)) {
 updateId = update.update_id;
 const dedupeResult = await env.DB.prepare(
 "INSERT OR IGNORE INTO processed_updates (update_id) VALUES (?)"
 ).bind(updateId).run();

 if (dedupeResult.meta && dedupeResult.meta.changes === 0) {
 // Если ответ уже сохранён, повторно отправляем его при повторной доставке Telegram.
 if (!isPrivateMessage) {
 return new Response("OK");
 }

 const cached = await env.DB.prepare(
 "SELECT chat_id, response_text, response_markup, processed_at FROM processed_updates WHERE update_id = ?"
 ).bind(updateId).first();

 if (!cached || !cached.response_text || !cached.chat_id || !cached.response_markup) {
 const claimedAt = cached && cached.processed_at
 ? Date.parse(cached.processed_at.replace(" ", "T") + "Z")
 : NaN;

 // Для старых записей без сохранённого ответа не заставляем Telegram повторять запрос бесконечно.
 if (Number.isFinite(claimedAt) && Date.now() - claimedAt > 120000) {
 return new Response("OK");
 }

 // Вернуть 5xx: Telegram сможет повторить запрос, когда первый обработчик сохранит ответ.
 return new Response("Ответ ещё готовится", { status: 500 });
 }

 const replayResponse = await fetch(
 "https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage",
 {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({
 chat_id: cached.chat_id,
 text: cached.response_text,
 reply_markup: JSON.parse(cached.response_markup)
 })
 }
 );

 if (!replayResponse.ok) {
 throw new Error("Telegram sendMessage при повторе вернул HTTP " + replayResponse.status);
 }

 const replayResult = await replayResponse.json();
 if (!replayResult.ok) {
 throw new Error("Telegram не принял повторный ответ: " + (replayResult.description || "неизвестная ошибка"));
 }

 return new Response("OK");
 }

 updateClaimed = true;
 }

 if (!message || !message.chat) {
 return new Response("OK");
 }

 // Личные данные разрешено обрабатывать только в личных чатах.
 // В группах chat.id общий для участников и не может быть ключом пользователя.
 if (
 message.chat.type !== "private" ||
 !message.from ||
 message.from.id !== message.chat.id
 ) {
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

 // Стабильные внутренние команды: подписи кнопок можно переводить,
 // не меняя существующие обработчики и значения в базе данных.
 const buttonLabels = {
  "my_vehicle": ["🚗 Менің көлігім", "🚗 Мой автомобиль", "🚗 My vehicle"],
  "switch_vehicle": ["🔄 Көлікті ауыстыру", "🔄 Сменить автомобиль", "🔄 Switch vehicle"],
  "add_vehicle": ["➕ Көлік қосу", "➕ Добавить автомобиль", "➕ Add vehicle"],
  "edit_vehicle": ["✏️ Көлікті өзгерту", "✏️ Изменить автомобиль", "✏️ Edit vehicle"],
  "maintenance": ["🔧 Қызмет көрсету", "🔧 Обслуживание", "🔧 Maintenance"],
  "expenses": ["💰 Шығындар", "💰 Расходы", "💰 Expenses"],
  "reminders": ["⏰ Еске салғыштар", "⏰ Напоминания", "⏰ Reminders"],
  "documents": ["📋 Құжаттар", "📋 Документы", "📋 Documents"],
  "mileage": ["📏 Жүріс", "📏 Пробег", "📏 Mileage"],
  "language": ["🌐 Тіл", "🌐 Язык", "🌐 Language"],
  "back": ["⬅️ Басты мәзір", "⬅️ Главное меню", "⬅️ Main menu"],
  "add_service": ["➕ Қызмет қосу", "➕ Добавить обслуживание", "➕ Add service"],
  "service_history": ["📖 Қызмет тарихы", "📖 История обслуживания", "📖 Service history"],
  "add_expense": ["➕ Шығын қосу", "➕ Добавить расход", "➕ Add expense"],
  "edit_expense": ["✏️ Шығынды өзгерту", "✏️ Изменить расход", "✏️ Edit expense"],
  "delete_expense": ["🗑 Шығынды жою", "🗑 Удалить расход", "🗑 Delete expense"],
  "expense_history": ["📖 Шығындар тарихы", "📖 История расходов", "📖 Expense history"],
  "expense_totals": ["📊 Шығын қорытындысы", "📊 Итоги расходов", "📊 Expense totals"],
  "add_reminder": ["➕ Еске салғыш қосу", "➕ Добавить напоминание", "➕ Add reminder"],
  "reminder_list": ["📖 Еске салғыштар тізімі", "📖 Список напоминаний", "📖 Reminder list"],
  "add_document": ["➕ Құжат қосу", "➕ Добавить документ", "➕ Add document"],
  "document_list": ["📖 Құжаттар тізімі", "📖 Список документов", "📖 Document list"],
  "fuel": ["⛽ Жанармай", "⛽ Топливо", "⛽ Fuel"],
  "repair": ["🔧 Жөндеу", "🔧 Ремонт", "🔧 Repair"],
  "parts": ["🔩 Қосалқы бөлшектер", "🔩 Запчасти", "🔩 Spare parts"],
  "other": ["📦 Басқа", "📦 Другое", "📦 Other"],
  "insurance": ["🛡️ Сақтандыру", "🛡️ Страховка", "🛡️ Insurance"],
  "inspection": ["🔍 Техникалық байқау", "🔍 Техосмотр", "🔍 Inspection"],
  "registration": ["📄 Көлік тіркеу куәлігі", "📄 Техпаспорт автомобиля", "📄 Vehicle registration"],
  "license": ["🪪 Жүргізуші куәлігі", "🪪 Водительское удостоверение", "🪪 Driver's license"]
 };
 const label = key => buttonLabels[key][locale === "kk" ? 0 : locale === "en" ? 2 : 1];
 const actionByLabel = new Map();
 for (const [key, labels] of Object.entries(buttonLabels)) {
  for (const value of labels) actionByLabel.set(value, key);
 }
 const canonicalByAction = {
  my_vehicle: "🚗 Мой автомобиль", switch_vehicle: "🔄 Сменить автомобиль",
  add_vehicle: "➕ Добавить автомобиль", edit_vehicle: "✏️ Изменить автомобиль",
  maintenance: "🔧 Обслуживание", expenses: "💰 Расходы", reminders: "⏰ Напоминания",
  documents: "📋 Документы", mileage: "📏 Пробег", language: "🌐 Язык",
  back: "⬅️ Главное меню", add_service: "➕ Добавить обслуживание",
  service_history: "📖 История обслуживания", add_expense: "➕ Добавить расход",
  edit_expense: "✏️ Изменить расход", delete_expense: "🗑 Удалить расход",
  expense_history: "📖 История расходов", expense_totals: "📊 Итоги расходов",
  add_reminder: "➕ Добавить напоминание", reminder_list: "📖 Список напоминаний",
  add_document: "➕ Добавить документ", document_list: "📖 Список документов",
  fuel: "⛽ Топливо", repair: "🔧 Ремонт", parts: "🔩 Запчасти", other: "📦 Другое",
  insurance: "🛡️ Страховка", inspection: "🔍 Техосмотр",
  registration: "📄 Техпаспорт автомобиля", license: "🪪 Водительское удостоверение"
 };
 let text = canonicalByAction[actionByLabel.get(rawText)] || rawText;

 // Нормализация коротких ответов на трёх языках.
 // В базу по-прежнему записываются прежние внутренние значения.
 const answerAliases = new Map([
  ["иә", "да"], ["ия", "да"], ["yes", "да"],
  ["жоқ", "нет"], ["no", "нет"],
  ["қалдыру", "оставить"], ["өзгеріссіз қалдыру", "оставить"], ["keep", "оставить"], ["leave", "оставить"],
  ["мерзімсіз", "без срока"], ["мерзімі жоқ", "без срока"], ["no expiry", "без срока"], ["no expiration", "без срока"],
  ["жанармай", "⛽ Топливо"], ["отын", "⛽ Топливо"], ["fuel", "⛽ Топливо"],
  ["жөндеу", "🔧 Ремонт"], ["repair", "🔧 Ремонт"],
  ["қосалқы бөлшектер", "🔩 Запчасти"], ["бөлшектер", "🔩 Запчасти"], ["spare parts", "🔩 Запчасти"], ["parts", "🔩 Запчасти"],
  ["басқа", "📦 Другое"], ["other", "📦 Другое"]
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
 [{ text: label("my_vehicle") }, { text: label("switch_vehicle") }],
 [{ text: label("add_vehicle") }, { text: label("edit_vehicle") }],
 [{ text: label("maintenance") }, { text: label("expenses") }],
 [{ text: label("reminders") }, { text: label("documents") }],
 [{ text: label("mileage") }, { text: label("language") }]
 ],
 resize_keyboard: true
 };

 const languageKeyboard = {
 keyboard: [
 [{ text: "🇰🇿 Қазақша" }],
 [{ text: "🇷🇺 Русский" }],
 [{ text: "🇬🇧 English" }],
 [{ text: label("back") }]
 ],
 resize_keyboard: true
 };

 const vehiclesKeyboard = {
 keyboard: [
 [{ text: label("my_vehicle") }, { text: label("switch_vehicle") }],
 [{ text: label("add_vehicle") }, { text: label("edit_vehicle") }],
 [{ text: label("back") }]
 ],
 resize_keyboard: true
 };

 const maintenanceKeyboard = {
 keyboard: [
 [{ text: label("add_service") }],
 [{ text: label("service_history") }],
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

 const documentTypeKeyboard = {
 keyboard: [
 [{ text: label("insurance") }, { text: label("inspection") }],
 [{ text: label("registration") }],
 [{ text: label("license") }],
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

 if (!language && text === "/start") {
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 reply = "Выбери язык / Тілді таңдаңыз / Choose your language:";
 keyboard = languageKeyboard;

 } else if (text === "🇰🇿 Қазақша" || text === "🇷🇺 Русский" || text === "🇬🇧 English") {
 language = text === "🇰🇿 Қазақша" ? "kk" : text === "🇬🇧 English" ? "en" : "ru";
 locale = language;
 mainKeyboard.keyboard = [
  [{ text: label("my_vehicle") }, { text: label("switch_vehicle") }],
  [{ text: label("add_vehicle") }, { text: label("edit_vehicle") }],
  [{ text: label("maintenance") }, { text: label("expenses") }],
  [{ text: label("reminders") }, { text: label("documents") }],
  [{ text: label("mileage") }, { text: label("language") }]
 ];
 await env.DB.prepare(
 "INSERT INTO user_preferences (telegram_id, language, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(telegram_id) DO UPDATE SET language = excluded.language, updated_at = CURRENT_TIMESTAMP"
 ).bind(userId, language).run();
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 reply = language === "kk" ? "Тіл қазақшаға өзгертілді. 🇰🇿" : language === "en" ? "Language changed to English. 🇬🇧" : "Язык изменён на русский. 🇷🇺";
 keyboard = mainKeyboard;

 } else if (text === "🌐 Язык") {
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 reply = "Выбери язык / Тілді таңдаңыз / Choose your language:";
 keyboard = languageKeyboard;

 } else if (
 !activeVehicleId &&
 !["/start", "🚗 Мой автомобиль", "🔄 Сменить автомобиль", "➕ Добавить автомобиль", "✏️ Изменить автомобиль", "📏 Пробег"].includes(text)
 ) {
 reply = "Сначала добавь автомобиль. Нажми «➕ Добавить автомобиль».";
 keyboard = vehiclesKeyboard;

 } else if (text === "/start") {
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

 } else if (text === "📏 Пробег") {
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 const car = await env.DB.prepare("SELECT brand, model, mileage, oil_change_mileage, oil_change_interval_km FROM vehicles WHERE id = ? AND telegram_id = ?").bind(activeVehicleId, userId).first();
 if (!car) { reply = "Активный автомобиль не найден."; } else {
 const next = car.oil_change_mileage !== null && car.oil_change_interval_km ? Number(car.oil_change_mileage) + Number(car.oil_change_interval_km) : null;
 reply = "📏 Пробег — " + (car.brand || "") + " " + (car.model || "") + "\n\nТекущий пробег: " + (car.mileage === null ? "не указан" : Number(car.mileage).toLocaleString("ru-RU") + " км") + "\nПоследняя замена масла: " + (car.oil_change_mileage === null ? "не указана" : Number(car.oil_change_mileage).toLocaleString("ru-RU") + " км") + "\nИнтервал замены: " + (car.oil_change_interval_km === null ? "не задан" : Number(car.oil_change_interval_km).toLocaleString("ru-RU") + " км") + "\nСледующая замена: " + (next === null ? "не рассчитана" : next.toLocaleString("ru-RU") + " км") + (next === null ? "" : "\nПредупреждение за 500 км: " + (next - 500).toLocaleString("ru-RU") + " км") + "\n\nОтправь цифру действия:\n1 — изменить текущий пробег\n2 — указать пробег последней замены масла\n3 — задать интервал замены масла";
 await saveState("mileage_menu", {});
 }
 keyboard = mainKeyboard;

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
 "SELECT service_name, service_date, mileage, cost, notes FROM maintenance WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 20"
 ).bind(userId, activeVehicleId).all();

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

 } else if (text === "🔄 Сменить автомобиль") {
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 const result = await env.DB.prepare(
 "SELECT id, brand, model FROM vehicles WHERE telegram_id = ? ORDER BY id"
 ).bind(userId).all();
 const cars = result.results || [];
 if (cars.length < 2) {
 reply = cars.length === 0
 ? "У тебя пока нет автомобилей. Нажми «➕ Добавить автомобиль»."
 : "У тебя пока только один автомобиль — " + (cars[0].brand || "") + " " + (cars[0].model || "") + ".";
 } else {
 await saveState("vehicle_switch_select", { vehicle_ids: cars.map(car => car.id) });
 reply = "🔄 Выбери автомобиль, который сделать активным:\n\n" +
 cars.map((car, index) => (index + 1) + ". " + (car.brand || "Без марки") + " " + (car.model || "") +
 (Number(car.id) === activeVehicleId ? " — сейчас выбран" : "")).join("\n") +
 "\n\nНапиши номер автомобиля.";
 }
 keyboard = vehiclesKeyboard;

 } else if (text === "➕ Добавить автомобиль") {
 await saveState("brand", { mode: "add" });
 reply = "➕ Добавим ещё один автомобиль.\n\nНапиши марку автомобиля (например, Mitsubishi). Для отмены отправь /cancel.";
 keyboard = vehiclesKeyboard;

 } else if (
 text === "🚗 Мой автомобиль" ||
 text === "✏️ Изменить автомобиль"
 ) {
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 const car = await env.DB.prepare(
 "SELECT brand, model, year, engine, engine_volume, mileage FROM vehicles WHERE id = ? AND telegram_id = ?"
 ).bind(activeVehicleId, userId).first();
 if (car && text === "🚗 Мой автомобиль") {
 reply = "🚗 Активный автомобиль:\n\nМарка: " + (car.brand || "—") +
 "\nМодель: " + (car.model || "—") +
 "\nГод: " + (car.year || "—") +
 "\nДвигатель: " + (car.engine || "—") +
 "\nОбъём двигателя: " + (car.engine_volume === null ? "—" : car.engine_volume) +
 "\nПробег: " + (car.mileage === null ? "—" : car.mileage + " км") +
 "\n\nЧтобы изменить данные, нажми «✏️ Изменить автомобиль».";
 } else if (car) {
 await saveState("brand", { mode: "edit", vehicle_id: activeVehicleId });
 reply = "✏️ Изменяем данные активного автомобиля.\n\nНапиши марку автомобиля.";
 } else {
 reply = "Активный автомобиль не найден. Нажми «➕ Добавить автомобиль».";
 }
 keyboard = vehiclesKeyboard;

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

 } else if (text === "✏️ Изменить расход" || text === "🗑 Удалить расход") {
 await env.DB.prepare(
 "DELETE FROM user_states WHERE telegram_id = ?"
 ).bind(userId).run();

 const result = await env.DB.prepare(
 "SELECT id, category, expense_date, amount, notes FROM expenses WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 10"
 ).bind(userId, activeVehicleId).all();
 const records = result.results || [];

 if (records.length === 0) {
 reply = "Пока нет расходов для изменения или удаления.";
 } else {
 const isEdit = text === "✏️ Изменить расход";
 const lines = records.map((item, index) =>
 (index + 1) + ". " + item.category + " — " +
 item.expense_date + " — " +
 Number(item.amount).toLocaleString("ru-RU") + " тг" +
 (item.notes ? " — " + item.notes : "")
 );
 await saveState(
 isEdit ? "expense_edit_select" : "expense_delete_select",
 { expense_ids: records.map(item => item.id) }
 );
 reply = (isEdit ? "✏️ Какой расход изменить?" : "🗑 Какой расход удалить?") +
 "\n\n" + lines.join("\n") +
 "\n\nНапиши номер записи от 1 до " + records.length +
 ". Для отмены отправь /cancel.";
 }
 keyboard = expensesKeyboard;

 } else if (text === "📖 История расходов") {
 await env.DB.prepare(
 "DELETE FROM user_states WHERE telegram_id = ?"
 ).bind(userId).run();

 const result = await env.DB.prepare(
 "SELECT category, expense_date, amount, notes FROM expenses WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 20"
 ).bind(userId, activeVehicleId).all();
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
 "SELECT category, SUM(amount) AS total FROM expenses WHERE telegram_id = ? AND vehicle_id = ? GROUP BY category ORDER BY total DESC"
 ).bind(userId, activeVehicleId).all();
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
 "SELECT title, reminder_date FROM reminders WHERE telegram_id = ? AND vehicle_id = ? AND reminder_date >= date('now', '+5 hours') ORDER BY reminder_date ASC LIMIT 30"
 ).bind(userId, activeVehicleId).all();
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
 "SELECT document_type, expiry_date, notes FROM documents WHERE telegram_id = ? AND vehicle_id = ? ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END, expiry_date ASC, id DESC LIMIT 30"
 ).bind(userId, activeVehicleId).all();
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

 if (state.step === "mileage_menu") {
 if (text === "1") { await saveState("mileage_current", {}); reply = "Напиши текущий пробег целым числом в километрах."; }
 else if (text === "2") { await saveState("oil_last_change", {}); reply = "На каком пробеге была последняя замена масла? Напиши число в километрах."; }
 else if (text === "3") { await saveState("oil_interval", {}); reply = "Укажи интервал замены масла в километрах. Например: 8000."; }
 else { reply = "Отправь 1, 2 или 3."; }
 } else if (state.step === "mileage_current") {
 const mileage = Number(text.replace(/\s/g, ""));
 if (!Number.isInteger(mileage) || mileage < 0) { reply = "Напиши пробег целым числом, например 312600."; } else {
 await env.DB.prepare("UPDATE vehicles SET mileage = ? WHERE id = ? AND telegram_id = ?").bind(mileage, activeVehicleId, userId).run();
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 reply = "✅ Текущий пробег обновлён: " + mileage.toLocaleString("ru-RU") + " км.";
 const oil = await env.DB.prepare("SELECT oil_change_mileage, oil_change_interval_km, oil_change_notified FROM vehicles WHERE id = ? AND telegram_id = ?").bind(activeVehicleId, userId).first();
 if (oil && oil.oil_change_mileage !== null && oil.oil_change_interval_km) {
 const next = Number(oil.oil_change_mileage) + Number(oil.oil_change_interval_km);
 if (mileage >= next - 500 && Number(oil.oil_change_notified) === 0) {
 const notice = (locale === "kk" ? "🛢️ Май ауыстыру уақыты жақындады!" : locale === "en" ? "🛢️ Oil change is coming up!" : "🛢️ Скоро замена масла!") +
 "\n\n" + (locale === "kk" ? "Ағымдағы жүріс: " : locale === "en" ? "Current mileage: " : "Текущий пробег: ") + mileage.toLocaleString("ru-RU") + " км" +
 "\n" + (locale === "kk" ? "Келесі ауыстыру: " : locale === "en" ? "Next change: " : "Следующая замена: ") + next.toLocaleString("ru-RU") + " км." +
 "\n" + (locale === "kk" ? "Май ауыстыруды жоспарлаңыз." : locale === "en" ? "Please plan the oil change." : "Пора запланировать замену масла.");
 const sent = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text: notice }) });
 const sentResult = await sent.json(); if (!sent.ok || !sentResult.ok) throw new Error("Не удалось отправить уведомление о замене масла.");
 await env.DB.prepare("UPDATE vehicles SET oil_change_notified = 1 WHERE id = ? AND telegram_id = ?").bind(activeVehicleId, userId).run();
 // Уведомление уже отправлено отдельным сообщением; не дублируем его в основном ответе.
 }
 }
 }
 } else if (state.step === "oil_last_change") {
 const mileage = Number(text.replace(/\s/g, ""));
 if (!Number.isInteger(mileage) || mileage < 0 || (activeVehicle && activeVehicle.mileage !== null && mileage > Number(activeVehicle.mileage))) { reply = "Укажи целый пробег замены масла, не превышающий текущий пробег автомобиля."; } else {
 await env.DB.prepare("UPDATE vehicles SET oil_change_mileage = ?, oil_change_notified = 0 WHERE id = ? AND telegram_id = ?").bind(mileage, activeVehicleId, userId).run();
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 reply = "✅ Пробег последней замены масла сохранён: " + mileage.toLocaleString("ru-RU") + " км.";
 }
 } else if (state.step === "oil_interval") {
 const interval = Number(text.replace(/\s/g, ""));
 if (!Number.isInteger(interval) || interval < 1000 || interval > 50000) { reply = "Укажи интервал целым числом от 1000 до 50000 км."; } else {
 await env.DB.prepare("UPDATE vehicles SET oil_change_interval_km = ?, oil_change_notified = 0 WHERE id = ? AND telegram_id = ?").bind(interval, activeVehicleId, userId).run();
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 const oil = await env.DB.prepare("SELECT oil_change_mileage FROM vehicles WHERE id = ? AND telegram_id = ?").bind(activeVehicleId, userId).first();
 const next = oil && oil.oil_change_mileage !== null ? Number(oil.oil_change_mileage) + interval : null;
 reply = "✅ Интервал замены масла сохранён: " + interval.toLocaleString("ru-RU") + " км." + (next === null ? "\nТеперь укажи пробег последней замены масла." : "\nСледующая замена: " + next.toLocaleString("ru-RU") + " км.\nПредупреждение за 500 км: " + (next - 500).toLocaleString("ru-RU") + " км.");
 }
 } else if (state.step === "vehicle_switch_select") {
 const choice = Number(text);
 const ids = Array.isArray(data.vehicle_ids) ? data.vehicle_ids : [];
 if (!Number.isInteger(choice) || choice < 1 || choice > ids.length) {
 reply = "Напиши номер автомобиля из списка или отправь /cancel.";
 keyboard = vehiclesKeyboard;
 } else {
 const selectedCar = await env.DB.prepare(
 "SELECT id, brand, model FROM vehicles WHERE id = ? AND telegram_id = ?"
 ).bind(ids[choice - 1], userId).first();
 if (!selectedCar) {
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 reply = "Этот автомобиль уже недоступен. Открой смену автомобиля заново.";
 } else {
 await env.DB.prepare(
 "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
 ).bind(userId, selectedCar.id).run();
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 reply = "✅ Активный автомобиль изменён:\n\n" + (selectedCar.brand || "") + " " + (selectedCar.model || "");
 }
 keyboard = vehiclesKeyboard;
 }

 } else if (state.step === "expense_edit_select") {
 const choice = Number(text);
 const ids = Array.isArray(data.expense_ids) ? data.expense_ids : [];
 if (!Number.isInteger(choice) || choice < 1 || choice > ids.length) {
 reply = "Напиши номер расхода из списка или отправь /cancel.";
 keyboard = expensesKeyboard;
 } else {
 const item = await env.DB.prepare(
 "SELECT id, category, expense_date, amount, notes FROM expenses WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
 ).bind(ids[choice - 1], userId, activeVehicleId).first();
 if (!item) {
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 reply = "Эта запись уже недоступна. Открой изменение расходов заново.";
 } else {
 await saveState("expense_edit_category", {
 expense_id: item.id,
 category: item.category,
 expense_date: item.expense_date,
 amount: item.amount,
 notes: item.notes || ""
 });
 reply = "Выбрана запись: " + item.category + ", " + item.expense_date +
 ", " + Number(item.amount).toLocaleString("ru-RU") + " тг.\n\n" +
 "Укажи новую категорию: ⛽ Топливо, 🔧 Ремонт, 🔩 Запчасти или 📦 Другое.\n" +
 "Чтобы оставить прежнюю, напиши «оставить».";
 }
 keyboard = expenseCategoryKeyboard;
 }

} else if (state.step === "expense_edit_category") {
  const categories = {
    "топливо": "⛽ Топливо",
    "ремонт": "🔧 Ремонт",
    "запчасти": "🔩 Запчасти",
    "другое": "📦 Другое"
  };

  const selectedCategory = text
    .trim()
    .replace(/^[^А-Яа-яЁёA-Za-z]+/, "")
    .trim()
    .toLowerCase();

  if (text.toLowerCase() !== "оставить" && !categories[selectedCategory]) {
    reply = "Выбери категорию кнопкой или напиши её название. Можно также написать «оставить».";
  } else {
    if (text.toLowerCase() !== "оставить") {
      data.category = categories[selectedCategory];
    }
    await saveState("expense_edit_date", data);
    reply = "Укажи новую дату в формате ДД.ММ.ГГГГ или напиши «оставить».";
  }
  keyboard = expenseCategoryKeyboard;
 } else if (state.step === "expense_edit_date") {
 if (text.toLowerCase() === "оставить") {
 await saveState("expense_edit_amount", data);
 reply = "Укажи новую сумму в тенге или напиши «оставить».";
 } else {
 const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
 if (!match) {
 reply = "Укажи дату в формате ДД.ММ.ГГГГ или напиши «оставить».";
 } else {
 const day = Number(match[1]);
 const month = Number(match[2]);
 const year = Number(match[3]);
 const date = new Date(Date.UTC(year, month - 1, day));
 if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
 reply = "Такой даты не существует. Проверь её и напиши снова.";
 } else {
 data.expense_date = text;
 await saveState("expense_edit_amount", data);
 reply = "Укажи новую сумму в тенге или напиши «оставить».";
 }
 }
 }
 keyboard = expensesKeyboard;

 } else if (state.step === "expense_edit_amount") {
 if (text.toLowerCase() === "оставить") {
 await saveState("expense_edit_notes", data);
 reply = "Добавить новый комментарий? Напиши его, «нет» чтобы очистить или «оставить» чтобы сохранить прежний.";
 } else {
 const amount = Number(text.replace(/\s/g, "").replace(",", "."));
 if (!Number.isFinite(amount) || amount <= 0) {
 reply = "Сумма должна быть больше нуля. Напиши сумму или «оставить».";
 } else {
 data.amount = amount;
 await saveState("expense_edit_notes", data);
 reply = "Добавить новый комментарий? Напиши его, «нет» чтобы очистить или «оставить» чтобы сохранить прежний.";
 }
 }
 keyboard = expensesKeyboard;

 } else if (state.step === "expense_edit_notes") {
 if (text.toLowerCase() === "нет") data.notes = "";
 else if (text.toLowerCase() !== "оставить") data.notes = text;

 const result = await env.DB.prepare(
 "UPDATE expenses SET category = ?, expense_date = ?, amount = ?, notes = ? WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
 ).bind(data.category, data.expense_date, data.amount, data.notes, data.expense_id, userId, activeVehicleId).run();

 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 if (result.meta && result.meta.changes > 0) {
 reply = "✅ Расход обновлён!\n\nКатегория: " + data.category +
 "\nДата: " + data.expense_date +
 "\nСумма: " + Number(data.amount).toLocaleString("ru-RU") + " тг" +
 (data.notes ? "\nКомментарий: " + data.notes : "");
 } else {
 reply = "Не удалось обновить запись: возможно, она уже удалена.";
 }
 keyboard = expensesKeyboard;

 } else if (state.step === "expense_delete_select") {
 const choice = Number(text);
 const ids = Array.isArray(data.expense_ids) ? data.expense_ids : [];
 if (!Number.isInteger(choice) || choice < 1 || choice > ids.length) {
 reply = "Напиши номер расхода из списка или отправь /cancel.";
 } else {
 const item = await env.DB.prepare(
 "SELECT id, category, expense_date, amount, notes FROM expenses WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
 ).bind(ids[choice - 1], userId, activeVehicleId).first();
 if (!item) {
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 reply = "Эта запись уже недоступна. Открой удаление расходов заново.";
 } else {
 await saveState("expense_delete_confirm", { expense_id: item.id });
 reply = "Удалить эту запись?\n\n" + item.category +
 "\nДата: " + item.expense_date +
 "\nСумма: " + Number(item.amount).toLocaleString("ru-RU") + " тг" +
 (item.notes ? "\nКомментарий: " + item.notes : "") +
 "\n\nНапиши «да» для удаления или «нет» для отмены.";
 }
 }
 keyboard = expensesKeyboard;

 } else if (state.step === "expense_delete_confirm") {
 await env.DB.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(userId).run();
 if (text.toLowerCase() === "да") {
 const result = await env.DB.prepare(
 "DELETE FROM expenses WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
 ).bind(data.expense_id, userId, activeVehicleId).run();
 reply = result.meta && result.meta.changes > 0
 ? "🗑 Расход удалён."
 : "Запись уже отсутствует или недоступна.";
 } else if (text.toLowerCase() === "нет") {
 reply = "Удаление отменено. Запись сохранена.";
 } else {
 reply = "Удаление отменено: для безопасности нужно ответить «да» или «нет».";
 }
 keyboard = expensesKeyboard;

 } else if (state.step === "expense_category") {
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
 "INSERT OR IGNORE INTO expenses (telegram_id, vehicle_id, category, expense_date, amount, notes, telegram_update_id) VALUES (?, ?, ?, ?, ?, ?, ?)"
 ).bind(userId, activeVehicleId, data.category, data.expense_date, data.amount, data.notes, updateId).run();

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
 "INSERT OR IGNORE INTO reminders (telegram_id, vehicle_id, title, reminder_date, telegram_update_id) VALUES (?, ?, ?, ?, ?)"
 ).bind(userId, activeVehicleId, data.title, isoDate, updateId).run();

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
 const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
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
 "INSERT OR IGNORE INTO documents (telegram_id, vehicle_id, document_type, expiry_date, notes, telegram_update_id) VALUES (?, ?, ?, ?, ?, ?)"
 ).bind(userId, activeVehicleId, data.document_type, data.expiry_date, data.notes, updateId).run();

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

 if (data.mode === "add") {
 const inserted = await env.DB.prepare(
 "INSERT INTO vehicles (telegram_id, brand, model, year, engine, engine_volume, mileage) VALUES (?, ?, ?, ?, ?, ?, ?)"
 ).bind(userId, data.brand, data.model, data.year, data.engine, data.engine_volume, data.mileage).run();
 const newVehicleId = inserted.meta && inserted.meta.last_row_id;
 if (!newVehicleId) throw new Error("Не удалось получить ID нового автомобиля.");
 await env.DB.prepare(
 "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
 ).bind(userId, newVehicleId).run();
 } else {
 const vehicleIdToUpdate = data.vehicle_id || activeVehicleId;
 const updated = await env.DB.prepare(
 "UPDATE vehicles SET brand = ?, model = ?, year = ?, engine = ?, engine_volume = ?, mileage = ? WHERE id = ? AND telegram_id = ?"
 ).bind(data.brand, data.model, data.year, data.engine, data.engine_volume, data.mileage, vehicleIdToUpdate, userId).run();
 if (!updated.meta || updated.meta.changes === 0) throw new Error("Не удалось обновить автомобиль владельца.");
 const oil = await env.DB.prepare("SELECT oil_change_mileage, oil_change_interval_km, oil_change_notified FROM vehicles WHERE id = ? AND telegram_id = ?").bind(vehicleIdToUpdate, userId).first();
 if (oil && oil.oil_change_mileage !== null && oil.oil_change_interval_km &&
     data.mileage >= Number(oil.oil_change_mileage) + Number(oil.oil_change_interval_km) - 500 &&
     Number(oil.oil_change_notified) === 0) {
 const nextOilMileage = Number(oil.oil_change_mileage) + Number(oil.oil_change_interval_km);
 const notice = (locale === "kk" ? "🛢️ Май ауыстыру уақыты жақындады!" : locale === "en" ? "🛢️ Oil change is coming up!" : "🛢️ Скоро замена масла!") +
 "\\n\\n" + data.brand + " " + data.model +
 (locale === "kk" ? "\\nАғымдағы жүріс: " : locale === "en" ? "\\nCurrent mileage: " : "\\nТекущий пробег: ") + data.mileage.toLocaleString("ru-RU") + " км" +
 (locale === "kk" ? "\\nКелесі ауыстыру: " : locale === "en" ? "\\nNext change: " : "\\nСледующая замена: ") + nextOilMileage.toLocaleString("ru-RU") + " км." +
 (locale === "kk" ? "\\nМай ауыстыруды жоспарлаңыз." : locale === "en" ? "\\nPlease plan the oil change." : "\\nПора запланировать замену масла.");
 const sent = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendMessage", {
 method: "POST", headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ chat_id: chatId, text: notice })
 });
 const sentResult = await sent.json();
 if (!sent.ok || !sentResult.ok) throw new Error("Не удалось отправить уведомление о замене масла.");
 await env.DB.prepare("UPDATE vehicles SET oil_change_notified = 1 WHERE id = ? AND telegram_id = ?").bind(vehicleIdToUpdate, userId).run();
 // Уведомление уже отправлено отдельным сообщением; не дублируем его в основном ответе.
 }
 }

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

 // Перевод часто используемых статичных ответов интерфейса.
 const interfaceTranslations = {
  "Выбери нужный раздел в меню.": ["Мәзірден қажетті бөлімді таңдаңыз.", "Выбери нужный раздел в меню.", "Choose a section from the menu."],
  "Сначала добавь автомобиль. Нажми «➕ Добавить автомобиль».": ["Алдымен көлік қосыңыз. «➕ Көлік қосу» түймесін басыңыз.", "Сначала добавь автомобиль. Нажми «➕ Добавить автомобиль».", "First add a vehicle. Tap “➕ Add vehicle”."],
  "Привет! Я твой автомобильный помощник. 🚙\n\nЯ помогу следить за обслуживанием машины, расходами и документами.": ["Сәлем! Мен сенің көмекшіңмін. 🚙\n\nКөлікке қызмет көрсетуді, шығындар мен құжаттарды бақылауға көмектесемін.", "Привет! Я твой автомобильный помощник. 🚙\n\nЯ помогу следить за обслуживанием машины, расходами и документами.", "Hello! I'm your vehicle assistant. 🚙\n\nI can help you track maintenance, expenses, and documents."],
  "Текущая операция отменена. Выбери нужный раздел.": ["Ағымдағы әрекет тоқтатылды. Қажетті бөлімді таңдаңыз.", "Текущая операция отменена. Выбери нужный раздел.", "The current operation was cancelled. Choose a section."],
  "Главное меню. Выбери нужный раздел.": ["Басты мәзір. Қажетті бөлімді таңдаңыз.", "Главное меню. Выбери нужный раздел.", "Main menu. Choose a section."],
  "Активный автомобиль не найден.": ["Белсенді көлік табылмады.", "Активный автомобиль не найден.", "Active vehicle not found."],
  "🔧 Раздел обслуживания\n\nЗдесь можно записывать ремонт, замену масла, фильтров, тормозов и другие работы.": ["🔧 Қызмет көрсету бөлімі\n\nМұнда жөндеу, майды, сүзгілерді, тежегіштерді ауыстыру және басқа жұмыстарды тіркеуге болады.", "🔧 Раздел обслуживания\n\nЗдесь можно записывать ремонт, замену масла, фильтров, тормозов и другие работы.", "🔧 Maintenance\n\nRecord repairs, oil changes, filter and brake replacements, and other work here."],
  "📖 История обслуживания пока пуста.\n\nНажми «➕ Добавить обслуживание», чтобы записать первую работу.": ["📖 Қызмет көрсету тарихы әзірге бос.\n\nАлғашқы жұмысты тіркеу үшін «➕ Қызмет қосу» түймесін басыңыз.", "📖 История обслуживания пока пуста.\n\nНажми «➕ Добавить обслуживание», чтобы записать первую работу.", "📖 Maintenance history is empty.\n\nTap “➕ Add service” to record the first job."],
  "💰 Учёт расходов на автомобиль.\n\nЗдесь можно добавлять расходы, смотреть историю и общую сумму.": ["💰 Көлік шығындарын есепке алу.\n\nМұнда шығындарды қосып, тарихы мен жалпы сомасын көруге болады.", "💰 Учёт расходов на автомобиль.\n\nЗдесь можно добавлять расходы, смотреть историю и общую сумму.", "💰 Vehicle expense tracking.\n\nAdd expenses and view their history and total."],
  "➕ Новая запись о расходе.\n\nВыбери категорию расхода.": ["➕ Жаңа шығын жазбасы.\n\nШығын санатын таңдаңыз.", "➕ Новая запись о расходе.\n\nВыбери категорию расхода.", "➕ New expense entry.\n\nChoose an expense category."],
  "Пока нет расходов для изменения или удаления.": ["Өзгертуге немесе жоюға арналған шығындар жоқ.", "Пока нет расходов для изменения или удаления.", "There are no expenses to edit or delete."],
  "📖 История расходов пока пуста.\n\nНажми «➕ Добавить расход», чтобы записать первую трату.": ["📖 Шығындар тарихы әзірге бос.\n\nАлғашқы шығынды тіркеу үшін «➕ Шығын қосу» түймесін басыңыз.", "📖 История расходов пока пуста.\n\nНажми «➕ Добавить расход», чтобы записать первую трату.", "📖 Expense history is empty.\n\nTap “➕ Add expense” to record the first one."],
  "📊 Пока нет записанных расходов.": ["📊 Әзірге тіркелген шығындар жоқ.", "📊 Пока нет записанных расходов.", "📊 No expenses have been recorded yet."],
  "⏰ Напоминания по автомобилю.\n\nЯ предупрежу тебя за 3 дня до события и повторю напоминание в сам день.": ["⏰ Көлікке қатысты еске салғыштар.\n\nОқиғадан 3 күн бұрын және сол күні ескертемін.", "⏰ Напоминания по автомобилю.\n\nЯ предупрежу тебя за 3 дня до события и повторю напоминание в сам день.", "⏰ Vehicle reminders.\n\nI'll remind you 3 days before an event and again on the day."],
  "📖 Активных напоминаний пока нет.\n\nНажми «➕ Добавить напоминание», чтобы создать первое.": ["📖 Белсенді еске салғыштар жоқ.\n\nБіріншісін жасау үшін «➕ Еске салғыш қосу» түймесін басыңыз.", "📖 Активных напоминаний пока нет.\n\nНажми «➕ Добавить напоминание», чтобы создать первое.", "📖 There are no active reminders.\n\nTap “➕ Add reminder” to create one."],
  "📋 Документы автомобиля. Здесь можно хранить сроки страховки, техосмотра, техпаспорта и водительского удостоверения.": ["📋 Көлік құжаттары. Мұнда сақтандыру, техникалық байқау, көлік тіркеу куәлігі және жүргізуші куәлігінің мерзімдерін сақтауға болады.", "📋 Документы автомобиля. Здесь можно хранить сроки страховки, техосмотра, техпаспорта и водительского удостоверения.", "📋 Vehicle documents. Keep track of insurance, inspection, registration, and driving licence expiry dates here."],
  "Выбери документ, который хочешь добавить.": ["Қосқыңыз келетін құжатты таңдаңыз.", "Выбери документ, который хочешь добавить.", "Choose the document you want to add."],
  "📖 Список документов пока пуст. Нажми «➕ Добавить документ», чтобы сохранить первый документ.": ["📖 Құжаттар тізімі әзірге бос. Бірінші құжатты сақтау үшін «➕ Құжат қосу» түймесін басыңыз.", "📖 Список документов пока пуст. Нажми «➕ Добавить документ», чтобы сохранить первый документ.", "📖 The document list is empty. Tap “➕ Add document” to save the first one."],
   "🔄 Выбери автомобиль, который сделать активным:\n\n": ["🔄 Белсенді еткіңіз келетін көлікті таңдаңыз:\n\n","🔄 Выбери автомобиль, который сделать активным:\n\n","🔄 Choose the vehicle to make active:\n\n"],
  "📖 История обслуживания:\n\n": ["📖 Қызмет көрсету тарихы:\n\n","📖 История обслуживания:\n\n","📖 Maintenance history:\n\n"],
  "📖 Последние расходы:\n\n": ["📖 Соңғы шығындар:\n\n","📖 Последние расходы:\n\n","📖 Recent expenses:\n\n"],
  "📊 Итоги расходов за всё время:\n\n": ["📊 Барлық уақыттағы шығындар қорытындысы:\n\n","📊 Итоги расходов за всё время:\n\n","📊 All-time expense totals:\n\n"],
  "📖 Твои напоминания:\n\n": ["📖 Еске салғыштарыңыз:\n\n","📖 Твои напоминания:\n\n","📖 Your reminders:\n\n"],
  "📖 Твои документы:\n\n": ["📖 Құжаттарыңыз:\n\n","📖 Твои документы:\n\n","📖 Your documents:\n\n"],
  "Состояние операции сброшено. Выбери нужный раздел.": ["Операция күйі тазартылды. Қажетті бөлімді таңдаңыз.","Состояние операции сброшено. Выбери нужный раздел.","Operation state has been reset. Choose a section."],
  "Не совсем понял. Выбери команду в меню или отправь /start.": ["Түсінбедім. Мәзірден пәрменді таңдаңыз немесе /start жіберіңіз.","Не совсем понял. Выбери команду в меню или отправь /start.","I didn't quite understand. Choose a menu command or send /start."],

  "➕ Новая запись об обслуживании.\n\nНапиши, какую работу выполнили.\n\nНапример: замена масла и масляного фильтра.\n\nДля отмены отправь /cancel.": ["➕ Қызмет көрсету бойынша жаңа жазба.\n\nҚандай жұмыс орындалғанын жазыңыз.\n\nМысалы: май мен май сүзгісін ауыстыру.\n\nБолдырмау үшін /cancel жіберіңіз.", "➕ Новая запись об обслуживании.\n\nНапиши, какую работу выполнили.\n\nНапример: замена масла и масляного фильтра.\n\nДля отмены отправь /cancel.", "➕ New maintenance entry.\n\nDescribe the work performed.\n\nFor example: oil and oil filter change.\n\nSend /cancel to cancel."],
  "➕ Добавим ещё один автомобиль.\n\nНапиши марку автомобиля (например, Mitsubishi). Для отмены отправь /cancel.": ["➕ Тағы бір көлік қосайық.\n\nКөліктің маркасын жазыңыз (мысалы, Mitsubishi). Болдырмау үшін /cancel жіберіңіз.", "➕ Добавим ещё один автомобиль.\n\nНапиши марку автомобиля (например, Mitsubishi). Для отмены отправь /cancel.", "➕ Let's add another vehicle.\n\nEnter the make (for example, Mitsubishi). Send /cancel to cancel."],
  "✏️ Изменяем данные активного автомобиля.\n\nНапиши марку автомобиля.": ["✏️ Белсенді көлік деректерін өзгертеміз.\n\nКөліктің маркасын жазыңыз.", "✏️ Изменяем данные активного автомобиля.\n\nНапиши марку автомобиля.", "✏️ Editing the active vehicle.\n\nEnter the vehicle make."],
  "Активный автомобиль не найден. Нажми «➕ Добавить автомобиль».": ["Белсенді көлік табылмады. «➕ Көлік қосу» түймесін басыңыз.", "Активный автомобиль не найден. Нажми «➕ Добавить автомобиль».", "Active vehicle not found. Tap “➕ Add vehicle”."],
  "Выбери категорию кнопкой: топливо, ремонт, запчасти или другое.": ["Санатты батырмамен таңдаңыз: жанармай, жөндеу, қосалқы бөлшектер немесе басқа.", "Выбери категорию кнопкой: топливо, ремонт, запчасти или другое.", "Choose a category using the buttons: fuel, repair, spare parts, or other."],
  "Напиши марку автомобиля (например, Mitsubishi). Для отмены отправь /cancel.": ["Көліктің маркасын жазыңыз (мысалы, Mitsubishi). Болдырмау үшін /cancel жіберіңіз.", "Напиши марку автомобиля (например, Mitsubishi). Для отмены отправь /cancel.", "Enter the vehicle make (for example, Mitsubishi). Send /cancel to cancel."],
  "Хорошо. Теперь напиши год выпуска автомобиля, например 2012.": ["Жақсы. Енді көліктің шыққан жылын жазыңыз, мысалы: 2012.", "Хорошо. Теперь напиши год выпуска автомобиля, например 2012.", "Good. Now enter the vehicle year, for example 2012."],
  "Какой двигатель установлен? Например: бензин 2.4 или дизель 3.2.": ["Қандай қозғалтқыш орнатылған? Мысалы: бензин 2.4 немесе дизель 3.2.", "Какой двигатель установлен? Например: бензин 2.4 или дизель 3.2.", "Which engine is installed? For example: petrol 2.4 or diesel 3.2."],
  "Укажи объём двигателя в литрах, например 2.4. Если не знаешь, напиши «нет».": ["Қозғалтқыш көлемін литрмен көрсетіңіз, мысалы 2.4. Білмесеңіз, «жоқ» деп жазыңыз.", "Укажи объём двигателя в литрах, например 2.4. Если не знаешь, напиши «нет».", "Enter the engine size in litres, for example 2.4. If unknown, type “no”."],
  "Какой сейчас пробег автомобиля? Напиши число в километрах.": ["Көліктің қазіргі жүрісі қанша? Километрмен санды жазыңыз.", "Какой сейчас пробег автомобиля? Напиши число в километрах.", "What is the vehicle's current mileage? Enter the number of kilometres."],
  "Напиши дату выполнения работы.\n\nНапример: 21.12.2026.": ["Жұмыстың орындалған күнін жазыңыз.\n\nМысалы: 21.12.2026.", "Напиши дату выполнения работы.\n\nНапример: 21.12.2026.", "Enter the date the work was performed.\n\nFor example: 21.12.2026."],
  "Укажи пробег автомобиля на момент обслуживания в километрах.": ["Қызмет көрсету кезіндегі көлік жүрісін километрмен көрсетіңіз.", "Укажи пробег автомобиля на момент обслуживания в километрах.", "Enter the vehicle mileage at the time of service in kilometres."],
  "Сколько стоило обслуживание в тенге?\n\nНапиши сумму цифрами. Если работа была бесплатной, напиши 0.": ["Қызмет көрсету қанша теңге тұрды?\n\nСоманы цифрмен жазыңыз. Егер жұмыс тегін болса, 0 деп жазыңыз.", "Сколько стоило обслуживание в тенге?\n\nНапиши сумму цифрами. Если работа была бесплатной, напиши 0.", "How much did the service cost in tenge?\n\nEnter the amount in digits. If it was free, enter 0."],
  "Добавить примечание?\n\nНапример: использовано масло 5W-30.\n\nЕсли примечаний нет, напиши «нет».": ["Ескертпе қосу керек пе?\n\nМысалы: 5W-30 майы қолданылды.\n\nЕскертпе болмаса, «жоқ» деп жазыңыз.", "Добавить примечание?\n\nНапример: использовано масло 5W-30.\n\nЕсли примечаний нет, напиши «нет».", "Add a note?\n\nFor example: 5W-30 oil used.\n\nIf there is no note, type “no”."]
 };
 const interfaceTranslation = interfaceTranslations[reply];
 if (interfaceTranslation) reply = interfaceTranslation[locale === "kk" ? 0 : locale === "en" ? 2 : 1];

 // Переводы пошаговых подсказок и проверок ввода.
 const workflowTranslations = {
  "Напиши текущий пробег целым числом в километрах.": [
    "Ағымдағы жүрісті километрмен бүтін сан түрінде жазыңыз.",
    "Напиши текущий пробег целым числом в километрах.",
    "Enter the current mileage as a whole number in kilometres."
  ],
  "На каком пробеге была последняя замена масла? Напиши число в километрах.": [
    "Май соңғы рет қандай жүрісте ауыстырылды? Километр санын жазыңыз.",
    "На каком пробеге была последняя замена масла? Напиши число в километрах.",
    "At what mileage was the oil last changed? Enter the number of kilometres."
  ],
  "Укажи интервал замены масла в километрах. Например: 8000.": [
    "Майды ауыстыру аралығын километрмен көрсетіңіз. Мысалы: 8000.",
    "Укажи интервал замены масла в километрах. Например: 8000.",
    "Enter the oil change interval in kilometres. For example: 8000."
  ],
  "Отправь 1, 2 или 3.": [
    "1, 2 немесе 3 санын жіберіңіз.",
    "Отправь 1, 2 или 3.",
    "Send 1, 2, or 3."
  ],
  "Напиши пробег целым числом, например 312600.": [
    "Жүрісті бүтін санмен жазыңыз, мысалы: 312600.",
    "Напиши пробег целым числом, например 312600.",
    "Enter the mileage as a whole number, for example 312600."
  ],
  "Укажи целый пробег замены масла, не превышающий текущий пробег автомобиля.": [
    "Май ауыстырылған кездегі жүрісті бүтін санмен көрсетіңіз. Ол көліктің ағымдағы жүрісінен аспауы керек.",
    "Укажи целый пробег замены масла, не превышающий текущий пробег автомобиля.",
    "Enter the whole-number mileage at the last oil change. It cannot exceed the vehicle's current mileage."
  ],
  "Укажи интервал целым числом от 1000 до 50000 км.": [
    "Аралықты 1000–50000 км диапазонындағы бүтін санмен көрсетіңіз.",
    "Укажи интервал целым числом от 1000 до 50000 км.",
    "Enter the interval as a whole number between 1,000 and 50,000 km."
  ],
  "Напиши номер автомобиля из списка или отправь /cancel.": [
    "Тізімдегі көліктің нөмірін жазыңыз немесе /cancel жіберіңіз.",
    "Напиши номер автомобиля из списка или отправь /cancel.",
    "Enter the vehicle number from the list or send /cancel."
  ],
  "Этот автомобиль уже недоступен. Открой смену автомобиля заново.": [
    "Бұл көлік енді қолжетімсіз. Көлікті ауыстыру бөлімін қайта ашыңыз.",
    "Этот автомобиль уже недоступен. Открой смену автомобиля заново.",
    "This vehicle is no longer available. Open vehicle switching again."
  ],
  "Напиши номер расхода из списка или отправь /cancel.": [
    "Тізімдегі шығын нөмірін жазыңыз немесе /cancel жіберіңіз.",
    "Напиши номер расхода из списка или отправь /cancel.",
    "Enter the expense number from the list or send /cancel."
  ],
  "Эта запись уже недоступна. Открой изменение расходов заново.": [
    "Бұл жазба енді қолжетімсіз. Шығындарды өзгерту бөлімін қайта ашыңыз.",
    "Эта запись уже недоступна. Открой изменение расходов заново.",
    "This entry is no longer available. Open expense editing again."
  ],
  "Укажи дату в формате ДД.ММ.ГГГГ, например 22.12.2026.": [
    "Күнді КК.АА.ЖЖЖЖ форматында көрсетіңіз, мысалы: 22.12.2026.",
    "Укажи дату в формате ДД.ММ.ГГГГ, например 22.12.2026.",
    "Enter the date as DD.MM.YYYY, for example 22.12.2026."
  ],
  "Такой даты не существует. Проверь её и напиши снова.": [
    "Мұндай күн жоқ. Күнді тексеріп, қайта жазыңыз.",
    "Такой даты не существует. Проверь её и напиши снова.",
    "That date does not exist. Check it and try again."
  ],
  "Укажи сумму расхода в тенге цифрами.": [
    "Шығын сомасын теңгемен цифрмен жазыңыз.",
    "Укажи сумму расхода в тенге цифрами.",
    "Enter the expense amount in tenge using digits."
  ],
  "Сумма должна быть больше нуля. Напиши её цифрами, например 15000.": [
    "Сома нөлден үлкен болуы керек. Цифрмен жазыңыз, мысалы: 15000.",
    "Сумма должна быть больше нуля. Напиши её цифрами, например 15000.",
    "The amount must be greater than zero. Enter digits, for example 15000."
  ],
  "На какую дату поставить напоминание?": [
    "Еске салғышты қай күнге қою керек?",
    "На какую дату поставить напоминание?",
    "What date should the reminder be set for?"
  ],
  "Дата уже прошла. Укажи сегодняшнюю или будущую дату.": [
    "Бұл күн өтіп кетті. Бүгінгі немесе болашақ күнді көрсетіңіз.",
    "Дата уже прошла. Укажи сегодняшнюю или будущую дату.",
    "That date has passed. Enter today’s date or a future date."
  ],
  "Укажи дату окончания действия документа в формате ДД.ММ.ГГГГ.": [
    "Құжаттың жарамдылық мерзімінің аяқталу күнін КК.АА.ЖЖЖЖ форматында көрсетіңіз.",
    "Укажи дату окончания действия документа в формате ДД.ММ.ГГГГ.",
    "Enter the document expiry date in DD.MM.YYYY format."
  ],
  "Укажи дату в формате ДД.ММ.ГГГГ или напиши «без срока».": [
    "Күнді КК.АА.ЖЖЖЖ форматында көрсетіңіз немесе «мерзімсіз» деп жазыңыз.",
    "Укажи дату в формате ДД.ММ.ГГГГ или напиши «без срока».",
    "Enter the date as DD.MM.YYYY or type “no expiry”."
  ],
  "Срок уже прошёл. Укажи сегодняшнюю или будущую дату.": [
    "Мерзімі өтіп кеткен. Бүгінгі немесе болашақ күнді көрсетіңіз.",
    "Срок уже прошёл. Укажи сегодняшнюю или будущую дату.",
    "The expiry date has passed. Enter today’s date or a future date."
  ],
  "Напиши год выпуска цифрами, например 2012.": [
    "Шығарылған жылын цифрмен жазыңыз, мысалы: 2012.",
    "Напиши год выпуска цифрами, например 2012.",
    "Enter the model year using digits, for example 2012."
  ],
  "Какой двигатель установлен? Например: бензин 2.4 или дизель 3.2.": [
    "Қандай қозғалтқыш орнатылған? Мысалы: бензин 2.4 немесе дизель 3.2.",
    "Какой двигатель установлен? Например: бензин 2.4 или дизель 3.2.",
    "Which engine is installed? For example: petrol 2.4 or diesel 3.2."
  ],
  "Какой сейчас пробег автомобиля? Напиши число в километрах.": [
    "Көліктің қазіргі жүрісі қанша? Километр санын жазыңыз.",
    "Какой сейчас пробег автомобиля? Напиши число в километрах.",
    "What is the vehicle’s current mileage? Enter the number of kilometres."
  ],
  "Напиши пробег целым числом километров, например 185000.": [
    "Жүрісті километрмен бүтін сан түрінде жазыңыз, мысалы: 185000.",
    "Напиши пробег целым числом километров, например 185000.",
    "Enter the mileage as a whole number of kilometres, for example 185000."
  ]
,
  "Напиши название напоминания (не более 120 символов).": ["Еске салғыш атауын жазыңыз (120 таңбадан аспасын).","Напиши название напоминания (не более 120 символов).","Enter a reminder title (up to 120 characters)."],
  "Укажи дату в формате ДД.ММ.ГГГГ, например 25.12.2026.": ["Күнді КК.АА.ЖЖЖЖ форматында көрсетіңіз, мысалы: 25.12.2026.","Укажи дату в формате ДД.ММ.ГГГГ, например 25.12.2026.","Enter the date as DD.MM.YYYY, for example 25.12.2026."],
  "Выбери документ одной из кнопок.": ["Құжатты батырмалардың бірін басып таңдаңыз.","Выбери документ одной из кнопок.","Choose a document using one of the buttons."],
  "Добавить примечание? Например: номер полиса или серия документа.\n\nЕсли примечаний нет, напиши «нет».": ["Ескертпе қосу керек пе? Мысалы: полис нөмірі немесе құжат сериясы.\n\nЕскертпе болмаса, «жоқ» деп жазыңыз.","Добавить примечание? Например: номер полиса или серия документа.\n\nЕсли примечаний нет, напиши «нет».","Add a note? For example, the policy number or document series.\n\nIf there is no note, type “no”."],
  "Укажи дату в формате ДД.ММ.ГГГГ или напиши «без срока».": ["Күнді КК.АА.ЖЖЖЖ форматында көрсетіңіз немесе «мерзімсіз» деп жазыңыз.","Укажи дату в формате ДД.ММ.ГГГГ или напиши «без срока».","Enter the date as DD.MM.YYYY or type “no expiry”."],
  "Хорошо. Теперь напиши год выпуска автомобиля, например 2012.": ["Жақсы. Енді көліктің шығарылған жылын жазыңыз, мысалы: 2012.","Хорошо. Теперь напиши год выпуска автомобиля, например 2012.","Good. Now enter the vehicle's model year, for example 2012."],
  "Укажи объём двигателя в литрах, например 2.4. Если не знаешь, напиши «нет».": ["Қозғалтқыш көлемін литрмен көрсетіңіз, мысалы: 2.4. Білмесеңіз, «жоқ» деп жазыңыз.","Укажи объём двигателя в литрах, например 2.4. Если не знаешь, напиши «нет».","Enter the engine size in litres, for example 2.4. If you don't know, type “no”."],
  "Напиши объём числом, например 2.4, или слово «нет».": ["Көлемді санмен жазыңыз, мысалы: 2.4 немесе «жоқ» деп жазыңыз.","Напиши объём числом, например 2.4, или слово «нет».","Enter the engine size as a number, for example 2.4, or type “no”."],
  "Напиши дату выполнения работы.\n\nНапример: 21.12.2026.": ["Жұмыстың орындалған күнін жазыңыз.\n\nМысалы: 21.12.2026.","Напиши дату выполнения работы.\n\nНапример: 21.12.2026.","Enter the date the work was completed.\n\nFor example: 21.12.2026."],
  "Укажи пробег автомобиля на момент обслуживания в километрах.": ["Қызмет көрсету кезіндегі көлік жүрісін километрмен көрсетіңіз.","Укажи пробег автомобиля на момент обслуживания в километрах.","Enter the vehicle mileage at the time of service in kilometres."],
  "Напиши пробег целым числом, например 185000.": ["Жүрісті бүтін санмен жазыңыз, мысалы: 185000.","Напиши пробег целым числом, например 185000.","Enter the mileage as a whole number, for example 185000."],
  "Сколько стоило обслуживание в тенге?\n\nНапиши сумму цифрами. Если работа была бесплатной, напиши 0.": ["Қызмет көрсету қанша теңге тұрды?\n\nСоманы цифрмен жазыңыз. Егер жұмыс тегін болса, 0 деп жазыңыз.","Сколько стоило обслуживание в тенге?\n\nНапиши сумму цифрами. Если работа была бесплатной, напиши 0.","How much did the service cost in tenge?\n\nEnter the amount using digits. If it was free, enter 0."],
  "Напиши стоимость цифрами, например 15000.": ["Құнын цифрмен жазыңыз, мысалы: 15000.","Напиши стоимость цифрами, например 15000.","Enter the cost using digits, for example 15000."],
  "Добавить примечание?\n\nНапример: использовано масло 5W-30.\n\nЕсли примечаний нет, напиши «нет».": ["Ескертпе қосу керек пе?\n\nМысалы: 5W-30 майы қолданылды.\n\nЕскертпе болмаса, «жоқ» деп жазыңыз.","Добавить примечание?\n\nНапример: использовано масло 5W-30.\n\nЕсли примечаний нет, напиши «нет».","Add a note?\n\nFor example: 5W-30 oil used.\n\nIf there is no note, type “no”."],  "Напиши, какую работу выполнили.\n\nНапример: замена масла и масляного фильтра.\n\nДля отмены отправь /cancel.": ["Қандай жұмыс орындалғанын жазыңыз.\n\nМысалы: май мен май сүзгісін ауыстыру.\n\nБас тарту үшін /cancel жіберіңіз.","Напиши, какую работу выполнили.\n\nНапример: замена масла и масляного фильтра.\n\nДля отмены отправь /cancel.","Describe the work performed.\n\nFor example: engine oil and oil filter change.\n\nSend /cancel to cancel."],
  "Напиши, о чём напомнить.\n\nНапример: замена масла, техосмотр или окончание страховки.\n\nДля отмены отправь /cancel.": ["Не туралы еске салу керегін жазыңыз.\n\nМысалы: май ауыстыру, техникалық байқау немесе сақтандыру мерзімінің аяқталуы.\n\nБас тарту үшін /cancel жіберіңіз.","Напиши, о чём напомнить.\n\nНапример: замена масла, техосмотр или окончание страховки.\n\nДля отмены отправь /cancel.","What should I remind you about?\n\nFor example: oil change, vehicle inspection, or insurance expiry.\n\nSend /cancel to cancel."],
  "На какую дату поставить напоминание?\n\nУкажи дату в формате ДД.ММ.ГГГГ. Например: 25.12.2026.": ["Еске салғышты қай күнге қою керек?\n\nКүнді КК.АА.ЖЖЖЖ форматында көрсетіңіз. Мысалы: 25.12.2026.","На какую дату поставить напоминание?\n\nУкажи дату в формате ДД.ММ.ГГГГ. Например: 25.12.2026.","What date should the reminder be set for?\n\nEnter the date as DD.MM.YYYY. For example: 25.12.2026."],
  "Укажи дату расхода в формате ДД.ММ.ГГГГ.\n\nНапример: 22.12.2026.": ["Шығын күнін КК.АА.ЖЖЖЖ форматында көрсетіңіз.\n\nМысалы: 22.12.2026.","Укажи дату расхода в формате ДД.ММ.ГГГГ.\n\nНапример: 22.12.2026.","Enter the expense date as DD.MM.YYYY.\n\nFor example: 22.12.2026."],
  "Укажи сумму расхода в тенге цифрами.\n\nНапример: 15000.": ["Шығын сомасын теңгемен цифрмен жазыңыз.\n\nМысалы: 15000.","Укажи сумму расхода в тенге цифрами.\n\nНапример: 15000.","Enter the expense amount in tenge using digits.\n\nFor example: 15000."],
  "Добавить комментарий? Например: 40 литров, АИ-92.\n\nЕсли комментария нет, напиши «нет».": ["Түсініктеме қосу керек пе? Мысалы: 40 литр, АИ-92.\n\nТүсініктеме болмаса, «жоқ» деп жазыңыз.","Добавить комментарий? Например: 40 литров, АИ-92.\n\nЕсли комментария нет, напиши «нет».","Add a comment? For example: 40 litres, AI-92.\n\nIf there is no comment, type “no”."],
  "Выбери категорию кнопкой или напиши её название. Можно также написать «оставить».": ["Санатты батырмамен таңдаңыз немесе атауын жазыңыз. Сондай-ақ «қалдыру» деп жазуға болады.","Выбери категорию кнопкой или напиши её название. Можно также написать «оставить».","Choose a category using a button or type its name. You can also type “keep”."],
  "Укажи новую дату в формате ДД.ММ.ГГГГ или напиши «оставить».": ["Жаңа күнді КК.АА.ЖЖЖЖ форматында көрсетіңіз немесе «қалдыру» деп жазыңыз.","Укажи новую дату в формате ДД.ММ.ГГГГ или напиши «оставить».","Enter the new date as DD.MM.YYYY or type “keep”."],
  "Укажи новую сумму в тенге или напиши «оставить».": ["Жаңа соманы теңгемен көрсетіңіз немесе «қалдыру» деп жазыңыз.","Укажи новую сумму в тенге или напиши «оставить».","Enter the new amount in tenge or type “keep”."],
  "Добавить новый комментарий? Напиши его, «нет» чтобы очистить или «оставить» чтобы сохранить прежний.": ["Жаңа түсініктеме қосу керек пе? Оны жазыңыз, өшіру үшін «жоқ», ал бұрынғысын сақтау үшін «қалдыру» деп жазыңыз.","Добавить новый комментарий? Напиши его, «нет» чтобы очистить или «оставить» чтобы сохранить прежний.","Add a new comment? Enter it, type “no” to clear it, or “keep” to retain the previous one."],
  "Укажи дату расхода в формате ДД.ММ.ГГГГ.": ["Шығын күнін КК.АА.ЖЖЖЖ форматында көрсетіңіз.","Укажи дату расхода в формате ДД.ММ.ГГГГ.","Enter the expense date as DD.MM.YYYY."],
 

  "Укажи дату в формате ДД.ММ.ГГГГ или напиши «оставить».": ["Күнді КК.АА.ЖЖЖЖ форматында көрсетіңіз немесе «қалдыру» деп жазыңыз.", "Укажи дату в формате ДД.ММ.ГГГГ или напиши «оставить».", "Enter the date as DD.MM.YYYY or type “keep”."],
  "Сумма должна быть больше нуля. Напиши сумму или «оставить».": ["Сома нөлден үлкен болуы керек. Соманы жазыңыз немесе «қалдыру» деп жазыңыз.", "Сумма должна быть больше нуля. Напиши сумму или «оставить».", "The amount must be greater than zero. Enter the amount or type “keep”."],
  "Не удалось обновить запись: возможно, она уже удалена.": ["Жазбаны жаңарту мүмкін болмады: ол жойылған болуы мүмкін.", "Не удалось обновить запись: возможно, она уже удалена.", "Could not update the entry: it may have been deleted."],
  "Эта запись уже недоступна. Открой удаление расходов заново.": ["Бұл жазба енді қолжетімсіз. Шығындарды жою бөлімін қайта ашыңыз.", "Эта запись уже недоступна. Открой удаление расходов заново.", "This entry is no longer available. Open expense deletion again."],
  "Удаление отменено. Запись сохранена.": ["Жою тоқтатылды. Жазба сақталды.", "Удаление отменено. Запись сохранена.", "Deletion cancelled. Entry saved."],
  "Удаление отменено: для безопасности нужно ответить «да» или «нет».": ["Жою тоқтатылды: қауіпсіздік үшін «иә» немесе «жоқ» деп жауап беріңіз.", "Удаление отменено: для безопасности нужно ответить «да» или «нет».", "Deletion cancelled: for safety, reply “yes” or “no”."],
  "Укажи дату окончания действия документа в формате ДД.ММ.ГГГГ.\n\nЕсли у документа нет срока окончания (например, техпаспорт), напиши «без срока».": ["Құжаттың жарамдылық мерзімінің аяқталу күнін КК.АА.ЖЖЖЖ форматында көрсетіңіз.\n\nЕгер құжаттың аяқталу мерзімі болмаса (мысалы, көлік тіркеу куәлігі), «мерзімсіз» деп жазыңыз.", "Укажи дату окончания действия документа в формате ДД.ММ.ГГГГ.\n\nЕсли у документа нет срока окончания (например, техпаспорт), напиши «без срока».", "Enter the document expiry date as DD.MM.YYYY.\n\nIf the document has no expiry date (for example, vehicle registration), type “no expiry”."],
  "Укажи дату в формате ДД.ММ.ГГГГ, например 21.12.2026.": ["Күнді КК.АА.ЖЖЖЖ форматында көрсетіңіз, мысалы: 21.12.2026.", "Укажи дату в формате ДД.ММ.ГГГГ, например 21.12.2026.", "Enter the date as DD.MM.YYYY, for example 21.12.2026."],
  "Такой даты не существует. Проверь дату и напиши её в формате ДД.ММ.ГГГГ.": ["Мұндай күн жоқ. Күнді тексеріп, КК.АА.ЖЖЖЖ форматында қайта жазыңыз.", "Такой даты не существует. Проверь дату и напиши её в формате ДД.ММ.ГГГГ.", "That date does not exist. Check it and enter it again as DD.MM.YYYY."]
 };
 const workflowTranslation = workflowTranslations[reply];
 if (workflowTranslation) reply = workflowTranslation[locale === "kk" ? 0 : locale === "en" ? 2 : 1];

 // Локализация подписей в динамических карточках и подтверждениях.
 const dynamicLabels = [
 ["Напиши номер автомобиля.","Көліктің нөмірін жазыңыз.","Enter the vehicle number."],
 ["Чтобы изменить данные, нажми «✏️ Изменить автомобиль».","Деректерді өзгерту үшін «✏️ Көлікті өзгерту» түймесін басыңыз.","To edit the details, tap “✏️ Edit vehicle”."],
 ["У тебя пока нет автомобилей. Нажми «➕ Добавить автомобиль».","Әзірге көлігіңіз жоқ. «➕ Көлік қосу» түймесін басыңыз.","You do not have any vehicles yet. Tap “➕ Add vehicle”."],
 ["— сейчас выбран","— қазір таңдалған","— currently selected"],
 ["Без марки","Маркасы көрсетілмеген","No make"],
 ["Текущий пробег: ","Ағымдағы жүріс: ","Current mileage: "],["Последняя замена масла: ","Май соңғы рет ауыстырылған жүріс: ","Last oil change: "],["Интервал замены: ","Ауыстыру аралығы: ","Change interval: "],["Следующая замена: ","Келесі ауыстыру: ","Next change: "],["Предупреждение за 500 км: ","500 км қалғанда ескерту: ","Warning at 500 km before: "],["Отправь цифру действия:","Әрекет нөмірін жіберіңіз:","Send the action number:"],["изменить текущий пробег","ағымдағы жүрісті өзгерту","change current mileage"],["указать пробег последней замены масла","май соңғы ауыстырылған кездегі жүрісті көрсету","set mileage at last oil change"],["задать интервал замены масла","май ауыстыру аралығын орнату","set oil change interval"],["Категория: ","Санат: ","Category: "],["Дата: ","Күні: ","Date: "],["Сумма: ","Сома: ","Amount: "],["Комментарий: ","Түсініктеме: ","Comment: "],["Примечание: ","Ескертпе: ","Note: "],["Всего: ","Барлығы: ","Total: "],["Событие: ","Оқиға: ","Event: "],["Документ: ","Құжат: ","Document: "],["Срок действия: ","Жарамдылық мерзімі: ","Expiry date: "],["Пробег: ","Жүріс: ","Mileage: "],["Стоимость: ","Құны: ","Cost: "],["Марка: ","Маркасы: ","Make: "],["Модель: ","Моделі: ","Model: "],["Год выпуска: ","Шыққан жылы: ","Year: "],["Двигатель: ","Қозғалтқыш: ","Engine: "],["Объём двигателя: ","Қозғалтқыш көлемі: ","Engine size: "],["Готово! 🚙 Автомобиль сохранён.","Дайын! 🚙 Көлік сақталды.","Done! 🚙 Vehicle saved."],["✅ Расход сохранён!","✅ Шығын сақталды!","✅ Expense saved!"],["✅ Расход обновлён!","✅ Шығын жаңартылды!","✅ Expense updated!"],["✅ Документ сохранён!","✅ Құжат сақталды!","✅ Document saved!"],["✅ Напоминание сохранено!","✅ Еске салғыш сақталды!","✅ Reminder saved!"],["✅ Запись об обслуживании сохранена!","✅ Қызмет көрсету жазбасы сақталды!","✅ Maintenance entry saved!"],["Удалить эту запись?","Бұл жазбаны жоясыз ба?","Delete this entry?"],["Удаление отменено. Запись сохранена.","Жою тоқтатылды. Жазба сақталды.","Deletion cancelled. Entry saved."],["Удаление отменено: для безопасности нужно ответить «да» или «нет».","Жою тоқтатылды: қауіпсіздік үшін «иә» немесе «жоқ» деп жауап беріңіз.","Deletion cancelled: for safety, reply “yes” or “no”."],["⛽ Топливо","⛽ Жанармай","⛽ Fuel"],["🔧 Ремонт","🔧 Жөндеу","🔧 Repair"],["🔩 Запчасти","🔩 Қосалқы бөлшектер","🔩 Spare parts"],["📦 Другое","📦 Басқа","📦 Other"],["🛡️ Страховка","🛡️ Сақтандыру","🛡️ Insurance"],["🔍 Техосмотр","🔍 Техникалық байқау","🔍 Inspection"],["📄 Техпаспорт автомобиля","📄 Көлік тіркеу куәлігі","📄 Vehicle registration"],["🪪 Водительское удостоверение","🪪 Жүргізуші куәлігі","🪪 Driver’s license"],
 ["📏 Пробег — ","📏 Жүріс — ","📏 Mileage — "],
 ["🔄 Выбери автомобиль, который сделать активным:","🔄 Белсенді еткіңіз келетін көлікті таңдаңыз:","🔄 Choose the vehicle to make active:"],
 ["🚗 Активный автомобиль:","🚗 Белсенді көлік:","🚗 Active vehicle:"],
 ["Год: ","Шыққан жылы: ","Year: "],
 ["Текущий пробег обновлён: ","Ағымдағы жүріс жаңартылды: ","Current mileage updated: "],
 ["Пробег последней замены масла сохранён: ","Май соңғы ауыстырылған жүріс сақталды: ","Last oil change mileage saved: "],
 ["Интервал замены масла сохранён: ","Май ауыстыру аралығы сақталды: ","Oil change interval saved: "],
 ["Активный автомобиль изменён:","Белсенді көлік өзгертілді:","Active vehicle changed:"],
 ["Выбрана запись: ","Таңдалған жазба: ","Selected entry: "],
 ["Записал марку: ","Маркасы жазылды: ","Make recorded: "],
 ["Теперь напиши модель автомобиля.","Енді көлік моделін жазыңыз.","Now enter the vehicle model."]];
 if (locale !== "ru") {
  const translated = value => locale === "kk" ? value[0] : value[1];
  const categoryNames = {
   "⛽ Топливо": ["⛽ Жанармай", "⛽ Fuel"],
   "🔧 Ремонт": ["🔧 Жөндеу", "🔧 Repair"],
   "🔩 Запчасти": ["🔩 Қосалқы бөлшектер", "🔩 Spare parts"],
   "📦 Другое": ["📦 Басқа", "📦 Other"]
  };
  const documentNames = {
   "🛡️ Страховка": ["🛡️ Сақтандыру", "🛡️ Insurance"],
   "🔍 Техосмотр": ["🔍 Техникалық байқау", "🔍 Inspection"],
   "📄 Техпаспорт автомобиля": ["📄 Көлік тіркеу куәлігі", "📄 Vehicle registration"],
   "🪪 Водительское удостоверение": ["🪪 Жүргізуші куәлігі", "🪪 Driver's license"]
  };
  const categoryPrefix = locale === "kk" ? "Санат: " : "Category: ";
  const documentPrefix = locale === "kk" ? "Құжат: " : "Document: ";
  const expiryPrefix = locale === "kk" ? "Жарамдылық мерзімі: " : "Expiry date: ";
  const statusValues = {
   "не указан": locale === "kk" ? "көрсетілмеген" : "not set",
   "не указана": locale === "kk" ? "көрсетілмеген" : "not set",
   "не задан": locale === "kk" ? "орнатылмаған" : "not set",
   "не рассчитана": locale === "kk" ? "есептелмеген" : "not calculated",
   "неизвестно": locale === "kk" ? "белгісіз" : "unknown",
   "без срока": locale === "kk" ? "мерзімсіз" : "no expiry"
  };
  reply = reply.split("\n").map(line => {
   const singleVehiclePrefix = "У тебя пока только один автомобиль — ";
   if (line.startsWith(singleVehiclePrefix)) {
    line = (locale === "kk" ? "Сізде әзірге бір ғана көлік бар — " : "You only have one vehicle so far — ") + line.slice(singleVehiclePrefix.length);
   }
   for (const [ru, kk, en] of dynamicLabels) {
    const target = locale === "kk" ? kk : en;
    if (ru.endsWith(": ") && line.startsWith(ru)) {
     line = target + line.slice(ru.length);
    } else if (line === ru) {
     line = target;
    }
   }
   if (line.startsWith("Категория: ") || line.startsWith(categoryPrefix)) {
    const value = line.slice(line.indexOf(": ") + 2);
    if (categoryNames[value]) line = categoryPrefix + translated(categoryNames[value]);
   }
   if (line.startsWith("Документ: ") || line.startsWith(documentPrefix)) {
    const value = line.slice(line.indexOf(": ") + 2);
    if (documentNames[value]) line = documentPrefix + translated(documentNames[value]);
   }
   if (line.startsWith("Срок действия: ") || line.startsWith(expiryPrefix)) {
    const value = line.slice(line.indexOf(": ") + 2);
    if (statusValues[value]) line = expiryPrefix + statusValues[value];
   }
   const fieldPrefixes = [
    "Ағымдағы жүріс: ", "Current mileage: ", "Текущий пробег: ",
    "Май соңғы рет ауыстырылған жүріс: ", "Last oil change: ", "Последняя замена масла: ",
    "Ауыстыру аралығы: ", "Change interval: ", "Интервал замены: ",
    "Келесі ауыстыру: ", "Next change: ", "Следующая замена: ",
    "Жүріс: ", "Mileage: ", "Пробег: "
   ];
   for (const prefix of fieldPrefixes) {
    if (line.startsWith(prefix)) {
     const value = line.slice(prefix.length);
     if (statusValues[value]) line = prefix + statusValues[value];
     break;
    }
   }
   if (/^\d+\s*[—-]\s*/.test(line)) {
    for (const [ru, kk, en] of dynamicLabels) {
     if (!ru.endsWith(": ") && line.includes(ru)) {
      line = line.replace(ru, locale === "kk" ? kk : en);
     }
    }
   }
   return line;
  }).join("\n");
 }
 
 // Сохраняем готовый ответ до отправки: при сбое Telegram сможет повторно получить его.
 if (updateId !== null) {
 await env.DB.prepare(
 "UPDATE processed_updates SET chat_id = ?, response_text = ?, response_markup = ? WHERE update_id = ?"
 ).bind(String(chatId), reply, JSON.stringify(keyboard), updateId).run();
 }

 // Все изменения в базе и сохранение ответа для повтора завершены.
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

 // Храним ключи идемпотентности ограниченное время, чтобы таблица не росла бесконечно.
 try {
      await env.DB.prepare(
        "DELETE FROM processed_updates WHERE processed_at < datetime('now', '-30 days')"
      ).run();
    } catch (error) {
      console.error("Не удалось очистить старые processed_updates:", error);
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
        throw new Error("Не удалось отправить уведомление о документе: " + (result.description || response.status));
      }
      await env.DB.prepare(
        "UPDATE documents SET " + flagColumn + " = 1 WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
      ).bind(item.id, item.telegram_id, item.vehicle_id).run();
    };

    const localizedDocumentName = (name, lang) => {
      const names = {
        "🛡️ Страховка": ["🛡️ Сақтандыру", "🛡️ Страховка", "🛡️ Insurance"],
        "🔍 Техосмотр": ["🔍 Техникалық байқау", "🔍 Техосмотр", "🔍 Inspection"],
        "📄 Техпаспорт автомобиля": ["📄 Көлік тіркеу куәлігі", "📄 Техпаспорт автомобиля", "📄 Vehicle registration"],
        "🪪 Водительское удостоверение": ["🪪 Жүргізуші куәлігі", "🪪 Водительское удостоверение", "🪪 Driver's license"]
      };
      const values = names[name];
      return values ? values[lang === "kk" ? 0 : lang === "en" ? 2 : 1] : name;
    };

    const expiringDocuments = await env.DB.prepare(
      "SELECT d.id, d.telegram_id, d.vehicle_id, d.document_type, d.expiry_date, COALESCE(p.language, 'ru') AS language FROM documents d JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = d.telegram_id WHERE d.expiry_date = ? AND d.notified_before = 0"
    ).bind(plusThree).all();

    for (const item of (expiringDocuments.results || [])) {
      try {
        const [year, month, day] = item.expiry_date.split("-");
        await sendDocumentNotice(
          item,
          (item.language === "kk" ? "⏰ Құжаттың қолданылу мерзімі 3 күннен кейін аяқталады!" : item.language === "en" ? "⏰ This document expires in 3 days!" : "⏰ Через 3 дня заканчивается срок действия документа!") + "\n\n" + localizedDocumentName(item.document_type, item.language) +
            (item.language === "kk" ? "\nАяқталу күні: " : item.language === "en" ? "\nExpiry date: " : "\nДата окончания: ") + day + "." + month + "." + year +
            (item.language === "kk" ? "\n\nҰзарту қажет пе, тексеріңіз." : item.language === "en" ? "\n\nCheck whether it needs renewal." : "\n\nПроверь, нужно ли его продлить."),
          "notified_before"
        );
      } catch (error) {
        console.error("Ошибка отправки предварительного уведомления о документе:", error);
      }
    }

    const documentsDue = await env.DB.prepare(
      "SELECT d.id, d.telegram_id, d.vehicle_id, d.document_type, d.expiry_date, COALESCE(p.language, 'ru') AS language FROM documents d JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = d.telegram_id WHERE d.expiry_date = ? AND d.notified_on_day = 0"
    ).bind(today).all();

    for (const item of (documentsDue.results || [])) {
      try {
        const [year, month, day] = item.expiry_date.split("-");
        await sendDocumentNotice(
          item,
          (item.language === "kk" ? "🔔 Бүгін құжаттың қолданылу мерзімі аяқталады!" : item.language === "en" ? "🔔 This document expires today!" : "🔔 Сегодня заканчивается срок действия документа!") + "\n\n" + localizedDocumentName(item.document_type, item.language) +
            (item.language === "kk" ? "\nАяқталу күні: " : item.language === "en" ? "\nExpiry date: " : "\nДата окончания: ") + day + "." + month + "." + year +
            (item.language === "kk" ? "\n\nҚұжатты тексеруді немесе ұзартуды ұмытпаңыз." : item.language === "en" ? "\n\nRemember to check or renew it." : "\n\nНе забудь проверить или продлить документ."),
          "notified_on_day"
        );
      } catch (error) {
        console.error("Ошибка отправки напоминания в день окончания документа:", error);
      }
    }

    const upcoming = await env.DB.prepare(
      "SELECT r.id, r.telegram_id, r.vehicle_id, r.title, r.reminder_date, COALESCE(p.language, 'ru') AS language FROM reminders r JOIN vehicles v ON v.id = r.vehicle_id AND v.telegram_id = r.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = r.telegram_id WHERE r.reminder_date = ? AND r.notified_before = 0"
    ).bind(plusThree).all();

    for (const item of (upcoming.results || [])) {
      try {
        const [year, month, day] = item.reminder_date.split("-");
        await sendReminder(
          item,
          (item.language === "kk" ? "⏰ 3 күннен кейін еске салу!" : item.language === "en" ? "⏰ Reminder in 3 days!" : "⏰ Напоминание через 3 дня!") + "\n\n" + item.title +
            (item.language === "kk" ? "\nКүні: " : item.language === "en" ? "\nDate: " : "\nДата: ") + day + "." + month + "." + year +
            (item.language === "kk" ? "\n\nДайындалуға уақытыңыз бар." : item.language === "en" ? "\n\nYou have time to prepare." : "\n\nЕсть время подготовиться."),
          "notified_before"
        );
      } catch (error) {
        console.error("Ошибка отправки предварительного напоминания:", error);
      }
    }

    const due = await env.DB.prepare(
      "SELECT r.id, r.telegram_id, r.vehicle_id, r.title, r.reminder_date, COALESCE(p.language, 'ru') AS language FROM reminders r JOIN vehicles v ON v.id = r.vehicle_id AND v.telegram_id = r.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = r.telegram_id WHERE r.reminder_date = ? AND r.notified_on_day = 0"
    ).bind(today).all();

    for (const item of (due.results || [])) {
      try {
        await sendReminder(
          item,
          (item.language === "kk" ? "🔔 Бүгін жоспарланған оқиға бар!" : item.language === "en" ? "🔔 An event is scheduled for today!" : "🔔 Сегодня запланировано событие!") + "\n\n" + item.title +
            (item.language === "kk" ? "\nҰмытпаңыз!" : item.language === "en" ? "\nDon't forget!" : "\nНе забудь!"),
          "notified_on_day"
        );
      } catch (error) {
        console.error("Ошибка отправки напоминания на день события:", error);
      }
    }
  }
};
