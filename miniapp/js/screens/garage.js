export function renderGarage() {
  return `
    <section class="garage-intro">
      <p class="eyebrow">ВАШ ГАРАЖ</p>
      <h2>Автомобиль под контролем</h2>
      <p class="muted">Выберите автомобиль, чтобы открыть его данные и историю.</p>
    </section>

    <section class="vehicle-list" aria-label="Автомобили">
      <article class="vehicle-card vehicle-card-active">
        <div class="vehicle-photo" role="img" aria-label="Место для фотографии автомобиля">
          <span class="vehicle-photo-glow"></span>
          <span class="vehicle-placeholder" aria-hidden="true">🚙</span>
          <span class="vehicle-photo-label">ФОТО АВТОМОБИЛЯ</span>
        </div>
        <div class="vehicle-card-body">
          <div class="vehicle-card-heading">
            <div>
              <p class="eyebrow">ВЫБРАННЫЙ АВТОМОБИЛЬ</p>
              <h3>Ваш автомобиль</h3>
              <p class="muted">Марка · модель · год · двигатель</p>
            </div>
            <span class="selected-mark" aria-label="Выбран">✓</span>
          </div>
          <div class="vehicle-stats">
            <div><span>Пробег</span><strong>— км</strong></div>
            <div><span>Расходы за месяц</span><strong>— ₸</strong></div>
          </div>
          <div class="vehicle-actions">
            <button class="action-chip" type="button" data-action="expense">＋ Расход</button>
            <button class="action-chip" type="button" data-action="service">＋ Сервис</button>
            <button class="action-chip" type="button" data-action="reminder">＋ Напоминание</button>
            <button class="action-chip" type="button" data-action="mileage">＋ Пробег</button>
          </div>
        </div>
      </article>

      <button class="add-vehicle-card" type="button" data-action="add-vehicle">
        <span class="add-vehicle-icon">＋</span>
        <span><strong>Добавить автомобиль</strong><small>Новый автомобиль в ваш гараж</small></span>
      </button>
    </section>

    <section class="vehicle-details">
      <div class="section-heading">
        <h2>Информация об автомобиле</h2>
        <span class="muted">Обзор</span>
      </div>
      <div class="details-grid">
        <article class="detail-tile"><span>Масло</span><strong>Нет данных</strong><small>Последняя замена</small></article>
        <article class="detail-tile"><span>Обслуживание</span><strong>Нет данных</strong><small>История работ</small></article>
        <article class="detail-tile"><span>Напоминания</span><strong>Нет данных</strong><small>Ближайшие сроки</small></article>
        <article class="detail-tile"><span>Документы</span><strong>Нет данных</strong><small>Файлы автомобиля</small></article>
      </div>
    </section>
    <p class="notice">Предварительный макет. Данные появятся после подключения Mini App к боту.</p>
  `;
}
