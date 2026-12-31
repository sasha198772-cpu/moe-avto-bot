import { renderGarage } from "./screens/garage.js";
import {
  getBootstrap, getVehicleDashboard, switchActiveVehicle, createVehicle, getVehiclePhoto,
  createExpense, createMaintenance, createReminder, updateMileage
} from "./api.js";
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

function actionFormMarkup(action, vehicle) {
  const mileage = Number(vehicle?.mileage) || 0;
  const today = todayISO();
  const fields = {
    expense: {
      title: "Добавить расход",
      fields: `
        <label>Категория<input name="category" required maxlength="60" placeholder="Например, топливо"></label>
        <label>Дата<input name="date" type="date" required value="${today}"></label>
        <label>Сумма, ₸<input name="amount" type="number" min="1" step="1" required inputmode="numeric" placeholder="15000"></label>
        <label>Комментарий<textarea name="notes" rows="2" maxlength="500" placeholder="Необязательно"></textarea></label>`
    },
    service: {
      title: "Запись обслуживания",
      fields: `
        <label>Что сделано<input name="service_name" required maxlength="120" placeholder="Например, замена масла"></label>
        <label>Дата работ<input name="date" type="date" required value="${today}"></label>
        <label>Пробег, км<input name="mileage" type="number" min="0" step="1" required value="${mileage}" inputmode="numeric"></label>
        <label>Стоимость, ₸<input name="cost" type="number" min="0" step="1" required value="0" inputmode="numeric"></label>
        <label>Комментарий<textarea name="notes" rows="2" maxlength="500" placeholder="Необязательно"></textarea></label>`
    },
    reminder: {
      title: "Новое напоминание",
      fields: `
        <label>Что нужно сделать<input name="title" required maxlength="120" placeholder="Например, заменить масло"></label>
        <label>Дата напоминания<input name="date" type="date" required min="${today}" value="${today}"></label>`
    },
    mileage: {
      title: "Обновить пробег",
      fields: `
        <label>Текущий пробег, км<input name="mileage" type="number" min="0" step="1" required value="${mileage}" inputmode="numeric"></label>
        <p class="form-hint">Укажи показание одометра. Изменение сохранится в карточке автомобиля.</p>`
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
    <div class="action-modal-backdrop" data-action-modal>
      <form class="action-modal" data-action-form="${action}">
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
  let dashboard = null;
  let dashboardError = "";
  let activeTab = "garage";
  let switchingVehicle = false;
  let touchStart = null;
  let photoRequestVersion = 0;
  let vehiclePhotoUrl = null;

  async function loadGaragePhoto() {
    const requestVersion = ++photoRequestVersion;
    const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
    const image = screen.querySelector(".vehicle-photo-image");
    if (!vehicleId || !image) return;
    const status = screen.querySelector(".vehicle-photo-status");
    if (status) status.textContent = "Загружаем фотографию…";
    try {
      const photo = await getVehiclePhoto(vehicleId);
      if (requestVersion !== photoRequestVersion) return;
      if (!photo) {
        if (status) status.textContent = `Для автомобиля №${vehicleId} фотография не найдена в базе.`;
        return;
      }
      const currentImage = screen.querySelector(".vehicle-photo-image");
      if (!currentImage) return;
      if (vehiclePhotoUrl) URL.revokeObjectURL(vehiclePhotoUrl);
      vehiclePhotoUrl = URL.createObjectURL(photo);
      currentImage.src = vehiclePhotoUrl;
      currentImage.hidden = false;
      const placeholder = screen.querySelector(".vehicle-placeholder");
      if (placeholder) placeholder.hidden = true;
      if (status) status.hidden = true;
      currentImage.onerror = () => {
        if (status) {
          status.hidden = false;
          status.textContent = "Сервер передал файл, но браузер не смог показать изображение.";
        }
      };
    } catch (error) {
      console.warn("Vehicle photo could not be loaded:", error?.message || error);
      if (requestVersion === photoRequestVersion && status) {
        status.textContent = error?.message || "Не удалось загрузить фотографию.";
      }
    }
  }

  function showTab(tab) {
    activeTab = tab;
    title.textContent = titles[tab] ?? "Автомобильный помощник";

    if (tab === "garage") {
      screen.innerHTML = renderGarage(bootstrap, connectionError);
      if (!connectionError) void loadGaragePhoto();
    } else if (["finance", "service", "reminders"].includes(tab)) {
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
      } else {
        screen.innerHTML = renderReminders(dashboard);
        initReminderCalendar(screen, dashboard);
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
  }

  async function loadDashboard() {
    const vehicleId = bootstrap?.activeVehicle?.id ?? bootstrap?.vehicles?.[0]?.id;
    if (!vehicleId) {
      dashboard = null;
      dashboardError = "";
      showTab(activeTab);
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

  function openActionForm(action) {
    const vehicle = bootstrap?.activeVehicle ?? bootstrap?.vehicles?.[0] ?? null;
    if (action !== "add-vehicle" && !vehicle) {
      showTab("garage");
      return;
    }
    screen.querySelector("[data-action-modal]")?.remove();
    screen.insertAdjacentHTML("beforeend", actionFormMarkup(action, vehicle));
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
  let voiceRecognition = null;
  let voiceListening = false;

  function routeVoiceTranscript(transcript) {
    const normalized = transcript.toLocaleLowerCase("ru-RU");
    let action = "expense";
    if (/напомн|напоминан|напомни/.test(normalized)) action = "reminder";
    else if (/замен|ремонт|обслуж|сервис|поменял|почин/.test(normalized)) action = "service";
    else if (/пробег|одометр|километр/.test(normalized)) action = "mileage";

    openActionForm(action);
    const form = screen.querySelector("[data-action-form]");
    if (!form) return;
    const amountMatch = transcript.match(/(\d[\d\s.,]*)(\s*(?:тысяч(?:а|и)?|тыс\.?|тенге|тг|₸))?/i);
    let amount = "";
    if (amountMatch) {
      amount = Number(amountMatch[1].replace(/[\s.,]/g, ""));
      if (/тысяч|тыс/i.test(amountMatch[2] || "")) amount *= 1000;
      if (!Number.isFinite(amount)) amount = "";
    }
    const set = (name, value) => {
      const field = form.elements.namedItem(name);
      if (field && value !== "") field.value = String(value);
    };
    if (action === "expense") {
      set("category", transcript);
      set("amount", amount);
    } else if (action === "service") {
      set("service_name", transcript);
      set("cost", amount);
    } else if (action === "reminder") {
      set("title", transcript.replace(/напомни(?:ть)?\s*/i, "").trim());
    } else if (action === "mileage") {
      set("mileage", amount);
    }
    const firstField = form.querySelector('input:not([type="date"]), textarea');
    firstField?.focus();
    showFeedback("Голос распознан. Проверь данные и нажми «Сохранить».");
  }

  if (voiceButton) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      voiceButton.addEventListener("click", () => {
        showFeedback("Голосовой ввод не поддерживается этим браузером. Открой Mini App в Telegram на Android или в поддерживаемом браузере.", true);
      });
    } else {
      voiceRecognition = new SpeechRecognition();
      voiceRecognition.lang = "ru-RU";
      voiceRecognition.continuous = false;
      voiceRecognition.interimResults = false;
      voiceRecognition.maxAlternatives = 1;
      voiceRecognition.onstart = () => {
        voiceListening = true;
        voiceButton.classList.add("is-listening");
        voiceButton.setAttribute("aria-pressed", "true");
        voiceButton.innerHTML = '<span aria-hidden="true">■</span><small>Слушаю…</small>';
      };
      voiceRecognition.onend = () => {
        voiceListening = false;
        voiceButton.classList.remove("is-listening");
        voiceButton.setAttribute("aria-pressed", "false");
        voiceButton.innerHTML = '<span aria-hidden="true">🎙</span><small>Голос</small>';
      };
      voiceRecognition.onerror = (event) => {
        showFeedback(event.error === "not-allowed"
          ? "Нет доступа к микрофону. Разреши использование микрофона для Telegram."
          : "Не удалось распознать речь. Попробуй ещё раз.", true);
      };
      voiceRecognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) routeVoiceTranscript(transcript);
        else showFeedback("Не удалось разобрать речь. Попробуй ещё раз.", true);
      };
      voiceButton.addEventListener("click", () => {
        if (voiceListening) {
          voiceRecognition.stop();
          return;
        }
        try {
          voiceRecognition.start();
        } catch {
          showFeedback("Микрофон уже запускается. Подожди немного и попробуй снова.", true);
        }
      });
    }
  }

  navItems.forEach((item) => {
    item.addEventListener("click", () => showTab(item.dataset.tab));
  });

  screen.addEventListener("click", async (event) => {
    if (event.target.closest("[data-close-action-form]") || event.target.matches("[data-action-modal]")) {
      screen.querySelector("[data-action-modal]")?.remove();
      return;
    }
    if (event.target.closest("[data-retry-dashboard]")) {
      await loadDashboard();
      return;
    }
    const vehicleStep = event.target.closest("[data-vehicle-step]");
    if (vehicleStep && !switchingVehicle) {
      const vehicles = bootstrap?.vehicles ?? [];
      const activeId = String(bootstrap?.activeVehicle?.id ?? vehicles[0]?.id ?? "");
      const currentIndex = vehicles.findIndex((vehicle) => String(vehicle.id) === activeId);
      if (vehicles.length > 1 && currentIndex >= 0) {
        const step = Number(vehicleStep.dataset.vehicleStep);
        const nextIndex = (currentIndex + step + vehicles.length) % vehicles.length;
        switchingVehicle = true;
        showFeedback("Переключаем автомобиль…");
        try {
          await switchActiveVehicle(vehicles[nextIndex].id);
          await refreshData();
          showTab("garage");
        } catch (error) {
          showFeedback(error?.message || "Не удалось переключить автомобиль.", true);
        } finally {
          switchingVehicle = false;
        }
      }
      return;
    }
    const action = event.target.closest("[data-action]");
    if (action) openActionForm(action.dataset.action);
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
      if (action === "expense") {
        await createExpense(vehicleId, {
          category: String(data.get("category") || "").trim(),
          expense_date: toDotDate(data.get("date")),
          amount: Number(data.get("amount")),
          notes: String(data.get("notes") || "").trim()
        });
      } else if (action === "service") {
        await createMaintenance(vehicleId, {
          service_name: String(data.get("service_name") || "").trim(),
          service_date: toDotDate(data.get("date")),
          mileage: Number(data.get("mileage")),
          cost: Number(data.get("cost")),
          notes: String(data.get("notes") || "").trim()
        });
      } else if (action === "reminder") {
        await createReminder(vehicleId, {
          title: String(data.get("title") || "").trim(),
          reminder_date: String(data.get("date") || "")
        });
      } else if (action === "mileage") {
        await updateMileage(vehicleId, Number(data.get("mileage")));
      } else if (action === "add-vehicle") {
        const volume = String(data.get("engine_volume") || "").trim();
        await createVehicle({
          brand: String(data.get("brand") || "").trim(),
          model: String(data.get("model") || "").trim(),
          year: Number(data.get("year")),
          engine: String(data.get("engine") || ""),
          engine_volume: volume ? Number(volume) : null,
          mileage: Number(data.get("mileage")),
          vin: String(data.get("vin") || "").trim() || null
        });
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
    const card = event.target.closest(".vehicle-card");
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

    const vehicles = bootstrap.vehicles;
    const activeId = String(bootstrap.activeVehicle?.id ?? vehicles[0]?.id ?? "");
    const currentIndex = vehicles.findIndex((vehicle) => String(vehicle.id) === activeId);
    if (currentIndex < 0 || vehicles.length < 2) return;
    const nextIndex = (currentIndex + (dx < 0 ? 1 : -1) + vehicles.length) % vehicles.length;
    const nextVehicle = vehicles[nextIndex];
    switchingVehicle = true;
    showFeedback("Переключаем автомобиль…");
    try {
      await switchActiveVehicle(nextVehicle.id);
      await refreshData();
      showTab("garage");
    } catch (error) {
      showFeedback(error?.message || "Не удалось переключить автомобиль.", true);
    } finally {
      switchingVehicle = false;
    }
  }, { passive: true });

  applySavedAppearance();
  showTab("garage");
  loadDashboard();
}
