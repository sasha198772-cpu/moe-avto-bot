function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function money(value) {
  return `${Math.round(Number(value) || 0).toLocaleString("ru-RU")} ₸`;
}

function dateLabel(value) {
  return escapeHtml(value || "Дата не указана");
}

const CATEGORY_DEFINITIONS = [
  { key: "repair", label: "🔧 Ремонт" },
  { key: "parts", label: "🔩 Запчасти" },
  { key: "suspension", label: "🛞 Ходовка" },
  { key: "other", label: "📦 Другое" },
  { key: "fuel", label: "⛽ Топливо" }
];

function categoryKey(value) {
  const name = String(value || "").toLocaleLowerCase("ru");
  if (/топлив|бензин|дизел|fuel|gasoline/.test(name)) return "fuel";
  if (/ходов|подвес|амортиз|шаров|рычаг|сайлент|стойк|suspension/.test(name)) return "suspension";
  if (/запчаст|детал|parts|spare/.test(name)) return "parts";
  if (/ремонт|repair/.test(name)) return "repair";
  return "other";
}

export function renderFinance(dashboard = {}) {
  const expenses = Array.isArray(dashboard.expenses) ? dashboard.expenses : [];
  const rawTotals = Array.isArray(dashboard.expenseTotals) ? dashboard.expenseTotals : [];
  const totals = Object.fromEntries(CATEGORY_DEFINITIONS.map((item) => [item.key, 0]));

  for (const item of rawTotals) {
    totals[categoryKey(item.category)] += Number(item.total) || 0;
  }
  const total = Object.values(totals).reduce((sum, amount) => sum + amount, 0);
  const chartColors = { repair: "#f0b45b", parts: "#58c8e8", suspension: "#9b8cf5", other: "#8b9aa8", fuel: "#68d6a3" };
  let pieCursor = 0;
  const pieStops = CATEGORY_DEFINITIONS.map((item) => {
    const start = pieCursor;
    pieCursor += total > 0 ? totals[item.key] / total * 100 : 0;
    return `${chartColors[item.key]} ${start}% ${pieCursor}%`;
  });
  const pieGradient = total > 0 ? `conic-gradient(${pieStops.join(",")})` : "conic-gradient(#344653 0% 100%)";
  const categoryMarkup = CATEGORY_DEFINITIONS.map((item) => {
    const amount = totals[item.key];
    const percent = total > 0 ? Math.round(amount / total * 100) : 0;
    return `<div class="finance-category-row">
      <div><strong class="finance-category-name">${item.label}</strong><span>${money(amount)} <small>${percent}%</small></span></div>
      <div class="finance-category-track"><i style="--bar-width:${percent}%"></i></div>
    </div>`;
  }).join("");

  const historyMarkup = expenses.length
    ? expenses.map((item) => {
        const label = CATEGORY_DEFINITIONS.find((category) => category.key === categoryKey(item.category))?.label || "📦 Другое";
        return `<article class="finance-expense-row">
          <div class="finance-expense-main"><strong>${label}</strong><small>${dateLabel(item.expense_date)}${item.notes ? ` · ${escapeHtml(item.notes)}` : ""}</small><b>${money(item.amount)}</b></div>
          <div class="finance-expense-actions">
            <button type="button" data-expense-action="edit" data-expense-id="${Number(item.id)}" data-expense-category="${escapeHtml(item.category)}" data-expense-date="${escapeHtml(item.expense_date)}" data-expense-amount="${Number(item.amount) || 0}" data-expense-notes="${escapeHtml(item.notes || "")}">Изменить</button>
            <button type="button" data-expense-action="delete" data-expense-id="${Number(item.id)}">Удалить</button>
          </div>
        </article>`;
      }).join("")
    : '<p class="muted finance-history-empty">Записей пока нет.</p>';

  return `
    <section class="finance-screen">
      <div class="finance-heading">
        <div>
          <p class="eyebrow">ФИНАНСЫ АВТОМОБИЛЯ</p>
          <h2 class="finance-title">Расходы и бюджет</h2>
          <p class="muted">По выбранному автомобилю</p>
        </div>
        <span class="finance-period">Вся история</span>
      </div>

      <article class="finance-total-card">
        <p class="finance-label finance-label-neon">ОБЩАЯ СУММА РАСХОДОВ</p>
        <strong class="finance-total finance-total-display">${money(total)}</strong>
        <span class="finance-empty-note finance-note-tech">Сумма по всем пяти категориям за всё время</span>
      </article>

      <section class="finance-panel finance-categories-panel">
        <div class="section-heading">
          <h2 class="finance-categories-title">Расходы по категориям</h2>
          <span class="muted">Доля от общей суммы</span>
        </div>
        <div class="finance-pie-wrap">
          <div class="finance-pie" role="img" aria-label="Распределение расходов по пяти категориям" style="--pie-gradient:${pieGradient}"><div class="finance-pie-hole"><strong>${total > 0 ? "100%" : "0%"}</strong><small>расходов</small></div></div>
        </div>
        ${categoryMarkup}
      </section>

      <section class="finance-panel finance-history-panel">
        <div class="section-heading">
          <h2 class="finance-history-title">Последние расходы <span class="finance-history-currency">$</span></h2>
          <span class="muted">До 20 записей</span>
        </div>
        <div class="finance-history">${historyMarkup}</div>
      </section>

      <button class="finance-add-button" data-action="expense">
        <span class="finance-add-icon" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false"><path d="M7 4.8h13l5 5v17.4H7z" /><path d="M20 4.8v5h5M11 15h10M11 19h6M16 12v9" /></svg></span>
        <span class="finance-add-label">Добавить расход</span>
        <span class="finance-add-mark" aria-hidden="true">＋</span>
      </button>
      <button class="oil-add-button" type="button" data-action="oil-add" aria-label="Добавить данные о моторном масле">
        <span class="oil-add-emblem" aria-hidden="true">
          <svg viewBox="0 0 40 40" focusable="false">
            <path d="M20 4.5C16.2 10.2 10.1 17 10.1 23.4a9.9 9.9 0 0 0 19.8 0C29.9 17 23.8 10.2 20 4.5Z"/>
            <path d="M15.2 24.2c.3 2.8 2.1 4.5 4.9 4.8M27.8 10.8l3.1-2.2M30.4 13.9l4-.3"/>
            <path d="M6 33.5h28"/>
          </svg>
        </span>
        <span class="oil-add-copy"><strong>Добавить масло</strong><small>ЗАПИСЬ · ОБСЛУЖИВАНИЕ ДВИГАТЕЛЯ</small></span>
        <span class="oil-add-arrow" aria-hidden="true">↗</span>
      </button>
      <p class="notice">Новые и старые записи учитываются в общей сумме. Неизвестные старые категории входят в «Другое».</p>
    </section>
  `;
}
