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

export function renderFinance(dashboard = {}) {
  const expenses = Array.isArray(dashboard.expenses) ? dashboard.expenses : [];
  const categories = Array.isArray(dashboard.expenseTotals) ? dashboard.expenseTotals : [];
  const total = categories.reduce((sum, item) => sum + (Number(item.total) || 0), 0);
  const categoryMarkup = categories.length
    ? categories.map((item) => {
        const amount = Number(item.total) || 0;
        const percent = total > 0 ? Math.max(2, Math.round(amount / total * 100)) : 0;
        return `<div class="finance-category-row"><div><strong>${escapeHtml(item.category)}</strong><span>${money(amount)}</span></div><div class="finance-category-track"><i style="width:${percent}%"></i></div></div>`;
      }).join("")
    : '<div class="finance-no-data"><span class="finance-no-data-icon">₸</span><strong>Пока нет расходов</strong><p class="muted">Добавьте расход — он появится в истории и статистике.</p></div>';

  const historyMarkup = expenses.length
    ? expenses.map((item) => `<article class="finance-expense-row"><div><strong>${escapeHtml(item.category || "Расход")}</strong><small>${dateLabel(item.expense_date)}${item.notes ? ` · ${escapeHtml(item.notes)}` : ""}</small></div><b>${money(item.amount)}</b></article>`).join("")
    : '<p class="muted finance-history-empty">Записей пока нет.</p>';

  return `
    <section class="finance-screen">
      <div class="finance-heading">
        <div>
          <p class="eyebrow">ФИНАНСЫ АВТОМОБИЛЯ</p>
          <h2>Расходы и бюджет</h2>
          <p class="muted">По выбранному автомобилю</p>
        </div>
        <span class="finance-period">Вся история</span>
      </div>

      <article class="finance-total-card">
        <p class="finance-label">ЗАПИСАННЫЕ РАСХОДЫ</p>
        <strong class="finance-total">${money(total)}</strong>
        <span class="finance-empty-note">Сумма по всем категориям за всё время</span>
      </article>

      <section class="finance-panel">
        <div class="section-heading">
          <h2>Расходы по категориям</h2>
          <span class="muted">За всё время</span>
        </div>
        ${categoryMarkup}
      </section>

      <section class="finance-panel">
        <div class="section-heading">
          <h2>Последние расходы</h2>
          <span class="muted">До 20 записей</span>
        </div>
        <div class="finance-history">${historyMarkup}</div>
      </section>

      <button class="finance-add-button" data-action="expense">＋ Добавить расход</button>
      <p class="notice">Данные загружены из гаража. Итоги показаны за всё время, без приблизительных месячных расчётов.</p>
    </section>
  `;
}
