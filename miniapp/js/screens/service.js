const filters = [
  ["all", "Все"],
  ["engine", "Двигатель"],
  ["transmission", "Трансмиссия"],
  ["suspension", "Подвеска"],
  ["brakes", "Тормоза"],
  ["electrics", "Электрика"]
];

export function renderService() {
  return `
    <section class="service-screen">
      <div class="service-heading">
        <div>
          <p class="eyebrow">ИСТОРИЯ ОБСЛУЖИВАНИЯ</p>
          <h2>Сервисная история</h2>
          <p class="muted">Все работы и обслуживание выбранного автомобиля</p>
        </div>
        <span class="service-count">0 <small>записей</small></span>
      </div>

      <section class="service-summary">
        <div class="service-summary-icon">🔧</div>
        <div><span>История обслуживания</span><strong>Под контролем</strong></div>
        <span class="service-summary-status">●</span>
      </section>

      <div class="section-heading">
        <h2>История работ</h2>
        <span class="muted">Фильтр по системам</span>
      </div>
      <div class="service-filters" role="group" aria-label="Фильтр по системам автомобиля">
        ${filters.map(([key, label], index) => `<button class="service-filter${index === 0 ? " active" : ""}" data-service-filter="${key}" aria-pressed="${index === 0}">${label}</button>`).join("")}
      </div>

      <section class="service-timeline">
        <div class="timeline-line"></div>
        <div class="service-empty">
          <div class="service-empty-icon">🛠️</div>
          <strong>Записей пока нет</strong>
          <p class="muted" data-service-empty-text>Здесь появятся все выполненные работы по автомобилю — с датами, пробегом и стоимостью.</p>
          <span class="service-empty-hint">История будет сохраняться отдельно для каждого автомобиля</span>
        </div>
      </section>

      <button class="service-add-button" data-action="service">＋ Добавить запись о сервисе</button>
      <p class="notice">Данные появятся после подключения Mini App к боту.</p>
    </section>
  `;
}

export function initServiceFilters(root) {
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-service-filter]");
    if (!button) return;
    root.querySelectorAll("[data-service-filter]").forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    const text = root.querySelector("[data-service-empty-text]");
    const selected = filters.find(([key]) => key === button.dataset.serviceFilter);
    text.textContent = button.dataset.serviceFilter === "all"
      ? "Здесь появятся все выполненные работы по автомобилю — с датами, пробегом и стоимостью."
      : `Здесь появятся записи по системе «${selected[1]}» — с датами, пробегом и стоимостью.`;
  });
}
