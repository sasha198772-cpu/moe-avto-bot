function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function vehicleTitle(vehicle) {
  return [vehicle.brand, vehicle.model].filter(Boolean).join(" ") || "Автомобиль";
}

export function renderGarage(bootstrap = null, connectionError = "") {
  if (connectionError) {
    return `
      <section class="empty-screen" role="status">
        <div class="empty-screen-icon">↗</div>
        <h2>Подключение к автомобилю</h2>
        <p class="muted">${escapeHtml(connectionError)}</p>
        <span class="coming-soon">ДАННЫЕ НЕ ИЗМЕНЯЛИСЬ</span>
      </section>
    `;
  }

  const vehicles = Array.isArray(bootstrap?.vehicles) ? bootstrap.vehicles : [];
  const active = bootstrap?.activeVehicle || vehicles[0] || null;

  if (!active) {
    return `
      <section class="garage-intro">
        <p class="eyebrow">ВАШ ГАРАЖ</p>
        <h2>Начнём с первого автомобиля</h2>
        <p class="muted">Добавьте автомобиль — и здесь появятся его пробег, расходы и история обслуживания.</p>
      </section>
      <button class="add-vehicle-card" type="button" data-action="add-vehicle">
        <span class="add-vehicle-icon">＋</span>
        <span><strong>Добавить первый автомобиль</strong><small>Заполните основные данные машины</small></span>
      </button>
    `;
  }

  const title = escapeHtml(vehicleTitle(active));
  const details = [active.year, active.engine, active.engine_volume ? `${active.engine_volume} л` : ""]
    .filter(Boolean).map(escapeHtml).join(" · ");
  const mileage = Number.isFinite(Number(active.mileage))
    ? `${Number(active.mileage).toLocaleString("ru-RU")} км`
    : "Не указан";

  return `
    <section class="garage-intro">
      <p class="eyebrow">ВАШ ГАРАЖ · ${vehicles.length} ${vehicles.length === 1 ? "АВТОМОБИЛЬ" : "АВТОМОБИЛЯ"}</p>
      <h2>Автомобиль под контролем</h2>
      <p class="muted">Данные загружены из вашего гаража.</p>
      ${vehicles.length > 1 ? '<p class="muted">Переключайте автомобили стрелками или свайпом.</p>' : ""}
    </section>

    <section class="vehicle-list" aria-label="Выбранный автомобиль">
      ${vehicles.length > 1 ? `
        <div class="vehicle-switcher" aria-label="Переключение автомобиля">
          <button type="button" data-vehicle-step="-1" aria-label="Предыдущий автомобиль">‹</button>
          <span>${vehicles.findIndex((vehicle) => String(vehicle.id) === String(active.id)) + 1} из ${vehicles.length}</span>
          <button type="button" data-vehicle-step="1" aria-label="Следующий автомобиль">›</button>
        </div>
      ` : ""}
      <article class="vehicle-card vehicle-card-active">
        <div class="vehicle-photo" role="img" aria-label="Фотография выбранного автомобиля">
          <span class="vehicle-photo-glow"></span>
          <span class="vehicle-placeholder" aria-hidden="true">🚙</span>
          <img class="vehicle-photo-image" alt="Фотография автомобиля" hidden>
          <span class="vehicle-photo-status" role="status">Проверяем фотографию…</span>
          <span class="vehicle-photo-label">АВТОМОБИЛЬ</span>
        </div>
        <div class="vehicle-card-body">
          <div class="vehicle-card-heading">
            <div>
              <p class="eyebrow">ВЫБРАННЫЙ АВТОМОБИЛЬ</p>
              <h3>${title}</h3>
              <p class="muted">${details || "Данные автомобиля"}</p>
            </div>
            <span class="selected-mark" aria-label="Выбран">✓</span>
          </div>
          <div class="vehicle-stats">
            <div><span>Текущий пробег</span><strong>${escapeHtml(mileage)}</strong></div>
            <div><span>Автомобилей в гараже</span><strong>${vehicles.length}</strong></div>
          </div>
          <div class="vehicle-management-actions">
            <button class="vehicle-edit-plaque" type="button" data-action="vehicle-edit" aria-label="Настроить автомобиль"><span class="offroad-tire" aria-hidden="true"><span></span></span><strong>Настроить автомобиль</strong><span class="plaque-chevron" aria-hidden="true">»</span></button>
            <button class="vehicle-photo-plaque" type="button" data-vehicle-photo-pick aria-label="Фото автомобиля"><span class="camera-emblem" aria-hidden="true"><i></i></span><strong>Фото автомобиля</strong><span class="plaque-chevron" aria-hidden="true">»</span></button>
            <input class="vehicle-photo-input" type="file" accept="image/*" hidden>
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
        <span class="muted">Из гаража</span>
      </div>
      <div class="details-grid">
        <article class="detail-tile"><span>Марка и модель</span><strong>${title}</strong><small>Автомобиль выбран</small></article>
        <article class="detail-tile"><span>Пробег</span><strong>${escapeHtml(mileage)}</strong><small>Текущие показания</small></article>
        <article class="detail-tile"><span>Двигатель</span><strong>${escapeHtml(active.engine || "Не указан")}</strong><small>${escapeHtml(active.engine_volume ? `${active.engine_volume} л` : "Объём не указан")}</small></article>
        <article class="detail-tile"><span>Год выпуска</span><strong>${escapeHtml(active.year || "Не указан")}</strong><small>Данные автомобиля</small></article>
        <article class="detail-tile detail-tile-vin"><span>VIN / номер рамы</span><strong>${escapeHtml(active.vin || "Не указан")}</strong><small>Идентификационный номер автомобиля</small></article>
      </div>
    </section>
    <p class="notice">Подключение к тестовой базе. Пока доступна загрузка данных гаража.</p>
  `;
}
