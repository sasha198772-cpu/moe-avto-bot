function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function vehicleTitle(vehicle) {
  return [vehicle.brand, vehicle.model].filter(Boolean).join(" ") || "Автомобиль";
}

function vehiclePeek(vehicle, step, side) {
  if (!vehicle) return "";
  const name = escapeHtml(vehicleTitle(vehicle));
  const year = escapeHtml(vehicle.year || "Автомобиль");
  return `<button class="vehicle-carousel-peek vehicle-carousel-peek-${side}" type="button" data-vehicle-step="${step}" aria-label="Выбрать автомобиль: ${name}">
    <span class="vehicle-peek-glow"></span><span class="vehicle-peek-icon" aria-hidden="true">🚙</span>
    <strong>${name}</strong><small>${year}</small>
  </button>`;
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
        <svg class="add-vehicle-art" viewBox="0 0 120 72" aria-hidden="true"><defs><linearGradient id="addCarMetal" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#effbff"/><stop offset=".38" stop-color="#8caab7"/><stop offset="1" stop-color="#34505e"/></linearGradient><linearGradient id="addCarGlass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#8fe5f1" stop-opacity=".8"/><stop offset="1" stop-color="#193847"/></linearGradient></defs><path d="M10 48 16 42l5-15q2-6 9-8l13-3 11-11q3-3 8-3h17q6 0 10 5l11 14 7 3q5 2 6 8l1 12-6 5h-8a12 12 0 0 0-23 0H43a12 12 0 0 0-23 0h-7Z" fill="#101b23" stroke="url(#addCarMetal)" stroke-width="2.4" stroke-linejoin="round"/><path d="m43 17 12-12q2-2 6-2h17q4 0 7 4l9 12Z" fill="url(#addCarGlass)" stroke="#b9dce5" stroke-width="1.5" stroke-linejoin="round"/><path d="M17 34h88M23 42h79" stroke="#d9f6fa" stroke-width="1.2" opacity=".55"/><path d="M47 18h38" stroke="#f5ffff" stroke-width="1" opacity=".65"/><circle cx="31" cy="49" r="9" fill="#081016" stroke="#c8d8de" stroke-width="2.5"/><circle cx="31" cy="49" r="4.5" fill="#344b56" stroke="#8ce5ef" stroke-width="1.3"/><circle cx="88" cy="49" r="9" fill="#081016" stroke="#c8d8de" stroke-width="2.5"/><circle cx="88" cy="49" r="4.5" fill="#344b56" stroke="#8ce5ef" stroke-width="1.3"/><path d="M104 7h11v11" fill="none" stroke="#ffc66e" stroke-width="2.5" stroke-linecap="round"/><path d="M109.5 8v12M103.5 14h12" stroke="#ffc66e" stroke-width="2.8" stroke-linecap="round"/></svg>
        <span class="add-vehicle-copy"><strong>Добавить первый автомобиль</strong><small>Заполните основные данные машины</small></span>
      </button>
    `;
  }

  const activeIndex = Math.max(0, vehicles.findIndex((vehicle) => String(vehicle.id) === String(active.id)));
  const previousVehicle = vehicles.length > 1 ? vehicles[(activeIndex - 1 + vehicles.length) % vehicles.length] : null;
  const nextVehicle = vehicles.length > 1 ? vehicles[(activeIndex + 1) % vehicles.length] : null;
  const title = escapeHtml(vehicleTitle(active));
  const details = [active.year, active.engine, active.engine_volume ? `${active.engine_volume} л` : ""]
    .filter(Boolean).map(escapeHtml).join(" · ");
  const mileage = Number.isFinite(Number(active.mileage))
    ? `${Number(active.mileage).toLocaleString("ru-RU")} км`
    : "Не указан";

  return `
    <section class="garage-intro">
      <p class="eyebrow">ВАШ ГАРАЖ · ${vehicles.length} ${vehicles.length === 1 ? "АВТОМОБИЛЬ" : "АВТОМОБИЛЯ"}</p>
      <h2 class="garage-control-title">Автомобиль под контролем</h2>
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
      <div class="vehicle-carousel-stage" data-vehicle-carousel>
        ${vehiclePeek(previousVehicle, -1, "left")}
        ${vehiclePeek(nextVehicle, 1, "right")}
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
              <h3 class="vehicle-name-emblem">${title}</h3>
              <p class="muted">${details || "Данные автомобиля"}</p>
            </div>
            <span class="selected-mark" aria-label="Выбран">✓</span>
          </div>
          <div class="vehicle-stats">
            <div><span>Текущий пробег</span><strong>${escapeHtml(mileage)}</strong></div>
            <div><span>Автомобилей в гараже</span><strong>${vehicles.length}</strong></div>
          </div>
          <div class="vehicle-management-actions">
            <button class="vehicle-edit-plaque" type="button" data-action="vehicle-edit" aria-label="Настроить автомобиль"><svg class="plaque-icon tire-svg" viewBox="0 0 100 100" aria-hidden="true"><defs><pattern id="tread-blocks" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(22)"><rect x="2" y="1" width="7" height="5" rx="1.4" fill="#77838a"/><rect x="9" y="9" width="6" height="5" rx="1.2" fill="#303b43"/></pattern><radialGradient id="tire-side"><stop offset="0" stop-color="#4a555d"/><stop offset=".68" stop-color="#11191f"/><stop offset="1" stop-color="#05090d"/></radialGradient></defs><circle cx="50" cy="50" r="46" fill="#080d11" stroke="#e4a33f" stroke-width="2"/><circle cx="50" cy="50" r="40" fill="url(#tread-blocks)" stroke="#65727a" stroke-width="2"/><circle cx="50" cy="50" r="31" fill="url(#tire-side)" stroke="#11181e" stroke-width="3"/><circle cx="50" cy="50" r="23" fill="#101920" stroke="#9ba7ad" stroke-width="3"/><circle cx="50" cy="50" r="16" fill="#26333c" stroke="#687780" stroke-width="2"/><circle cx="50" cy="50" r="7" fill="#0b1116" stroke="#b7c0c5" stroke-width="2"/><g fill="#aeb8bd"><circle cx="50" cy="31" r="2"/><circle cx="63" cy="37" r="2"/><circle cx="69" cy="50" r="2"/><circle cx="63" cy="63" r="2"/><circle cx="50" cy="69" r="2"/><circle cx="37" cy="63" r="2"/><circle cx="31" cy="50" r="2"/><circle cx="37" cy="37" r="2"/></g></svg><strong>Настроить автомобиль</strong><span class="plaque-chevron" aria-hidden="true">»</span></button>
            <button class="vehicle-photo-plaque" type="button" data-vehicle-photo-pick aria-label="Фото автомобиля"><svg class="plaque-icon camera-svg" viewBox="0 0 100 100" aria-hidden="true"><path d="M13 34h17l7-11h27l8 11h8a8 8 0 0 1 8 8v35a8 8 0 0 1-8 8H13a8 8 0 0 1-8-8V42a8 8 0 0 1 8-8Z" fill="#172d3a" stroke="#39c5ff" stroke-width="4" stroke-linejoin="round"/><path d="M37 23l4-9h17l6 9" fill="#233e4c" stroke="#d3e0e7" stroke-width="4" stroke-linejoin="round"/><circle cx="54" cy="58" r="22" fill="#0a1720" stroke="#d5e4eb" stroke-width="5"/><circle cx="54" cy="58" r="14" fill="#16445a" stroke="#39c5ff" stroke-width="4"/><circle cx="54" cy="58" r="6" fill="#06121b"/><circle cx="20" cy="45" r="3" fill="#d5e4eb"/></svg><strong>Фото автомобиля</strong><span class="plaque-chevron" aria-hidden="true">»</span></button>
            <input class="vehicle-photo-input" type="file" accept="image/*" hidden>
          </div>
          <div class="vehicle-actions">
            <button class="action-chip action-chip-expense" type="button" data-action="expense"><svg class="action-chip-icon" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4 42 14v20L24 44 6 34V14L24 4Z" fill="#3a2b17" stroke="#ffc15a" stroke-width="2"/><path d="M24 11v26M16 18h13a5 5 0 0 1 0 10H19a5 5 0 0 0 0 10h13" fill="none" stroke="#ffe0a0" stroke-width="2.6" stroke-linecap="round"/><path d="M10 14 24 6l14 8" fill="none" stroke="#fff0c9" stroke-width="1.2" opacity=".7"/></svg><span>Расход</span><i aria-hidden="true">＋</i></button>
            <button class="action-chip action-chip-service" type="button" data-action="service"><svg class="action-chip-icon" viewBox="0 0 48 48" aria-hidden="true"><path d="M29 7a12 12 0 0 0-14 15L5 32a5 5 0 0 0 7 7l10-10A12 12 0 0 0 37 15l-8 8-8-8 8-8Z" fill="#173543" stroke="#73d9f4" stroke-width="2.2" stroke-linejoin="round"/><circle cx="10.5" cy="34.5" r="2.2" fill="#d5f7ff"/><path d="m25 6 5 5" stroke="#e1fbff" stroke-width="1.4" stroke-linecap="round"/></svg><span>Сервис</span><i aria-hidden="true">↗</i></button>
            <button class="action-chip action-chip-reminder" type="button" data-action="reminder"><svg class="action-chip-icon" viewBox="0 0 48 48" aria-hidden="true"><path d="M25 3c3 9-5 11-1 18 2-4 6-6 8-11 8 10 11 17 7 26-3 7-10 10-18 8C9 42 5 35 8 26c2-6 7-10 11-15-1 8 1 11 4 13C20 14 27 12 25 3Z" fill="#3b2b18" stroke="#ffc66b" stroke-width="2" stroke-linejoin="round"/><path d="M25 25c5 6 5 10 1 14-3 2-7 0-7-4 0-3 3-6 6-10Z" fill="#ff9b43" stroke="#ffe0a5" stroke-width="1.5"/></svg><span>Напоминание</span><i aria-hidden="true">✦</i></button>
            <button class="action-chip action-chip-mileage" type="button" data-action="mileage"><svg class="action-chip-icon" viewBox="0 0 48 48" aria-hidden="true"><path d="M5 36 16 25l7 5 9-13 11-8-5 15-9 5-8 13-8-2-8 1Z" fill="#183b3c" stroke="#7ce0c0" stroke-width="2" stroke-linejoin="round"/><path d="m8 34 8-7 7 5 9-13" fill="none" stroke="#d0fff0" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 3"/><path d="m32 9 10-1-4 10" fill="none" stroke="#b8ffdf" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Пробег</span><i aria-hidden="true">↗</i></button>
          </div>
        </div>
      </article>
      </div>
      <button class="add-vehicle-card" type="button" data-action="add-vehicle">
        <svg class="add-vehicle-art" viewBox="0 0 120 72" aria-hidden="true"><defs><linearGradient id="addCarMetal" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#effbff"/><stop offset=".38" stop-color="#8caab7"/><stop offset="1" stop-color="#34505e"/></linearGradient><linearGradient id="addCarGlass" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#8fe5f1" stop-opacity=".8"/><stop offset="1" stop-color="#193847"/></linearGradient></defs><path d="M10 48 16 42l5-15q2-6 9-8l13-3 11-11q3-3 8-3h17q6 0 10 5l11 14 7 3q5 2 6 8l1 12-6 5h-8a12 12 0 0 0-23 0H43a12 12 0 0 0-23 0h-7Z" fill="#101b23" stroke="url(#addCarMetal)" stroke-width="2.4" stroke-linejoin="round"/><path d="m43 17 12-12q2-2 6-2h17q4 0 7 4l9 12Z" fill="url(#addCarGlass)" stroke="#b9dce5" stroke-width="1.5" stroke-linejoin="round"/><path d="M17 34h88M23 42h79" stroke="#d9f6fa" stroke-width="1.2" opacity=".55"/><path d="M47 18h38" stroke="#f5ffff" stroke-width="1" opacity=".65"/><circle cx="31" cy="49" r="9" fill="#081016" stroke="#c8d8de" stroke-width="2.5"/><circle cx="31" cy="49" r="4.5" fill="#344b56" stroke="#8ce5ef" stroke-width="1.3"/><circle cx="88" cy="49" r="9" fill="#081016" stroke="#c8d8de" stroke-width="2.5"/><circle cx="88" cy="49" r="4.5" fill="#344b56" stroke="#8ce5ef" stroke-width="1.3"/><path d="M104 7h11v11" fill="none" stroke="#ffc66e" stroke-width="2.5" stroke-linecap="round"/><path d="M109.5 8v12M103.5 14h12" stroke="#ffc66e" stroke-width="2.8" stroke-linecap="round"/></svg>
        <span class="add-vehicle-copy"><strong>Добавить автомобиль</strong><small>Новый автомобиль в ваш гараж</small></span>
      </button>
    </section>

    <section class="vehicle-details">
      <div class="section-heading">
        <h2 class="vehicle-details-starlight" data-starlight-text="Информация об автомобиле">Информация об автомобиле</h2>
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
