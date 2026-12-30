import { renderGarage } from "./screens/garage.js";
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

  function showTab(tab) {
    title.textContent = titles[tab] ?? "Автомобильный помощник";
    if (tab === "garage") screen.innerHTML = renderGarage(bootstrap, connectionError);
    else if (tab === "finance") screen.innerHTML = renderFinance();
    else if (tab === "service") {
      screen.innerHTML = renderService();
      initServiceFilters(screen);
    } else if (tab === "reminders") {
      screen.innerHTML = renderReminders();
      initReminderCalendar(screen);
    } else if (tab === "profile") {
      screen.innerHTML = renderProfile();
      initProfileSettings(screen);
    } else screen.innerHTML = renderPlaceholder(tab);

    navItems.forEach((item) => {
      const selected = item.dataset.tab === tab;
      item.classList.toggle("active", selected);
      if (selected) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });
  }

  navItems.forEach((item) => {
    item.addEventListener("click", () => showTab(item.dataset.tab));
  });

  screen.addEventListener("click", (event) => {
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
    feedback.textContent = `${label}: функция появится после подключения данных бота.`;
  });

  applySavedAppearance();
  showTab("garage");
}
