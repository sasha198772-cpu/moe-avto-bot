import { renderGarage } from "./screens/garage.js";
import { getBootstrap, getVehicleDashboard, switchActiveVehicle } from "./api.js";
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

const actionLabels = {
  expense: "Добавление расхода",
  service: "Запись обслуживания",
  reminder: "Создание напоминания",
  mileage: "Обновление пробега",
  "add-vehicle": "Добавление автомобиля"
};

export function initNavigation({ bootstrap = null, connectionError = "" } = {}) {
  const title = document.querySelector("#screen-title");
  const screen = document.querySelector("#screen");
  const navItems = document.querySelectorAll(".nav-item");
  let dashboard = null;
  let dashboardError = "";
  let activeTab = "garage";
  let switchingVehicle = false;
  let touchStart = null;

  function showTab(tab) {
    activeTab = tab;
    title.textContent = titles[tab] ?? "Автомобильный помощник";

    if (tab === "garage") {
      screen.innerHTML = renderGarage(bootstrap, connectionError);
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

  navItems.forEach((item) => {
    item.addEventListener("click", () => showTab(item.dataset.tab));
  });

  screen.addEventListener("click", async (event) => {
    if (event.target.closest("[data-retry-dashboard]")) {
      await loadDashboard();
      return;
    }

    const action = event.target.closest("[data-action]");
    if (!action) return;
    const label = actionLabels[action.dataset.action];
    if (!label) return;

    let feedback = screen.querySelector(".action-feedback");
    if (!feedback) {
      feedback = document.createElement("p");
      feedback.className = "action-feedback";
      feedback.setAttribute("role", "status");
      screen.append(feedback);
    }
    feedback.textContent = `${label}: форма будет подключена следующим этапом.`;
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
    let feedback = screen.querySelector(".action-feedback");
    if (!feedback) {
      feedback = document.createElement("p");
      feedback.className = "action-feedback";
      feedback.setAttribute("role", "status");
      screen.append(feedback);
    }
    feedback.textContent = "Переключаем автомобиль…";
    try {
      await switchActiveVehicle(nextVehicle.id);
      bootstrap = await getBootstrap();
      await loadDashboard();
      showTab("garage");
    } catch (error) {
      feedback.textContent = error?.message || "Не удалось переключить автомобиль.";
    } finally {
      switchingVehicle = false;
    }
  }, { passive: true });

  applySavedAppearance();
  showTab("garage");
  loadDashboard();
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
