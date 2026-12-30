export function renderFinance() {
  return `
    <section class="finance-screen">
      <div class="finance-heading">
        <div>
          <p class="eyebrow">ФИНАНСЫ АВТОМОБИЛЯ</p>
          <h2>Расходы и бюджет</h2>
          <p class="muted">Все затраты по выбранному автомобилю</p>
        </div>
        <span class="finance-period">Этот месяц</span>
      </div>

      <article class="finance-total-card">
        <p class="finance-label">РАСХОДЫ ЗА МЕСЯЦ</p>
        <strong class="finance-total">0 <small>₸</small></strong>
        <span class="finance-empty-note">Пока нет записанных расходов</span>
      </article>

      <section class="finance-panel">
        <div class="section-heading">
          <h2>Динамика расходов</h2>
          <span class="muted">6 месяцев</span>
        </div>
        <div class="finance-chart" role="img" aria-label="График появится после добавления расходов">
          <div class="chart-grid"><span>30 000 ₸</span><i></i></div>
          <div class="chart-grid"><span>20 000 ₸</span><i></i></div>
          <div class="chart-grid"><span>10 000 ₸</span><i></i></div>
          <div class="chart-grid"><span>0 ₸</span><i></i></div>
          <div class="chart-months"><span>Июл</span><span>Авг</span><span>Сен</span><span>Окт</span><span>Ноя</span><span>Дек</span></div>
          <p class="chart-hint">График заполнится автоматически, когда появятся расходы</p>
        </div>
      </section>

      <div class="finance-summary-grid">
        <article class="finance-stat">
          <span>За год</span>
          <strong>0 ₸</strong>
          <small>Всего расходов</small>
        </article>
        <article class="finance-stat">
          <span>Записей</span>
          <strong>0</strong>
          <small>В этом месяце</small>
        </article>
      </div>

      <section class="finance-panel">
        <div class="section-heading">
          <h2>Расходы по категориям</h2>
          <span class="muted">Этот месяц</span>
        </div>
        <div class="finance-no-data">
          <span class="finance-no-data-icon">₸</span>
          <strong>Пока пусто</strong>
          <p class="muted">Добавьте первый расход — здесь появится разбивка по категориям.</p>
        </div>
      </section>

      <button class="finance-add-button" data-action="expense">＋ Добавить расход</button>
      <p class="notice">Показаны нулевые значения макета. Данные появятся после подключения к боту.</p>
    </section>
  `;
}
