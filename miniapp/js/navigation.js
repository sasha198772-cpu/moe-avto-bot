import { renderGarage } from "./screens/garage.js";
import {
  getBootstrap, getVehicleDashboard, switchActiveVehicle, createVehicle, updateVehicle, getVehiclePhoto, uploadVehiclePhoto,
  createExpense, updateExpense, deleteExpense, createMaintenance, createReminder, updateReminder, deleteReminder, updateMileage, submitVoiceCommand,
  createDocument, updateDocument, deleteDocument, getDocumentHistory, updateOilSettings, deleteOilSettings
} from "./api.js";
import { renderDocuments } from "./screens/documents.js";
import { renderFinance } from "./screens/finance.js";
import { renderService, initServiceFilters } from "./screens/service.js";
import { renderReminders, initReminderCalendar } from "./screens/reminders.js";
import { renderProfile, initProfileSettings, applySavedAppearance } from "./screens/profile.js";
import { renderPlaceholder } from "./screens/placeholder.js";

const titles = {
  garage: "Мой гараж",
  finance: "Финансы",
  service: "Сервисная история",
  reminders: "Напоминания",
  documents: "Документы",
  profile: "Профиль"
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function todayISO() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function toDotDate(value) {
  const [year, month, day] = String(value || "").split("-");
  return day && month && year ? `${day}.${month}.${year}` : "";
}

function fromDotDate(value) {
  const match = String(value || "").match(/^([0-9]{2})\.([0-9]{2})\.([0-9]{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : todayISO();
}

function expenseCategoryKey(value) {
  const name = String(value || "").toLocaleLowerCase("ru");
  if (/топлив|бензин|дизел|fuel|gasoline/.test(name)) return "fuel";
  if (/ходов|подвес|амортиз|шаров|рычаг|сайлент|стойк|suspension/.test(name)) return "suspension";
  if (/запчаст|детал|parts|spare/.test(name)) return "parts";
  if (/ремонт|repair/.test(name)) return "repair";
  return "other";
}

function actionFormMarkup(action, vehicle, record = null) {
  const mileage = Number(vehicle?.mileage) || 0;
  const today = todayISO();
  const expenseRecord = action === "expense-edit" ? (record || {}) : {};
  const selectedCategory = expenseCategoryKey(expenseRecord.category);
  const expenseDate = expenseRecord.expense_date ? fromDotDate(expenseRecord.expense_date) : today;
  const expenseFields = `
    <label>Категория
      <select name="category" required>
        <option value="🔧 Ремонт" ${selectedCategory === "repair" ? "selected" : ""}>🔧 Ремонт</option>
        <option value="🔩 Запчасти" ${selectedCategory === "parts" ? "selected" : ""}>🔩 Запчасти</option>
        <option value="🛞 Ходовка" ${selectedCategory === "suspension" ? "selected" : ""}>🛞 Ходовка</option>
        <option value="📦 Другое" ${selectedCategory === "other" ? "selected" : ""}>📦 Другое</option>
        <option value="⛽ Топливо" ${selectedCategory === "fuel" ? "selected" : ""}>⛽ Топливо</option>
      </select>
    </label>
    <label>Дата<input name="date" type="date" required value="${expenseDate}"></label>
    <label>Сумма, ₸<input name="amount" type="number" min="1" step="1" required inputmode="numeric" placeholder="15000" value="${expenseRecord.amount ? Number(expenseRecord.amount) : ""}"></label>
    <label>Комментарий<textarea name="notes" rows="2" maxlength="500" placeholder="Необязательно">${escapeHtml(expenseRecord.notes || "")}</textarea></label>`;
  const fields = {
    expense: {
      title: "Добавить расход",
      fields: expenseFields
    },
    "expense-edit": {
      title: "Редактировать расход",
      fields: expenseFields
    },
    "oil-edit": {
      title: "Данные о масле",
      fields: `
        <input type="hidden" name="oil_type" value="${record?.oilType === "transmission" ? "transmission" : "engine"}">
        <label>Вид масла<select disabled>
          <option value="engine" ${record?.oilType !== "transmission" ? "selected" : ""}>Двигатель</option>
          <option value="transmission" ${record?.oilType === "transmission" ? "selected" : ""}>Коробка передач</option>
        </select></label>
        <label>Дата последней замены<input name="oil_date" type="date" required value="${record?.oilDate || today}"></label>
        <label>Пробег при замене, км<input name="oil_mileage" type="number" min="0" max="${mileage}" step="1" required inputmode="numeric" value="${record?.oilMileage !== "" && Number.isSafeInteger(Number(record?.oilMileage)) ? Number(record.oilMileage) : mileage}"></label>
        <label>Интервал замены, км<input name="oil_interval" type="number" min="1000" max="50000" step="500" required inputmode="numeric" value="${Number.isInteger(Number(record?.oilInterval)) && Number(record.oilInterval) >= 1000 ? Number(record.oilInterval) : 8000}"></label>
        <label>Примечание / марка масла<textarea name="oil_notes" rows="2" maxlength="500" placeholder="Например: Mobil 1 ESP 5W-30">${escapeHtml(record?.oilNotes || "")}</textarea></label>
        <p class="form-hint">Изменится только выбранный вид масла. Второй расчёт останется без изменений.</p>`
    },
    "oil-add": {
      title: "Добавить данные о масле",
      fields: `
        <label>Вид масла<select name="oil_type" required>
          <option value="" ${!record?.oilType ? "selected" : ""} disabled>Выберите двигатель или коробку</option>
          <option value="engine" ${record?.oilType === "engine" ? "selected" : ""}>Двигатель</option>
          <option value="transmission" ${record?.oilType === "transmission" ? "selected" : ""}>Коробка передач</option>
        </select></label>
        <label>Дата последней замены<input name="oil_date" type="date" required value="${record?.oilDate || today}"></label>
        <label>Пробег при замене, км<input name="oil_mileage" type="number" min="0" max="${mileage}" step="1" required inputmode="numeric" value="${record?.oilMileage ?? mileage}"></label>
        <label>Интервал замены, км<input name="oil_interval" type="number" min="1000" max="50000" step="500" required inputmode="numeric" value="${record?.oilInterval || 8000}"></label>
        <label>Примечание / марка масла<textarea name="oil_notes" rows="2" maxlength="500" placeholder="Например: Mobil 1 ESP 5W-30">${escapeHtml(record?.oilNotes || "")}</textarea></label>
        <p class="form-hint">Заполни данные для двигателя или коробки. Расчёты и напоминания будут независимыми.</p>`
    },
    service: {
      title: "Запись обслуживания",
      fields: `
        <label>Что сделано<input name="service_name" required maxlength="120" placeholder="Например, замена масла"></label>
        <label>Дата работ<input name="date" type="date" required value="${today}"></label>
        <label>Пробег, км<input name="mileage" type="number" min="0" step="1" required value="${mileage}" inputmode="numeric"></label>
        <label>Стоимость, ₸<input name="cost" type="number" min="0" step="1" required value="0" inputmode="numeric"></label>
        <label>Интервал до следующей замены масла, км<input name="interval_km" type="number" min="1000" max="50000" step="500" inputmode="numeric" placeholder="Например, 8000"></label>
        <p class="form-hint">Заполняй интервал, если записываешь замену масла. Тогда помощник рассчитает следующую замену.</p>
        <label>Комментарий<textarea name="notes" rows="2" maxlength="500" placeholder="Необязательно"></textarea></label>`
    },
    reminder: {
      title: "Новое напоминание",
      fields: `
        <label>Что нужно сделать<input name="title" required maxlength="120" placeholder="Например, заменить масло"></label>
        <label>Дата напоминания<input name="date" type="date" required min="${today}" value="${today}"></label>`
    },
    "reminder-edit": {
      title: "Изменить напоминание",
      fields: `
        <input type="hidden" name="reminder_id" value="${Number(record?.id) || 0}">
        <label>Что нужно сделать<input name="title" required maxlength="120" value="${escapeHtml(record?.title || "")}"></label>
        <label>Дата напоминания<input name="date" type="date" required value="${record?.reminder_date || today}"></label>`
    },
    mileage: {
      title: "Обновить пробег",
      fields: `
        <label>Текущий пробег, км<input name="mileage" type="number" min="0" step="1" required value="${mileage}" inputmode="numeric"></label>
        <p class="form-hint">Укажи показание одометра. Изменение сохранится в карточке автомобиля.</p>`
    },
    "document-add": {
      title: "Добавить документ",
      fields: `
        <label>Тип документа
          <select name="document_type" required>
            <option value="" selected disabled>Выбери документ</option>
            <option value="🛡️ Страховка">🛡️ Страховка</option>
            <option value="🔍 Техосмотр">🔍 Техосмотр</option>
            <option value="📄 Техпаспорт автомобиля">📄 Техпаспорт автомобиля</option>
            <option value="🪪 Водительское удостоверение">🪪 Водительское удостоверение</option>
          </select>
        </label>
        <label>Дата окончания действия<input name="expiry_date" type="date" min="${today}"></label>
        <p class="form-hint">Если срока окончания нет, оставь дату пустой.</p>
        <label>Примечание / номер документа<textarea name="notes" rows="2" maxlength="500" placeholder="Например, номер полиса или серия документа"></textarea></label>`
    },
    "document-edit": {
      title: "Изменить документ",
      fields: `
        <input type="hidden" name="document_id">
        <label>Дата окончания действия<input name="expiry_date" type="date" min="${today}"></label>
        <p class="form-hint">Оставь дату пустой, если документ бессрочный.</p>
        <label>Примечание / номер документа<textarea name="notes" rows="2" maxlength="500" placeholder="Номер полиса, серия документа и т. п."></textarea></label>`
    },
    "vehicle-edit": {
      title: "Настроить автомобиль",
      fields: `
        <input type="hidden" name="vehicle_id" value="${Number(record?.id) || 0}">
        <div class="form-grid-two">
          <label>Марка<input name="brand" required maxlength="60" value="${escapeHtml(record?.brand || "")}"></label>
          <label>Модель<input name="model" required maxlength="60" value="${escapeHtml(record?.model || "")}"></label>
        </div>
        <label>Год выпуска<input name="year" type="number" min="1900" max="2100" step="1" required value="${Number(record?.year) || new Date().getFullYear()}"></label>
        <label>Тип двигателя<select name="engine" required>
          <option value="Дизель" ${record?.engine === "Дизель" ? "selected" : ""}>Дизель</option>
          <option value="Бензин" ${record?.engine === "Бензин" ? "selected" : ""}>Бензин</option>
          <option value="Гибрид" ${record?.engine === "Гибрид" ? "selected" : ""}>Гибрид</option>
          <option value="Электро" ${record?.engine === "Электро" ? "selected" : ""}>Электро</option>
        </select></label>
        <label>Объём двигателя, л<input name="engine_volume" type="number" min="0" max="20" step="0.1" value="${record?.engine_volume ?? ""}"></label>
        <label>Пробег, км<input name="mileage" type="number" min="0" step="1" required value="${Number(record?.mileage) || 0}" inputmode="numeric"></label>
        <label>VIN или номер рамы<input name="vin" maxlength="32" value="${escapeHtml(record?.vin || "")}"></label>`
    },
    "add-vehicle": {
      title: "Добавить автомобиль",
      fields: `
        <div class="form-grid-two">
          <label>Марка<input name="brand" required maxlength="60" placeholder="Mitsubishi"></label>
          <label>Модель<input name="model" required maxlength="60" placeholder="Pajero"></label>
        </div>
        <label>Год выпуска<input name="year" type="number" min="1900" max="2100" step="1" required value="${new Date().getFullYear()}"></label>
        <label>Тип двигателя<select name="engine" required><option value="Дизель">Дизель</option><option value="Бензин">Бензин</option><option value="Гибрид">Гибрид</option><option value="Электро">Электро</option></select></label>
        <label>Объём двигателя, л<input name="engine_volume" type="number" min="0" max="20" step="0.1" placeholder="2.8"></label>
        <label>Пробег, км<input name="mileage" type="number" min="0" step="1" required value="0" inputmode="numeric"></label>
        <label>VIN или номер рамы<input name="vin" maxlength="32" placeholder="Необязательно"></label>`
    }
  };
  const config = fields[action];
  if (!config) return "";
  return `
    <div class="action-modal-backdrop${action === "reminder-edit" ? " reminder-edit-backdrop" : ""}" data-action-modal>
      <form class="action-modal${action === "reminder-edit" ? " reminder-edit-dialog" : ""}" data-action-form="${action}">
        ${action === "expense-edit" ? `<input type="hidden" name="expense_id" value="${Number(record?.id) || 0}">` : ""}
        <div class="action-modal-heading"><div><p class="eyebrow">АВТОМОБИЛЬНЫЙ ПОМОЩНИК</p><h2>${config.title}</h2></div><button type="button" class="action-modal-close" data-close-action-form aria-label="Закрыть">×</button></div>
        <div class="action-modal-fields">${config.fields}</div>
        <p class="form-status" data-form-status role="status"></p>
        <div class="action-modal-buttons"><button type="button" class="action-modal-cancel" data-close-action-form>Отмена</button><button type="submit" class="action-modal-submit">Сохранить</button></div>
      </form>
    </div>
  `;
}

export function initNavigation({ bootstrap = null, connectionError = "" } = {}) {
  const title = document.querySelector("#screen-title");
  const screen = document.querySelector("#screen");
  const navItems = document.querySelectorAll(".nav-item");
  const communityCounter = document.querySelector("#community-counter");
  let dashboard = null;
  let dashboardError = "";
  let activeTab = "garage";
  let switchingVehicle = false;
  let touchStart = null;
  let photoRequestVersion = 0;
  const vehiclePhotoCache = new Map();
  const vehiclePhotoPending = new Map();

  async function getCachedVehiclePhotoUrl(vehicleId) {
    const key = String(vehicleId);
    if (vehiclePhotoCache.has(key)) return vehiclePhotoCache.get(key);
    if (vehiclePhotoPending.has(key)) return vehiclePhotoPending.get(key);
    const request = (async () => {
      const photo = await getVehiclePhoto(vehicleId);
      const url = photo ? URL.createObjectURL(photo) : null;
      vehiclePhotoCache.set(key, url);
      return url;
    })().finally(() => vehiclePhotoPending.delete(key));
    vehiclePhotoPending.set(key, request);
    return request;
  }

  function applyGaragePhoto(url, vehicleId, requestVersion) {
    if (requestVersion !== photoRequestVersion) return;
    const image = screen.querySelector(".vehicle-photo-image");
    if (!image) return;
    const status = screen.querySelector(".vehicle-photo-status");
    const placeholder = screen.querySelector(".vehicle-placeholder");
    if (!url) {
      if (status) {
        status.hidden = false;
        status.textContent = `Для автомобиля №${vehicleId} фотография не найдена в базе.`;
      }
      return;
    }
    image.onload = null;
    image.onerror = () => {
      if (status) {
        status.hidden = false;
        status.textContent = "Не удалось показать фотографию автомобиля.";
      }
    };
    image.src = url;
    image.hidden = false;
    if (placeholder) placeholder.hidden = true;
    if (status) status.hidden = true;
  }

  async function preloadNeighborVehiclePhotos() {
    const vehicles = bootstrap?.vehicles ?? [];
    if (vehicles.length < 2) return;
    const activeId = String(bootstrap?.activeVehicle?.id ?? vehicles[0]?.id ?? "");
    const index = vehicles.findIndex((vehicle) => String(vehicle.id) === activeId);
    if (index < 0) return;
    const neighbors = [
      vehicles[(index - 1 + vehicles.length) % vehicles.length],
      vehicles[(index + 1) % vehicles.length]
    ];
    await Promise.all(neighbors.map(async (vehicle) => {
      try { await getCachedVehiclePhotoUrl(vehicle.id); }
      catch (error) { console.warn("Vehicle photo preload failed:", error?.message || error); }
    }));
  }

  async function loadGaragePhoto() {
    const requestVersion = ++photoRequestVersion;
    const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
    if (!vehicleId) return;
    const status = screen.querySelector(".vehicle-photo-status");
    if (status) {
      status.hidden = false;
      status.textContent = "Загружаем фотографию…";
    }
    try {
      const url = await getCachedVehiclePhotoUrl(vehicleId);
      applyGaragePhoto(url, vehicleId, requestVersion);
      void preloadNeighborVehiclePhotos();
    } catch (error) {
      console.warn("Vehicle photo could not be loaded:", error?.message || error);
      if (requestVersion === photoRequestVersion && status) {
        status.textContent = error?.message || "Не удалось загрузить фотографию.";
      }
    }
  }

  function showTab(tab, { animate = true } = {}) {
    activeTab = tab;
    title.textContent = titles[tab] ?? "Автомобильный помощник";
    if (communityCounter) communityCounter.hidden = tab !== "garage";

    if (tab === "garage") {
      screen.innerHTML = renderGarage(bootstrap, connectionError);
      if (!connectionError) void loadGaragePhoto();
    } else if (["finance", "service", "reminders", "documents"].includes(tab)) {
      if (dashboardError) {
        screen.innerHTML = `<section class="empty-screen" role="status"><div class="empty-screen-icon">↗</div><h2>Не удалось загрузить данные</h2><p class="muted">${escapeHtml(dashboardError)}</p><button class="action-chip" type="button" data-retry-dashboard>Повторить</button></section>`;
      } else if (!bootstrap?.activeVehicle && !bootstrap?.vehicles?.length) {
        screen.innerHTML = '<section class="empty-screen" role="status"><div class="empty-screen-icon">🚙</div><h2>Сначала добавьте автомобиль</h2><p class="muted">После регистрации автомобиля здесь появятся его расходы, обслуживание и напоминания.</p></section>';
      } else if (!dashboard) {
        screen.innerHTML = '<section class="empty-screen" role="status"><div class="empty-screen-icon">◷</div><h2>Загружаем данные</h2><p class="muted">Получаем информацию из вашего гаража…</p></section>';
      } else if (tab === "finance") {
        screen.innerHTML = renderFinance(dashboard);
      } else if (tab === "service") {
        screen.innerHTML = renderService(dashboard);
        initServiceFilters(screen);
      } else if (tab === "reminders") {
        screen.innerHTML = renderReminders(dashboard);
        initReminderCalendar(screen, dashboard);
      } else {
        screen.innerHTML = renderDocuments(dashboard);
      }
    } else if (tab === "profile") {
      screen.innerHTML = renderProfile(bootstrap);
      initProfileSettings(screen, bootstrap);
    } else {
      screen.innerHTML = renderPlaceholder(tab);
    }

    navItems.forEach((item) => {
      const selected = item.dataset.tab === tab;
      item.classList.toggle("active", selected);
      if (selected) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });

    const enteringContent = screen.firstElementChild;
    if (enteringContent) {
      enteringContent.classList.remove("screen-section-enter");
      if (animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        void enteringContent.offsetWidth;
        enteringContent.classList.add("screen-section-enter");
      }
    }
  }

  async function loadDashboard() {
    const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
    if (!vehicleId) {
      dashboard = null;
      dashboardError = "";
      showTab(activeTab, { animate: false });
      return;
    }
    dashboard = null;
    dashboardError = "";
    showTab(activeTab);
    try {
      dashboard = await getVehicleDashboard(vehicleId);
    } catch (error) {
      dashboardError = error?.message || "Не удалось загрузить данные автомобиля.";
    }
    showTab(activeTab);
  }

  async function refreshData() {
    bootstrap = await getBootstrap();
    await loadDashboard();
  }

  async function switchVehicleByStep(step) {
    const vehicles = bootstrap?.vehicles ?? [];
    const activeId = String(bootstrap?.activeVehicle?.id ?? vehicles[0]?.id ?? "");
    const currentIndex = vehicles.findIndex((vehicle) => String(vehicle.id) === activeId);
    if (switchingVehicle || vehicles.length < 2 || currentIndex < 0) return;
    const nextIndex = (currentIndex + step + vehicles.length) % vehicles.length;
    const stage = screen.querySelector("[data-vehicle-carousel]");
    switchingVehicle = true;
    const directionClass = step > 0 ? "is-moving-next" : "is-moving-prev";
    stage?.classList.add(directionClass);
    const motionFinished = new Promise((resolve) => {
      if (!stage) return resolve();
      const activeCard = stage.querySelector(".vehicle-card-active");
      if (!activeCard) return resolve();
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        activeCard.removeEventListener("animationend", onAnimationEnd);
        resolve();
      };
      const onAnimationEnd = (event) => {
        if (event.target === activeCard && event.animationName.startsWith("vehicle-card-exit-")) finish();
      };
      activeCard.addEventListener("animationend", onAnimationEnd);
      setTimeout(finish, 520);
    });
    try {
      await Promise.all([
        switchActiveVehicle(vehicles[nextIndex].id),
        motionFinished
      ]);
      await refreshData();
      showTab("garage");
    } catch (error) {
      stage?.classList.remove("is-moving-next", "is-moving-prev");
      showFeedback(error?.message || "Не удалось переключить автомобиль.", true);
    } finally {
      switchingVehicle = false;
    }
  }

  function openActionForm(action, record = null) {
    const vehicle = bootstrap?.activeVehicle ?? bootstrap?.vehicles?.[0] ?? null;
    if (action !== "add-vehicle" && !vehicle) {
      showTab("garage");
      return;
    }
    screen.querySelector("[data-action-modal]")?.remove();
    screen.insertAdjacentHTML("beforeend", actionFormMarkup(action, vehicle, record));
    screen.querySelector("[data-action-form] input, [data-action-form] textarea")?.focus();
  }

  function showFeedback(message, isError = false) {
    let feedback = screen.querySelector(".action-feedback");
    if (!feedback) {
      feedback = document.createElement("p");
      feedback.className = "action-feedback";
      feedback.setAttribute("role", "status");
      screen.prepend(feedback);
    }
    feedback.textContent = message;
    feedback.classList.toggle("error", isError);
  }

  const voiceButton = document.querySelector("#voice-assistant-button");
  let voiceButtonDragged = false;

  function clampVoiceButtonPosition(left, top) {
    const rect = voiceButton.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    return {
      left: Math.min(maxLeft, Math.max(8, left)),
      top: Math.min(maxTop, Math.max(8, top))
    };
  }

  function applyVoiceButtonPosition(left, top, persist = false) {
    if (!voiceButton) return;
    const position = clampVoiceButtonPosition(left, top);
    voiceButton.style.left = `${position.left}px`;
    voiceButton.style.top = `${position.top}px`;
    voiceButton.style.right = "auto";
    voiceButton.style.bottom = "auto";
    voiceButton.classList.add("is-movable-position");
    if (persist) {
      try {
        localStorage.setItem("auto-helper-voice-position", JSON.stringify(position));
      } catch (error) {
        console.warn("Voice button position could not be saved:", error?.message || error);
      }
    }
  }

  if (voiceButton) {
    try {
      const savedPosition = JSON.parse(localStorage.getItem("auto-helper-voice-position") || "null");
      if (Number.isFinite(savedPosition?.left) && Number.isFinite(savedPosition?.top)) {
        applyVoiceButtonPosition(savedPosition.left, savedPosition.top);
      }
    } catch (error) {
      console.warn("Saved voice button position is invalid:", error?.message || error);
    }

    let dragPointerId = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragOriginLeft = 0;
    let dragOriginTop = 0;
    let dragMoved = false;

    voiceButton.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || voiceProcessing || voiceRecorder?.state === "recording") return;
      const rect = voiceButton.getBoundingClientRect();
      dragPointerId = event.pointerId;
      dragStartX = event.clientX;
      dragStartY = event.clientY;
      dragOriginLeft = rect.left;
      dragOriginTop = rect.top;
      dragMoved = false;
      voiceButton.setPointerCapture?.(event.pointerId);
    });

    voiceButton.addEventListener("pointermove", (event) => {
      if (dragPointerId !== event.pointerId) return;
      const deltaX = event.clientX - dragStartX;
      const deltaY = event.clientY - dragStartY;
      if (!dragMoved && Math.hypot(deltaX, deltaY) < 7) return;
      dragMoved = true;
      applyVoiceButtonPosition(dragOriginLeft + deltaX, dragOriginTop + deltaY);
    });

    const finishVoiceButtonDrag = (event) => {
      if (dragPointerId !== event.pointerId) return;
      if (dragMoved) {
        const rect = voiceButton.getBoundingClientRect();
        applyVoiceButtonPosition(rect.left, rect.top, true);
        voiceButtonDragged = true;
      }
      dragPointerId = null;
    };

    voiceButton.addEventListener("pointerup", finishVoiceButtonDrag);
    voiceButton.addEventListener("pointercancel", finishVoiceButtonDrag);
    voiceButton.addEventListener("click", (event) => {
      if (!voiceButtonDragged) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      voiceButtonDragged = false;
    }, true);

    window.addEventListener("resize", () => {
      if (!voiceButton.classList.contains("is-movable-position")) return;
      const rect = voiceButton.getBoundingClientRect();
      applyVoiceButtonPosition(rect.left, rect.top, true);
    });
  }
  let voiceRecorder = null;
  let voiceStream = null;
  let voiceChunks = [];
  let voiceStartedAt = 0;
  let voiceStopTimer = null;
  let voiceProcessing = false;

  function setVoiceButton(label, symbol = "🎙", disabled = false) {
    if (!voiceButton) return;
    voiceButton.disabled = disabled;
    voiceButton.innerHTML = `<span aria-hidden="true">${symbol}</span><small>${label}</small>`;
    voiceButton.setAttribute("aria-pressed", String(Boolean(voiceRecorder && voiceRecorder.state === "recording")));
    voiceButton.classList.toggle("is-listening", Boolean(voiceRecorder && voiceRecorder.state === "recording"));
  }

  function confirmVoiceCommand(transcript) {
    return new Promise((resolve) => {
      const previousOverflow = document.body.style.overflow;
      screen.insertAdjacentHTML("beforeend", `
        <div class="voice-review-backdrop" data-voice-review-backdrop>
          <section class="voice-review-panel" role="dialog" aria-modal="true" aria-labelledby="voice-review-title" aria-describedby="voice-review-transcript">
            <div class="voice-review-inner">
              <div class="voice-review-topline"><span class="voice-review-mic" aria-hidden="true">🎙</span><span class="voice-review-kicker">СИСТЕМА РАСПОЗНАВАНИЯ</span><span class="voice-review-signal" aria-hidden="true"></span></div>
              <p class="voice-review-eyebrow">АВТОМОБИЛЬНЫЙ ПОМОЩНИК</p>
              <h2 id="voice-review-title">Проверка команды</h2>
              <p class="voice-review-hint">Убедись, что система правильно тебя поняла</p>
              <div class="voice-review-transcript"><span>РАСПОЗНАННЫЙ ТЕКСТ</span><p id="voice-review-transcript">${escapeHtml(transcript)}</p></div>
              <p class="voice-review-note">Продолжить обработку этой команды?</p>
              <div class="voice-review-actions">
                <button type="button" class="voice-review-cancel" data-voice-review-cancel>Отмена</button>
                <button type="button" class="voice-review-continue" data-voice-review-continue>Продолжить <span aria-hidden="true">↗</span></button>
              </div>
            </div>
          </section>
        </div>`);
      const backdrop = screen.querySelector("[data-voice-review-backdrop]");
      const cancel = backdrop.querySelector("[data-voice-review-cancel]");
      const proceed = backdrop.querySelector("[data-voice-review-continue]");
      let settled = false;
      document.body.style.overflow = "hidden";
      const finish = (accepted) => {
        if (settled) return;
        settled = true;
        document.removeEventListener("keydown", onKeyDown);
        document.body.style.overflow = previousOverflow;
        backdrop.remove();
        resolve(accepted);
      };
      const onKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        } else if (event.key === "Tab") {
          event.preventDefault();
          (document.activeElement === proceed ? cancel : proceed).focus();
        }
      };
      cancel.addEventListener("click", () => finish(false));
      proceed.addEventListener("click", () => finish(true));
      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) finish(false);
      });
      document.addEventListener("keydown", onKeyDown);
      proceed.focus();
    });
  }

  function setVoiceFormField(form, name, value) {
    if (value === undefined || value === null || value === "") return;
    const field = form?.elements?.namedItem(name);
    if (field) field.value = String(value);
  }

  function voiceDateToInput(value) {
    const raw = String(value || "").trim().toLocaleLowerCase().replace(/[ё]/g, "е");
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const numeric = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/.exec(raw);
    if (numeric) return `${numeric[3]}-${numeric[2].padStart(2, "0")}-${numeric[1].padStart(2, "0")}`;
    const months = {
      января: "01", январь: "01", январе: "01",
      февраля: "02", февраль: "02", феврале: "02",
      марта: "03", март: "03", марте: "03",
      апреля: "04", апрель: "04", апреле: "04",
      мая: "05", май: "05", мае: "05",
      июня: "06", июнь: "06", июне: "06",
      июля: "07", июль: "07", июле: "07",
      августа: "08", август: "08", августе: "08",
      сентября: "09", сентябрь: "09", сентябре: "09",
      октября: "10", октябрь: "10", октябре: "10",
      ноября: "11", ноябрь: "11", ноябре: "11",
      декабря: "12", декабрь: "12", декабре: "12"
    };
    const spoken = /(?:^|\\s)(\\d{1,2})\\s+(января|январь|январе|февраля|февраль|феврале|марта|март|марте|апреля|апрель|апреле|мая|май|мае|июня|июнь|июне|июля|июль|июле|августа|август|августе|сентября|сентябрь|сентябре|октября|октябрь|октябре|ноября|ноябрь|ноябре|декабря|декабрь|декабре)\\s+(\\d{4})(?=\\s|$)/u.exec(raw);
    if (spoken) return `${spoken[3]}-${months[spoken[2]]}-${spoken[1].padStart(2, "0")}`;
    return "";
  }

  async function showOilChangeStatus(transcript) {
    await loadDashboard();
    const mileageValue = dashboard?.mileage?.mileage ?? bootstrap?.activeVehicle?.mileage ?? bootstrap?.vehicles?.[0]?.mileage;
    const mileage = Number(mileageValue);
    const legacyOil = dashboard?.oil || {};
    const oils = Array.isArray(dashboard?.oils) && dashboard.oils.length
      ? dashboard.oils
      : (legacyOil.oil_change_mileage != null || legacyOil.oil_change_interval_km != null
        ? [{ oil_type: "engine", last_change_mileage: legacyOil.oil_change_mileage, interval_km: legacyOil.oil_change_interval_km }]
        : []);
    if (mileageValue == null || !Number.isFinite(mileage) || !oils.length) {
      showFeedback(`Распознано: «${transcript}». Данные о замене масла ещё не заполнены.`, true);
      return;
    }
    const labels = { engine: "Двигатель", transmission: "Коробка передач" };
    const lines = ["🛢️ КОНТРОЛЬ ЗАМЕНЫ МАСЛА", `Текущий пробег: ${mileage.toLocaleString("ru-RU")} км`];
    for (const oil of oils) {
      const lastChange = Number(oil.last_change_mileage ?? oil.oil_change_mileage);
      const interval = Number(oil.interval_km ?? oil.oil_change_interval_km);
      const title = labels[oil.oil_type] || "Масло";
      if (!Number.isSafeInteger(lastChange) || !Number.isSafeInteger(interval) || interval <= 0) {
        lines.push(`\n${title}: данные ещё не заполнены.`);
        continue;
      }
      const nextChange = lastChange + interval;
      const remaining = nextChange - mileage;
      lines.push(
        `\n${title}`,
        `Последняя замена: ${lastChange.toLocaleString("ru-RU")} км`,
        `Интервал: ${interval.toLocaleString("ru-RU")} км`,
        `Следующая замена: ${nextChange.toLocaleString("ru-RU")} км`,
        remaining > 0
          ? `✅ Осталось ${remaining.toLocaleString("ru-RU")} км.`
          : remaining === 0
            ? "🟡 Пора менять масло."
            : `🔴 Просрочено на ${Math.abs(remaining).toLocaleString("ru-RU")} км.`
      );
    }
    showTab("reminders");
    showFeedback(lines.join("\n"));
  }

  async function routeVoiceCommand(result) {
    const transcript = String(result?.transcript || "").trim();
    const command = result?.command;
    if (!transcript || !command) {
      showFeedback("Не удалось получить распознанную команду. Попробуй ещё раз.", true);
      return;
    }
    const data = command.data || {};
    const vehicle = bootstrap?.activeVehicle ?? bootstrap?.vehicles?.[0] ?? null;
    if (command.intent === "oil_settings_form") {
      openActionForm("oil-add");
      showFeedback(`Распознано: «${transcript}». Заполни форму и выбери двигатель или коробку. Ничего не изменится до нажатия «Сохранить».`);
      return;
    }
    if (!await confirmVoiceCommand(transcript)) {
      showFeedback("Голосовая команда отменена. Ничего не изменено.");
      return;
    }
    if (command.status === "unrecognized" || command.status === "unsupported_voice" || command.status === "requires_manual_flow") {
      showFeedback(`Распознано: «${transcript}». Не удалось определить действие. Попробуй сформулировать команду иначе.`, true);
      return;
    }
    if (command.status === "needs_clarification") {
      const missing = Array.isArray(command.missing) && command.missing.length ? ` Нужно уточнить: ${command.missing.join(", ")}.` : "";
      showFeedback(`Распознано: «${transcript}».${missing} Ничего не сохранено.`, true);
      return;
    }

    if (command.intent === "oil_change_status") {
      await showOilChangeStatus(transcript);
      return;
    }

    const readOnlyTabs = {
      expense_totals: ["finance", "Показываю итоги расходов."],
      expense_history: ["finance", "Открываю историю расходов."],
      document_list: ["documents", "Открываю документы автомобиля."],
      reminder_list: ["reminders", "Показываю ваши напоминания."],
      service_history: ["service", "Открываю историю обслуживания."],
      switch_vehicle: ["garage", "Открываю гараж для переключения автомобиля."],
      change_language: ["profile", "Открываю настройки языка."]
    };
    if (command.intent === "document_expiry") {
      await loadDashboard();
      showTab("documents");
      const patterns = {
        insurance: /страх|осаго|insurance|policy|сақтандыру/i,
        inspection: /техосмотр|техническ|inspection|байқау|тексеру/i,
        license: /водительск|водительские права|водительское удостоверение|права|license|driver|жүргізуші|куәлік/i
      };
      const item = (dashboard?.documents || []).find((doc) => patterns[data.document_type]?.test(String(doc.document_type || "")));
      if (!item) showFeedback("Такой документ ещё не добавлен. Сначала сохрани его в разделе «Документы».", true);
      else if (!item.expiry_date) showFeedback(`${item.document_type}: дата окончания не указана.`);
      else {
        const expiry = new Date(`${item.expiry_date}T00:00:00`);
        const today = new Date(); today.setHours(0,0,0,0);
        const days = Math.round((expiry - today) / 86400000);
        const date = item.expiry_date.split("-").reverse().join(".");
        const status = days < 0 ? "🔴 Срок истёк" : days <= 30 ? "🟡 Скоро закончится" : "🟢 Действует";
        showFeedback(`📄 ${item.document_type}\nДействует до: ${date}\n${status}`);
      }
      return;
    }
    if (command.intent === "add_document") {
      openActionForm("document-add");
      const form = screen.querySelector('[data-action-form="document-add"]');
      const types = { insurance: "🛡️ Страховка", inspection: "🔍 Техосмотр", license: "🪪 Водительское удостоверение" };
      setVoiceFormField(form, "document_type", types[data.document_type] || "");
      setVoiceFormField(form, "expiry_date", voiceDateToInput(data.expiry_date || transcript));
      showFeedback(`Распознано: «${transcript}». Проверь тип документа и срок. Запись сохранится только после нажатия «Сохранить».`);
      return;
    }
    if (readOnlyTabs[command.intent]) {
      await loadDashboard();
      const [tab, message] = readOnlyTabs[command.intent];
      showTab(tab);
      showFeedback(message);
      return;
    }

    if (command.intent === "increment_mileage") {
      const distance = Number(data.distance_km);
      const currentMileage = Number(vehicle?.mileage);
      if (!Number.isSafeInteger(distance) || distance <= 0 || !Number.isSafeInteger(currentMileage) || currentMileage < 0) {
        showFeedback(`Распознано: «${transcript}». Не хватает данных, чтобы рассчитать новый пробег. Ничего не сохранено.`, true);
        return;
      }
      openActionForm("mileage");
      const form = screen.querySelector("[data-action-form]");
      setVoiceFormField(form, "mileage", currentMileage + distance);
      showFeedback(`Распознано: «${transcript}». Прибавляем ${distance.toLocaleString("ru-RU")} км к текущему пробегу. Проверь новый показатель и нажми «Сохранить».`);
      return;
    }

    if (command.intent === "update_mileage") {
      openActionForm("mileage");
      const form = screen.querySelector("[data-action-form]");
      setVoiceFormField(form, "mileage", data.mileage);
      showFeedback(`Распознано: «${transcript}». Проверь показание одометра и нажми «Сохранить».`);
      return;
    }

    if (command.intent === "add_expense") {
      openActionForm("expense");
      const form = screen.querySelector("[data-action-form]");
      setVoiceFormField(form, "amount", data.amount);
      setVoiceFormField(form, "date", voiceDateToInput(data.expense_date));
      setVoiceFormField(form, "category", data.category || "");
      showFeedback(`Распознано: «${transcript}». Проверь категорию и сумму. Запись появится только после нажатия «Сохранить».`);
      return;
    }

    if (command.intent === "add_maintenance") {
      openActionForm("service");
      const form = screen.querySelector("[data-action-form]");
      setVoiceFormField(form, "service_name", data.service_name || transcript);
      setVoiceFormField(form, "date", voiceDateToInput(data.service_date));
      setVoiceFormField(form, "cost", data.cost);
      setVoiceFormField(form, "mileage", vehicle?.mileage);
      setVoiceFormField(form, "interval_km", data.interval_km);
      showFeedback(`Распознано: «${transcript}». Проверь запись обслуживания и нажми «Сохранить».${data.interval_km ? " Интервал замены масла тоже будет сохранён." : ""}`);
      return;
    }

    showFeedback(`Распознано: «${transcript}». Команда «${command.intent}» пока не подключена к действиям Mini App. Ничего не сохранено.`, true);
  }

  async function finishVoiceRecording() {
    if (!voiceRecorder || voiceRecorder.state === "inactive") return;
    if (voiceStopTimer) clearTimeout(voiceStopTimer);
    voiceStopTimer = null;
    voiceRecorder.stop();
  }

  if (voiceButton) {
    voiceButton.addEventListener("click", async () => {
      if (voiceProcessing) return;
      if (voiceRecorder?.state === "recording") {
        await finishVoiceRecording();
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        showFeedback("Запись аудио не поддерживается этим браузером. Открой Mini App в Telegram на поддерживаемом устройстве.", true);
        return;
      }
      try {
        voiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeCandidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
        const mimeType = mimeCandidates.find((type) => MediaRecorder.isTypeSupported?.(type));
        voiceRecorder = mimeType ? new MediaRecorder(voiceStream, { mimeType }) : new MediaRecorder(voiceStream);
        voiceChunks = [];
        voiceStartedAt = Date.now();
        voiceRecorder.ondataavailable = (event) => {
          if (event.data?.size) voiceChunks.push(event.data);
        };
        voiceRecorder.onerror = () => {
          showFeedback("Не удалось записать голос. Попробуй ещё раз.", true);
        };
        voiceRecorder.onstop = async () => {
          const elapsedSeconds = Math.max(1, Math.min(12, Math.ceil((Date.now() - voiceStartedAt) / 1000)));
          const blob = new Blob(voiceChunks, { type: voiceRecorder?.mimeType || "audio/webm" });
          voiceStream?.getTracks().forEach((track) => track.stop());
          voiceStream = null;
          voiceRecorder = null;
          voiceChunks = [];
          voiceProcessing = true;
          setVoiceButton("Распознаю…", "◌", true);
          try {
            if (!blob.size) throw new Error("Аудиозапись пустая. Попробуй ещё раз.");
            const result = await submitVoiceCommand(blob, elapsedSeconds);
            await routeVoiceCommand(result);
          } catch (error) {
            showFeedback(error?.message || "Не удалось распознать голосовую команду.", true);
          } finally {
            voiceProcessing = false;
            setVoiceButton("Голос");
          }
        };
        voiceRecorder.start();
        setVoiceButton("Говори…", "■");
        voiceStopTimer = setTimeout(() => {
          if (voiceRecorder?.state === "recording") void finishVoiceRecording();
        }, 12000);
      } catch (error) {
        voiceStream?.getTracks().forEach((track) => track.stop());
        voiceStream = null;
        voiceRecorder = null;
        setVoiceButton("Голос");
        showFeedback(error?.name === "NotAllowedError"
          ? "Нет доступа к микрофону. Разреши использование микрофона для Telegram."
          : error?.message || "Не удалось включить микрофон.", true);
      }
    });
  }

  navItems.forEach((item) => {
    item.addEventListener("click", () => {
      // Return to the top on section changes so the fixed bottom navigation
      // stays immediately accessible in Telegram's mobile WebView.
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      showTab(item.dataset.tab);
    });
  });

  // Oil-card actions run in capture phase so the two controls stay independent.
  document.addEventListener("click", async (event) => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target) return;
    const oilAction = target.closest("[data-oil-action]");
    const oilAdd = target.closest("[data-oil-add]");
    const deleteConfirm = target.closest("[data-oil-delete-confirm]");
    const deleteCancel = target.closest("[data-oil-delete-cancel]");
    const deleteBackdrop = target.matches("[data-oil-delete-modal]");
    if (!oilAction && !oilAdd && !deleteConfirm && !deleteCancel && !deleteBackdrop) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (deleteCancel || deleteBackdrop) {
      screen.querySelector("[data-oil-delete-modal]")?.remove();
      return;
    }
    const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
    if (!vehicleId) { showFeedback("Не удалось определить автомобиль.", true); return; }
    if (oilAdd) {
      openActionForm("oil-add");
      return;
    }
    if (oilAction?.dataset.oilAction === "edit") {
      const record = {
        oilType: oilAction.dataset.oilType || "engine",
        oilDate: oilAction.dataset.oilDate && oilAction.dataset.oilDate !== "Не указана" ? fromDotDate(oilAction.dataset.oilDate) : todayISO(),
        oilMileage: oilAction.dataset.oilMileage,
        oilInterval: oilAction.dataset.oilInterval,
        oilNotes: oilAction.dataset.oilNotes || ""
      };
      openActionForm(oilAction.dataset.oilMileage || oilAction.dataset.oilInterval ? "oil-edit" : "oil-add", record);
      return;
    }
    if (oilAction?.dataset.oilAction === "delete") {
      screen.querySelector("[data-oil-delete-modal]")?.remove();
      screen.insertAdjacentHTML("beforeend", `
        <div class="action-modal-backdrop" data-oil-delete-modal>
          <section class="action-modal" role="dialog" aria-modal="true" aria-labelledby="oil-delete-title">
            <div class="action-modal-heading"><div><p class="eyebrow">ПОДТВЕРЖДЕНИЕ</p><h2 id="oil-delete-title">Удалить данные о масле?</h2></div></div>
            <p class="form-hint">Будут полностью удалены только данные выбранного вида масла. Второй вид масла останется без изменений.</p>
            <div class="action-modal-buttons">
              <button type="button" class="action-modal-cancel" data-oil-delete-cancel>Отмена</button>
              <button type="button" class="action-modal-submit" data-oil-delete-confirm data-oil-type="${oilAction.dataset.oilType || "engine"}">Удалить</button>
            </div>
          </section>
        </div>`);
      return;
    }
    if (deleteConfirm) {
      deleteConfirm.disabled = true;
      deleteConfirm.textContent = "Удаляем…";
      try {
        await deleteOilSettings(vehicleId, deleteConfirm.dataset.oilType || "engine");
        screen.querySelector("[data-oil-delete-modal]")?.remove();
        await refreshData();
        showTab("reminders");
        showFeedback("Данные выбранного масла полностью удалены.");
      } catch (error) {
        deleteConfirm.disabled = false;
        deleteConfirm.textContent = "Удалить";
        showFeedback(error?.message || "Не удалось удалить данные масла.", true);
      }
    }
  }, true);

  // Handle finance row actions in the document capture phase. This bypasses
  // any bubbling handlers in Telegram's embedded WebView.
  document.addEventListener("click", async (event) => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (!target) return;

    const expenseAction = target.closest("[data-expense-action]");
    const deleteConfirm = target.closest("[data-expense-delete-confirm]");
    const deleteCancel = target.closest("[data-expense-delete-cancel]");
    const deleteBackdrop = target.matches("[data-expense-delete-modal]");

    if (!expenseAction && !deleteConfirm && !deleteCancel && !deleteBackdrop) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    if (deleteCancel || deleteBackdrop) {
      screen.querySelector("[data-expense-delete-modal]")?.remove();
      return;
    }

    if (deleteConfirm) {
      const expenseId = Number(deleteConfirm.dataset.expenseId);
      const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
      if (!Number.isSafeInteger(expenseId) || expenseId <= 0 || !vehicleId) {
        showFeedback("Не удалось определить автомобиль или запись расхода.", true);
        return;
      }
      deleteConfirm.disabled = true;
      try {
        await deleteExpense(vehicleId, expenseId);
        screen.querySelector("[data-expense-delete-modal]")?.remove();
        await refreshData();
        showTab("finance");
        showFeedback("Расход удалён.");
      } catch (error) {
        deleteConfirm.disabled = false;
        showFeedback(error?.message || "Не удалось удалить расход.", true);
      }
      return;
    }

    const expenseId = Number(expenseAction.dataset.expenseId);
    if (!Number.isSafeInteger(expenseId) || expenseId <= 0) {
      showFeedback("Не удалось определить запись расхода. Обнови экран и попробуй снова.", true);
      return;
    }

    if (expenseAction.dataset.expenseAction === "edit") {
      try {
        const current = {
          id: expenseId,
          category: expenseAction.dataset.expenseCategory || "Другое",
          expense_date: expenseAction.dataset.expenseDate || "",
          amount: Number(expenseAction.dataset.expenseAmount) || 0,
          notes: expenseAction.dataset.expenseNotes || ""
        };
        openActionForm("expense-edit", current);
      } catch (error) {
        showFeedback(error?.message || "Не удалось открыть редактирование расхода.", true);
      }
    } else if (expenseAction.dataset.expenseAction === "delete") {
      screen.querySelector("[data-expense-delete-modal]")?.remove();
      screen.insertAdjacentHTML("beforeend", `
        <div class="action-modal-backdrop" data-expense-delete-modal>
          <section class="action-modal" role="dialog" aria-modal="true" aria-labelledby="expense-delete-title">
            <div class="action-modal-heading"><div><p class="eyebrow">ПОДТВЕРЖДЕНИЕ</p><h2 id="expense-delete-title">Удалить расход?</h2></div></div>
            <p class="form-hint">Эта запись будет удалена из истории расходов. Отменить действие будет нельзя.</p>
            <div class="action-modal-buttons">
              <button type="button" class="action-modal-cancel" data-expense-delete-cancel>Отмена</button>
              <button type="button" class="action-modal-submit" data-expense-delete-confirm data-expense-id="${expenseId}">Удалить</button>
            </div>
          </section>
        </div>`);
    }
  }, true);

  screen.addEventListener("click", async (event) => {
    const reminderDeleteConfirm = event.target.closest("[data-reminder-delete-confirm]");
    const reminderDeleteCancel = event.target.closest("[data-reminder-delete-cancel]");
    const reminderDeleteBackdrop = event.target.matches("[data-reminder-delete-modal]");
    if (reminderDeleteCancel || reminderDeleteBackdrop) { screen.querySelector("[data-reminder-delete-modal]")?.remove(); return; }
    if (reminderDeleteConfirm) {
      const reminderId = Number(reminderDeleteConfirm.dataset.reminderId);
      const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
      if (!Number.isSafeInteger(reminderId) || reminderId <= 0 || !vehicleId) { showFeedback("Не удалось определить напоминание или автомобиль.", true); return; }
      reminderDeleteConfirm.disabled = true;
      reminderDeleteConfirm.textContent = "Удаляем…";
      try { await deleteReminder(vehicleId, reminderId); screen.querySelector("[data-reminder-delete-modal]")?.remove(); await refreshData(); showTab("reminders"); showFeedback("Напоминание удалено."); }
      catch (error) { reminderDeleteConfirm.disabled = false; reminderDeleteConfirm.textContent = "Удалить"; showFeedback(error?.message || "Не удалось удалить напоминание.", true); }
      return;
    }
    if (event.target.closest("[data-close-document-history]") || event.target.matches("[data-document-history-modal]")) {
      screen.querySelector("[data-document-history-modal]")?.remove();
      return;
    }
    if (event.target.closest("[data-close-action-form]") || event.target.matches("[data-action-modal]")) {
      screen.querySelector("[data-action-modal]")?.remove();
      return;
    }
    if (event.target.closest("[data-retry-dashboard]")) {
      await loadDashboard();
      return;
    }
    const vehicleStep = event.target.closest("[data-vehicle-step]");
    if (vehicleStep) {
      await switchVehicleByStep(Number(vehicleStep.dataset.vehicleStep) || 1);
      return;
    }
    const deleteConfirm = event.target.closest("[data-expense-delete-confirm]");
    if (deleteConfirm) {
      const expenseId = Number(deleteConfirm.dataset.expenseId);
      const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
      deleteConfirm.disabled = true;
      try {
        await deleteExpense(vehicleId, expenseId);
        screen.querySelector("[data-expense-delete-modal]")?.remove();
        await refreshData();
        showTab("finance");
        showFeedback("Расход удалён.");
      } catch (error) {
        deleteConfirm.disabled = false;
        showFeedback(error?.message || "Не удалось удалить расход.", true);
      }
      return;
    }
    if (event.target.closest("[data-expense-delete-cancel]") || event.target.matches("[data-expense-delete-modal]")) {
      screen.querySelector("[data-expense-delete-modal]")?.remove();
      return;
    }
    const expenseAction = event.target.closest("[data-expense-action]");
    if (expenseAction) {
      const expenseId = Number(expenseAction.dataset.expenseId);
      if (!Number.isSafeInteger(expenseId) || expenseId <= 0) {
        showFeedback("Не удалось определить запись расхода. Обнови экран и попробуй снова.", true);
        return;
      }
      if (expenseAction.dataset.expenseAction === "edit") {
        const current = {
          id: expenseId,
          category: expenseAction.dataset.expenseCategory || "Другое",
          expense_date: expenseAction.dataset.expenseDate || "",
          amount: Number(expenseAction.dataset.expenseAmount) || 0,
          notes: expenseAction.dataset.expenseNotes || ""
        };
        openActionForm("expense-edit", current);
      } else if (expenseAction.dataset.expenseAction === "delete") {
        screen.querySelector("[data-expense-delete-modal]")?.remove();
        screen.insertAdjacentHTML("beforeend", `
          <div class="action-modal-backdrop" data-expense-delete-modal>
            <section class="action-modal" role="dialog" aria-modal="true" aria-labelledby="expense-delete-title">
              <div class="action-modal-heading"><div><p class="eyebrow">ПОДТВЕРЖДЕНИЕ</p><h2 id="expense-delete-title">Удалить расход?</h2></div></div>
              <p class="form-hint">Эта запись будет удалена из истории расходов. Отменить действие будет нельзя.</p>
              <div class="action-modal-buttons">
                <button type="button" class="action-modal-cancel" data-expense-delete-cancel>Отмена</button>
                <button type="button" class="action-modal-submit" data-expense-delete-confirm data-expense-id="${expenseId}">Удалить</button>
              </div>
            </section>
          </div>`);
      }
      return;
    }
    const reminderAction = event.target.closest("[data-reminder-action]");
    if (reminderAction) {
      const reminderId = Number(reminderAction.dataset.reminderId);
      const current = (dashboard?.reminders || []).find((item) => Number(item.id) === reminderId);
      const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
      if (!Number.isSafeInteger(reminderId) || reminderId <= 0 || !current || !vehicleId) {
        showFeedback("Не удалось определить напоминание. Обнови экран и попробуй снова.", true);
        return;
      }
      if (reminderAction.dataset.reminderAction === "edit") {
        openActionForm("reminder-edit", current);
      } else if (reminderAction.dataset.reminderAction === "delete") {
        screen.querySelector("[data-reminder-delete-modal]")?.remove();
        screen.insertAdjacentHTML("beforeend", `
          <div class="reminder-delete-backdrop" data-reminder-delete-modal>
            <section class="reminder-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="reminder-delete-title" aria-describedby="reminder-delete-description">
              <div class="reminder-delete-emblem" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M32 5 54 14v16c0 14-9 23-22 29C19 53 10 44 10 30V14L32 5Z" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="32" cy="29" r="12" fill="none" stroke="currentColor" stroke-width="2"/><path d="M32 21v9l6 4M23 8l-4 8m22-8 4 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M27 45h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>
              <p class="reminder-delete-kicker">АРХИВ СОБЫТИЙ · ПОДТВЕРЖДЕНИЕ</p>
              <h2 id="reminder-delete-title">Снять с календаря?</h2>
              <p class="reminder-delete-name">${escapeHtml(current.title)}</p>
              <p class="reminder-delete-description" id="reminder-delete-description">Это напоминание будет удалено. Вернуть его после удаления не получится.</p>
              <div class="reminder-delete-actions"><button type="button" data-reminder-delete-cancel>Оставить</button><button type="button" data-reminder-delete-confirm data-reminder-id="${reminderId}">Удалить</button></div>
            </section>
          </div>`);
      }
      return;
    }
    const photoPicker = event.target.closest("[data-vehicle-photo-pick]");
    if (photoPicker) {
      screen.querySelector(".vehicle-photo-input")?.click();
      return;
    }
    const action = event.target.closest("[data-action]");
    if (action) {
      if (action.dataset.action === "vehicle-edit") {
        const vehicle = bootstrap?.activeVehicle ?? bootstrap?.vehicles?.[0];
        if (vehicle) openActionForm("vehicle-edit", vehicle);
      } else {
        openActionForm(action.dataset.action);
      }
    }
    const documentAction = event.target.closest("[data-document-action]");
    if (documentAction) {
      const kind = documentAction.dataset.documentAction;
      const documentId = documentAction.dataset.documentId;
      const current = (dashboard?.documents || []).find((item) => String(item.id) === String(documentId));
      const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
      if (kind === "add") openActionForm("document-add");
      else if (kind === "edit" && current) {
        openActionForm("document-edit");
        const form = screen.querySelector('[data-action-form="document-edit"]');
        setVoiceFormField(form, "document_id", current.id);
        setVoiceFormField(form, "expiry_date", current.expiry_date || "");
        setVoiceFormField(form, "notes", current.notes || "");
      } else if (kind === "delete" && current && window.confirm(`Удалить документ «${current.document_type}»? Его история сохранится.`)) {
        try {
          await deleteDocument(vehicleId, current.id);
          await refreshData(); showTab("documents");
          showFeedback("Документ удалён. История изменений сохранена.");
        } catch (error) { showFeedback(error?.message || "Не удалось удалить документ.", true); }
      } else if (kind === "history" && current) {
        try {
          const rows = await getDocumentHistory(vehicleId, current.id);
          const content = rows.length ? rows.map((entry) => {
            const date = entry.expiry_date ? entry.expiry_date.split("-").reverse().join(".") : "Без срока окончания";
            const label = entry.action === "deleted" ? "Удалённая версия" : "Предыдущая версия";
            return `<article class="document-history-entry"><strong>${escapeHtml(label)}</strong><span>${escapeHtml(entry.document_type)}</span><span>Срок: ${escapeHtml(date)}</span>${entry.notes ? `<span>Примечание: ${escapeHtml(entry.notes)}</span>` : ""}<small>${escapeHtml(entry.changed_at || "")}</small></article>`;
          }).join("") : '<p class="muted">История пока пуста.</p>';
          screen.insertAdjacentHTML("beforeend", `<div class="action-modal-backdrop" data-document-history-modal><section class="action-modal"><div class="action-modal-heading"><div><p class="eyebrow">АРХИВ ИЗМЕНЕНИЙ</p><h2>История документа</h2></div><button type="button" class="action-modal-close" data-close-document-history>×</button></div><div class="document-history-list">${content}</div><div class="action-modal-buttons"><button type="button" class="action-modal-cancel" data-close-document-history>Закрыть</button></div></section></div>`);
        } catch (error) { showFeedback(error?.message || "Не удалось загрузить историю.", true); }
      }
      return;
    }
  });

  screen.addEventListener("change", async (event) => {
    const photoInput = event.target.closest(".vehicle-photo-input");
    if (photoInput) {
      const file = photoInput.files?.[0];
      photoInput.value = "";
      if (!file) return;
      const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
      if (!vehicleId) return;
      try {
        if (!file.type.startsWith("image/")) throw new Error("Выбери файл изображения.");
        if (file.size > 20 * 1024 * 1024) throw new Error("Исходная фотография должна быть меньше 20 МБ.");
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close?.();
        const jpeg = await new Promise((resolve, reject) => canvas.toBlob(
          (blob) => blob ? resolve(blob) : reject(new Error("Не удалось подготовить фотографию.")),
          "image/jpeg",
          0.86
        ));
        if (jpeg.size > 9 * 1024 * 1024) throw new Error("Фотография слишком большая даже после сжатия.");
        showFeedback("Загружаем фотографию автомобиля…");
        await uploadVehiclePhoto(vehicleId, jpeg);

        // Refresh only this vehicle's cached photo; keep every other vehicle
        // cached so the garage carousel remains smooth.
        const photoCacheKey = String(vehicleId);
        const previousPhotoUrl = vehiclePhotoCache.get(photoCacheKey);
        const updatedPhoto = await getVehiclePhoto(vehicleId);
        const updatedPhotoUrl = updatedPhoto ? URL.createObjectURL(updatedPhoto) : null;
        vehiclePhotoCache.set(photoCacheKey, updatedPhotoUrl);
        if (previousPhotoUrl && previousPhotoUrl !== updatedPhotoUrl) {
          URL.revokeObjectURL(previousPhotoUrl);
        }

        await refreshData();
        showTab("garage");
        showFeedback("Фотография автомобиля сохранена.");
      } catch (error) {
        showFeedback(error?.message || "Не удалось загрузить фотографию.", true);
      }
      return;
    }
    const categorySelect = event.target.closest('[data-action-form="expense"] select[name="category"]');
    if (!categorySelect) return;
    const customField = screen.querySelector("[data-custom-expense-category]");
    const customInput = customField?.querySelector('input[name="custom_category"]');
    const showCustom = categorySelect.value === "__custom__";
    if (customField) customField.hidden = !showCustom;
    if (customInput) {
      customInput.required = showCustom;
      if (showCustom) customInput.focus();
      else customInput.value = "";
    }
  });

  screen.addEventListener("submit", async (event) => {
    const form = event.target.closest("[data-action-form]");
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    const action = form.dataset.actionForm;
    const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
    const status = form.querySelector("[data-form-status]");
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    if (status) status.textContent = "Сохраняем…";

    try {
      if (action === "oil-edit" || action === "oil-add") {
        await updateOilSettings(vehicleId, {
          oilType: String(data.get("oil_type") || ""),
          lastOilChangeDate: String(data.get("oil_date") || ""),
          lastOilChangeMileage: Number(data.get("oil_mileage")),
          intervalKm: Number(data.get("oil_interval")),
          notes: String(data.get("oil_notes") || "").trim()
        });
        activeTab = action === "oil-add" ? "finance" : "reminders";
      } else if (action === "expense" || action === "expense-edit") {
        const expense = {
          category: String(data.get("category") || "").trim(),
          expense_date: toDotDate(data.get("date")),
          amount: Number(data.get("amount")),
          notes: String(data.get("notes") || "").trim()
        };
        if (action === "expense-edit") {
          await updateExpense(vehicleId, Number(data.get("expense_id")), expense);
        } else {
          await createExpense(vehicleId, expense);
        }
      } else if (action === "service") {
        await createMaintenance(vehicleId, {
          service_name: String(data.get("service_name") || "").trim(),
          service_date: toDotDate(data.get("date")),
          mileage: Number(data.get("mileage")),
          cost: Number(data.get("cost")),
          interval_km: data.get("interval_km") ? Number(data.get("interval_km")) : null,
          notes: String(data.get("notes") || "").trim()
        });
      } else if (action === "reminder" || action === "reminder-edit") {
        const reminder = { title: String(data.get("title") || "").trim(), reminder_date: String(data.get("date") || "") };
        if (action === "reminder-edit") await updateReminder(vehicleId, Number(data.get("reminder_id")), reminder);
        else await createReminder(vehicleId, reminder);
      } else if (action === "mileage") {
        await updateMileage(vehicleId, Number(data.get("mileage")));
      } else if (action === "document-add") {
        await createDocument(vehicleId, {
          document_type: String(data.get("document_type") || "").trim(),
          expiry_date: String(data.get("expiry_date") || "") || null,
          notes: String(data.get("notes") || "").trim()
        });
        activeTab = "documents";
      } else if (action === "document-edit") {
        await updateDocument(vehicleId, Number(data.get("document_id")), {
          expiry_date: String(data.get("expiry_date") || "") || null,
          notes: String(data.get("notes") || "").trim()
        });
        activeTab = "documents";
      } else if (action === "add-vehicle" || action === "vehicle-edit") {
        const volume = String(data.get("engine_volume") || "").trim();
        const vehicle = {
          brand: String(data.get("brand") || "").trim(),
          model: String(data.get("model") || "").trim(),
          year: Number(data.get("year")),
          engine: String(data.get("engine") || ""),
          engine_volume: volume ? Number(volume) : null,
          mileage: Number(data.get("mileage")),
          vin: String(data.get("vin") || "").trim() || null
        };
        if (action === "vehicle-edit") {
          await updateVehicle(Number(data.get("vehicle_id")), vehicle);
        } else {
          await createVehicle(vehicle);
        }
        activeTab = "garage";
      }

      screen.querySelector("[data-action-modal]")?.remove();
      try {
        await refreshData();
        showFeedback("Сохранено. Данные обновлены.");
      } catch (refreshError) {
        showFeedback("Запись сохранена, но экран не обновился. Нажмите «Повторить» в разделе.", true);
      }
    } catch (error) {
      if (status) status.textContent = error?.message || "Не удалось сохранить запись.";
      submit.disabled = false;
    }
  });

  screen.addEventListener("touchstart", (event) => {
    const card = event.target.closest(".vehicle-carousel-stage");
    if (!card || !event.touches?.length) return;
    touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }, { passive: true });

  screen.addEventListener("touchend", async (event) => {
    if (!touchStart || switchingVehicle || !bootstrap?.vehicles?.length) {
      touchStart = null;
      return;
    }
    const touch = event.changedTouches?.[0];
    const start = touchStart;
    touchStart = null;
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.25) return;

    await switchVehicleByStep(dx < 0 ? 1 : -1);
  }, { passive: true });

  applySavedAppearance();
  showTab("garage");
  loadDashboard();
}
