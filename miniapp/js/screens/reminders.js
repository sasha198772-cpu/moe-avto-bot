const monthNames = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const weekDays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function isoDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function todayISO() {
  const now = new Date();
  return isoDate(now.getFullYear(), now.getMonth(), now.getDate());
}
function reminderStatus(date) {
  const today = todayISO();
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (days < 0) return { className: "overdue", label: "Просрочено" };
  if (days === 0) return { className: "today", label: "Сегодня" };
  if (days <= 3) return { className: "soon", label: days === 1 ? "Завтра" : `Через ${days} дн.` };
  if (days <= 7) return { className: "upcoming", label: `Через ${days} дн.` };
  return { className: "later", label: `Через ${days} дн.` };
}
function formatDate(value) {
  const [year, month, day] = String(value || "").split("-");
  return day && month && year ? `${day}.${month}.${year}` : String(value || "");
}
function calendarMarkup(year, month, selectedDay, reminders) {
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
  const datesWithReminders = new Set(reminders.map((item) => item.reminder_date));
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push('<span class="calendar-blank" aria-hidden="true"></span>');
  for (let day = 1; day <= daysInMonth; day++) {
    const isToday = isCurrentMonth && today.getDate() === day;
    const selected = selectedDay === day;
    const hasReminder = datesWithReminders.has(isoDate(year, month, day));
    cells.push(`<button class="calendar-day${isToday ? " today" : ""}${selected ? " selected" : ""}${hasReminder ? " has-reminder" : ""}" data-calendar-day="${day}" aria-pressed="${selected}" aria-label="${day} ${monthNames[month]} ${year}${hasReminder ? ", есть напоминание" : ""}">${day}</button>`);
  }
  return `<div class="calendar-weekdays">${weekDays.map(day => `<span>${day}</span>`).join("")}</div><div class="calendar-days">${cells.join("")}</div>`;
}
function oilChangeMarkup(dashboard) {
  const mileageData = dashboard.mileage || {};
  const currentMileage = Number(mileageData.mileage);
  const history = Array.isArray(dashboard.maintenance) ? dashboard.maintenance : [];
  const legacyOil = dashboard.oil || {};
  const storedOils = Array.isArray(dashboard.oils) ? dashboard.oils : [];
  const byType = new Map(storedOils.map((item) => [item.oil_type, item]));
  if (!byType.has("engine") && (legacyOil.oil_change_mileage != null || legacyOil.oil_change_interval_km != null)) {
    byType.set("engine", {
      oil_type: "engine",
      last_change_mileage: legacyOil.oil_change_mileage,
      interval_km: legacyOil.oil_change_interval_km,
      last_change_date: legacyOil.last_change_date || "",
      notes: legacyOil.notes || ""
    });
  }
  const number = (value) => Number(value).toLocaleString("ru-RU");
  const card = (oilType) => {
    const oil = byType.get(oilType) || {};
    const transmission = oilType === "transmission";
    const title = transmission ? "Масло в коробке передач" : "Моторное масло";
    const historyRecord = history.find((item) => {
      const label = `${item.service_name || ""} ${item.notes || ""}`;
      return /масл|oil/i.test(label) && (/короб|transmission|gearbox/i.test(label) === transmission);
    });
    const lastDate = oil.last_change_date || historyRecord?.service_date || "";
    const oilNotes = String(oil.notes ?? historyRecord?.notes ?? "").trim();
    const lastMileageRaw = oil.last_change_mileage ?? (transmission ? null : legacyOil.oil_change_mileage);
    const intervalRaw = oil.interval_km ?? (transmission ? null : legacyOil.oil_change_interval_km);
    const hasLastMileage = lastMileageRaw !== null && lastMileageRaw !== undefined && lastMileageRaw !== "";
    const hasInterval = intervalRaw !== null && intervalRaw !== undefined && intervalRaw !== "";
    const lastMileage = Number(lastMileageRaw);
    const interval = Number(intervalRaw);
    const configured = hasLastMileage && hasInterval && Number.isSafeInteger(lastMileage) && Number.isSafeInteger(interval) && interval > 0;
    const nextMileage = configured ? lastMileage + interval : null;
    const remaining = configured && Number.isFinite(currentMileage) ? nextMileage - currentMileage : null;
    let statusClass = "not-set";
    let statusText = "Нет данных";
    let remainingText = "Запиши замену масла, чтобы включить расчёт.";
    if (configured) {
      if (remaining <= 0) {
        statusClass = "overdue";
        statusText = "Пора менять";
        remainingText = remaining === 0 ? "Наступил срок замены" : `Просрочено на ${number(Math.abs(remaining))} км`;
      } else if (remaining <= 1000) {
        statusClass = "soon";
        statusText = "Скоро замена";
        remainingText = `Осталось ${number(remaining)} км`;
      } else {
        statusClass = "normal";
        statusText = "Всё в порядке";
        remainingText = `Осталось ${number(remaining)} км`;
      }
    }
    return `<section class="oil-status-panel" aria-label="Информация: ${title}">
      <div class="oil-status-heading"><div><p class="eyebrow">КОНТРОЛЬ ОБСЛУЖИВАНИЯ</p><h2>${title}</h2></div><span class="oil-status-badge oil-status-${statusClass}">${statusText}</span></div>
      <div class="oil-status-grid">
        <div class="oil-status-tile"><span>Последняя замена</span><strong>${escapeHtml(lastDate || "Не указана")}</strong></div>
        <div class="oil-status-tile"><span>Пробег при замене</span><strong>${configured ? number(lastMileage) + " км" : "—"}</strong></div>
        <div class="oil-status-tile"><span>Интервал замены</span><strong>${configured ? number(interval) + " км" : "—"}</strong></div>
        <div class="oil-status-tile"><span>Следующая замена</span><strong>${configured ? number(nextMileage) + " км" : "—"}</strong></div>
      </div>
      <p class="oil-status-remaining oil-status-remaining-${statusClass}">${remainingText}</p>
      <div class="oil-status-note"><span>Примечание</span><p>${oilNotes ? escapeHtml(oilNotes) : "Не добавлено"}</p></div>
      <div class="oil-status-actions" aria-label="Действия: ${title}">
        <button type="button" class="oil-status-action oil-status-edit" data-oil-action="edit" data-oil-type="${oilType}"
          data-oil-date="${escapeHtml(lastDate)}" data-oil-mileage="${hasLastMileage && Number.isSafeInteger(lastMileage) ? lastMileage : ""}"
          data-oil-interval="${hasInterval && Number.isSafeInteger(interval) ? interval : ""}" data-oil-notes="${escapeHtml(oilNotes)}"
          aria-label="Изменить данные: ${title}" title="Изменить данные">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>
        </button>
        ${configured ? `<button type="button" class="oil-status-action oil-status-delete" data-oil-action="delete" data-oil-type="${oilType}"
          aria-label="Полностью удалить данные: ${title}" title="Удалить данные">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>
        </button>` : ""}
      </div>
    </section>`;
  };
  return `<section class="oil-status-group" aria-label="Контроль масла">
    <div class="section-heading"><h2>Контроль масла</h2><span class="muted">Двигатель и коробка</span></div>
    ${card("engine")}
    ${card("transmission")}
    <button type="button" class="action-chip" data-oil-add>＋ Добавить или настроить масло</button>
  </section>`;
}
function listMarkup(reminders) {
  if (!reminders.length) return '<div class="reminders-empty"><div class="reminders-empty-icon">◷</div><strong>Напоминаний пока нет</strong><p class="muted">Создайте первое напоминание — оно появится здесь.</p></div>';
  return [...reminders].sort((a, b) => String(a.reminder_date).localeCompare(String(b.reminder_date))).map((item) => {
    const status = reminderStatus(item.reminder_date);
    return `<article class="reminder-item reminder-${status.className}" data-reminder-id="${Number(item.id)}">
      <span class="reminder-item-icon" title="${status.label}" aria-label="${status.label}">◷</span>
      <div class="reminder-item-content"><strong>${escapeHtml(item.title)}</strong><small>${formatDate(item.reminder_date)} · ${status.label}</small></div>
      <div class="reminder-item-actions">
        <button type="button" data-reminder-action="edit" data-reminder-id="${Number(item.id)}">Изменить</button>
        <button type="button" data-reminder-action="delete" data-reminder-id="${Number(item.id)}">Удалить</button>
      </div>
    </article>`;
  }).join("");
}
export function renderReminders(dashboard = {}) {
  const reminders = Array.isArray(dashboard.reminders) ? dashboard.reminders : [];
  const now = new Date();
  const year = now.getFullYear(), month = now.getMonth(), selectedDay = now.getDate();
  return `<section class="reminders-screen" data-calendar-year="${year}" data-calendar-month="${month}" data-selected-day="${selectedDay}">
    <div class="reminders-heading"><div><p class="eyebrow">ПЛАНЫ И СРОКИ</p><p class="muted">Важные даты и обслуживание автомобиля</p></div><span class="reminders-counter">${reminders.length} <small>активных</small></span></div>
    <section class="calendar-panel">
      <h3 class="calendar-events-title">Календарь событий</h3>
      <div class="calendar-header"><button class="calendar-nav" data-calendar-shift="-1" aria-label="Предыдущий месяц">‹</button><strong data-calendar-title>${monthNames[month]} ${year}</strong><button class="calendar-nav" data-calendar-shift="1" aria-label="Следующий месяц">›</button></div>
      <div data-calendar-content>${calendarMarkup(year, month, selectedDay, reminders)}</div>
      <div class="calendar-legend"><span><i></i> Сегодня</span><span><b></b> Выбранный день</span><span><em></em> Есть напоминание</span></div>
    </section>
    <section class="reminders-list-section"><div class="section-heading"><h2>Список напоминаний</h2><span class="muted" data-reminder-date>Все активные</span></div><div data-reminder-list>${listMarkup(reminders)}</div></section>
    <button class="reminder-add-button" data-action="reminder" aria-label="Создать напоминание">
      <span class="reminder-watch-strap reminder-watch-strap-left"><span>СОЗДАТЬ</span></span>
      <span class="reminder-watch-face" aria-hidden="true">
        <svg viewBox="0 0 48 48" role="img">
          <circle cx="24" cy="24" r="17.5" fill="none" stroke="currentColor" stroke-width="2.2"/>
          <path d="M24 13v11l7 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M18 4h12M18 44h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".7"/>
          <circle cx="36.5" cy="11.5" r="7.5" fill="#142630" stroke="#e6bd82" stroke-width="1.5"/>
          <path d="M36.5 8v7M33 11.5h7" stroke="#f3d5a6" stroke-width="1.8" stroke-linecap="round"/>
        </svg>
      </span>
      <span class="reminder-watch-strap reminder-watch-strap-right"><span>НАПОМИНАНИЕ</span></span>
    </button><p class="notice">Напоминания привязаны к выбранному автомобилю.</p>
    ${oilChangeMarkup(dashboard)}
  </section>`;
}
export function initReminderCalendar(root, dashboard = {}) {
  const screenState = root.querySelector(".reminders-screen");
  if (!screenState) return;
  root._reminderCalendarState = { year: Number(screenState.dataset.calendarYear), month: Number(screenState.dataset.calendarMonth), selectedDay: Number(screenState.dataset.selectedDay), reminders: Array.isArray(dashboard.reminders) ? dashboard.reminders : [] };
  if (root.dataset.reminderCalendarBound === "true") return;
  root.dataset.reminderCalendarBound = "true";
  function render() {
    const state = root._reminderCalendarState;
    root.querySelector("[data-calendar-title]").textContent = `${monthNames[state.month]} ${state.year}`;
    root.querySelector("[data-calendar-content]").innerHTML = calendarMarkup(state.year, state.month, state.selectedDay, state.reminders);
    root.querySelector("[data-reminder-date]").textContent = "Все активные";
    root.querySelector("[data-reminder-list]").innerHTML = listMarkup(state.reminders);
  }
  root.addEventListener("click", (event) => {
    const state = root._reminderCalendarState;
    const shift = event.target.closest("[data-calendar-shift]");
    if (shift) {
      state.month += Number(shift.dataset.calendarShift);
      if (state.month < 0) { state.month = 11; state.year--; }
      if (state.month > 11) { state.month = 0; state.year++; }
      state.selectedDay = Math.min(state.selectedDay, new Date(state.year, state.month + 1, 0).getDate());
      render(); return;
    }
    const day = event.target.closest("[data-calendar-day]");
    if (day) { state.selectedDay = Number(day.dataset.calendarDay); render(); }
  });
}
