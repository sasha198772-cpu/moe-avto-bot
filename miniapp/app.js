const titles = {
  garage: "Мой гараж",
  finance: "Финансы",
  service: "Сервисная история",
  reminders: "Напоминания",
  profile: "Профиль"
};

const title = document.querySelector("#screen-title");
const navItems = document.querySelectorAll(".nav-item");

navItems.forEach((item) => {
  item.addEventListener("click", () => {
    const tab = item.dataset.tab;
    title.textContent = titles[tab] ?? "Автомобильный помощник";

    navItems.forEach((button) => {
      const selected = button === item;
      button.classList.toggle("active", selected);
      if (selected) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
  });
});
