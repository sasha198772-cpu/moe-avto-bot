import { renderGarage } from "./screens/garage.js";
import { getScreen, renderPlaceholder } from "./screens/placeholder.js";

const titles = {
  garage: "Мой гараж",
  finance: "Финансы",
  service: "Сервисная история",
  reminders: "Напоминания",
  profile: "Профиль"
};

export function initNavigation() {
  const title = document.querySelector("#screen-title");
  const screen = document.querySelector("#screen");
  const navItems = document.querySelectorAll(".nav-item");

  function showTab(tab) {
    title.textContent = titles[tab] ?? "Автомобильный помощник";
    screen.innerHTML = tab === "garage" ? renderGarage() : renderPlaceholder(tab);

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

  showTab("garage");
}
