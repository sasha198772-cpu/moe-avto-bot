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
