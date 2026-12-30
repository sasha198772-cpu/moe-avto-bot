const screens = {
  finance: { title: "Финансы", eyebrow: "ФИНАНСЫ АВТОМОБИЛЯ", text: "Здесь появятся расходы, доходы и графики по выбранному автомобилю.", icon: "₸" },
  service: { title: "Сервисная история", eyebrow: "ИСТОРИЯ ОБСЛУЖИВАНИЯ", text: "Здесь будет хронология работ с фильтрами по системам автомобиля.", icon: "🔧" },
  reminders: { title: "Напоминания", eyebrow: "ПЛАНЫ И СРОКИ", text: "Календарь ближайших событий и список напоминаний по автомобилю.", icon: "◷" },
  profile: { title: "Профиль", eyebrow: "ВАШ ПРОФИЛЬ", text: "Настройки Mini App, язык и оформление будут здесь.", icon: "☻" }
};

export function getScreen(tab) {
  return screens[tab] ?? screens.finance;
}

export function renderPlaceholder(tab) {
  const screen = getScreen(tab);
  return `
    <section class="empty-screen">
      <div class="empty-screen-icon">${screen.icon}</div>
      <p class="eyebrow">${screen.eyebrow}</p>
      <h2>${screen.title}</h2>
      <p class="muted">${screen.text}</p>
      <span class="coming-soon">Раздел будет подключён на следующем этапе</span>
    </section>
  `;
}
