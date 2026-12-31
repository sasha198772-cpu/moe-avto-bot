const filters = [
  ["all", "Все"],
  ["engine", "Двигатель"],
  ["transmission", "Трансмиссия"],
  ["suspension", "Подвеска"],
  ["brakes", "Тормоза"],
  ["electrics", "Электрика"]
];

const keywords = {
  engine: ["масл", "двиг", "фильтр", "ремень", "свеч", "грм", "охлажд"],
  transmission: ["короб", "трансмис", "сцеплен", "акпп", "мкпп", "раздат"],
  suspension: ["подвес", "амортиз", "сайлент", "шаровая", "ступиц", "подшип"],
  brakes: ["тормоз", "колод", "диск", "суппорт", "тормозная"],
  electrics: ["элект", "аккум", "генератор", "стартер", "ламп", "провод"]
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function money(value) {
  return `${Math.round(Number(value) || 0).toLocaleString("ru-RU")} ₸`;
}

export function renderService(dashboard = {}) {
  const records = Array.isArray(dashboard.maintenance) ? dashboard.maintenance : [];
  const totals = dashboard.maintenanceTotals || {};
  const count = Number(totals.record_count) || 0;
  const totalCost = Number(totals.total_cost) || 0;
  const history = records.length
    ? records.map((item) => `<article class="service-record"><span class="service-record-dot"></span><div class="service-record-content"><div class="service-record-heading"><strong>${escapeHtml(item.service_name || "Обслуживание")}</strong><b>${money(item.cost)}</b></div><p>${escapeHtml(item.service_date || "Дата не указана")} · ${Number(item.mileage || 0).toLocaleString("ru-RU")} км</p>${item.notes ? `<small>${escapeHtml(item.notes)}</small>` : ""}</div></article>`).join("")
    : '<div class="service-empty"><div class="service-empty-icon">🛠️</div><strong>Записей пока нет</strong><p class="muted">Добавьте выполненные работы — история сохранится для этого автомобиля.</p></div>';

  return `
    <section class="service-screen">
      <div class="service-heading">
        <div>
          <p class="eyebrow">ИСТОРИЯ ОБСЛУЖИВАНИЯ</p>
          <h2>Сервисная история</h2>
          <p class="muted">Все работы выбранного автомобиля</p>
        </div>
        <span class="service-count">${count} <small>записей</small></span>
      </div>

      <section class="service-summary">
        <div class="service-summary-icon">🔧</div>
        <div><span>Всего потрачено на сервис</span><strong>${money(totalCost)}</strong></div>
        <span class="service-summary-status">●</span>
      </section>

      <div class="section-heading">
        <h2>История работ</h2>
        <span class="muted">Последние записи</span>
      </div>
      <div class="service-filters" role="group" aria-label="Фильтр по системам автомобиля">
        ${filters.map(([key, label], index) => `<button class="service-filter${index === 0 ? " active" : ""}" data-service-filter="${key}" aria-pressed="${index === 0}">${label}</button>`).join("")}
      </div>

      <section class="service-timeline" data-service-list>
        <div class="timeline-line"></div>
        ${history}
      </section>

      <button class="service-add-button" data-action="service">＋ Добавить запись о сервисе</button>
      <p class="notice">Показаны последние 20 записей. Общие итоги рассчитаны по всей истории.</p>
    </section>
  `;
}

export function initServiceFilters(root) {
  if (root.dataset.serviceFiltersBound === "true") return;
  root.dataset.serviceFiltersBound = "true";
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-service-filter]");
    if (!button) return;
    const key = button.dataset.serviceFilter;
    root.querySelectorAll("[data-service-filter]").forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    root.querySelectorAll(".service-record").forEach((record) => {
      const name = (record.querySelector("strong")?.textContent || "").toLowerCase();
      const matches = key === "all" || (keywords[key] || []).some((word) => name.includes(word));
      record.hidden = !matches;
    });
    const empty = root.querySelector("[data-service-filter-empty]");
    const visible = [...root.querySelectorAll(".service-record")].some((record) => !record.hidden);
    if (empty) empty.hidden = visible;
    if (!visible && !empty) {
      const list = root.querySelector("[data-service-list]");
      const message = document.createElement("p");
      message.className = "muted service-filter-empty";
      message.dataset.serviceFilterEmpty = "true";
      message.textContent = "Нет записей по выбранной системе.";
      list.append(message);
    } else if (visible) {
      empty?.remove();
    }
  });
}
