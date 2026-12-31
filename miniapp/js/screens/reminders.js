const monthNames = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"
];
const weekDays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function isoDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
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
  return `
    <div class="calendar-weekdays">${weekDays.map(day => `<span>${day}</span>`).join("")}</div>
    <div class="calendar-days">${cells.join("")}</div>
  `;
}

export function renderReminders(dashboard = {}) {
  const reminders = Array.isArray(dashboard.reminders) ? dashboard.reminders : [];
  const today = new Date();
  const initial = reminders[0]?.reminder_date;
  const initialDate = /^\d{4}-\d{2}-\d{2}$/.test(initial || "") ? new Date(`${initial}T12:00:00`) : today;
  const year = initialDate.getFullYear();
  const month = initialDate.getMonth();
  const selectedDay = initialDate.getDate();
  const selectedDate = isoDate(year, month, selectedDay);

  function listMarkup(date) {
    const matches = reminders.filter((item) => item.reminder_date === date);
    return matches.length
      ? matches.map((item) => `<article class="reminder-item"><span class="reminder-item-icon">◷</span><div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.reminder_date)}</small></div></article>`).join("")
      : '<div class="reminders-empty"><div class="reminders-empty-icon">◷</div><strong>На этот день ничего не запланировано</strong><p class="muted">Выберите дату с отметкой или создайте новое напоминание.</p></div>';
  }

  return `
    <section class="reminders-screen" data-calendar-year="${year}" data-calendar-month="${month}" data-selected-day="${selectedDay}">
      <div class="reminders-heading">
        <div>
          <p class="eyebrow">ПЛАНЫ И СРОКИ</p>
          <h2>Напоминания</h2>
          <p class="muted">Важные даты и обслуживание автомобиля</p>
        </div>
        <span class="reminders-counter">${reminders.length} <small>активных</small></span>
      </div>

      <section class="calendar-panel">
        <div class="calendar-header">
          <button class="calendar-nav" data-calendar-shift="-1" aria-label="Предыдущий месяц">‹</button>
          <strong data-calendar-title>${monthNames[month]} ${year}</strong>
          <button class="calendar-nav" data-calendar-shift="1" aria-label="Следующий месяц">›</button>
        </div>
        <div data-calendar-content>${calendarMarkup(year, month, selectedDay, reminders)}</div>
        <div class="calendar-legend"><span><i></i> Сегодня</span><span><b></b> Выбранный день</span><span><em></em> Есть напоминание</span></div>
      </section>

      <section class="reminders-list-section">
        <div class="section-heading">
          <h2>Список напоминаний</h2>
          <span class="muted" data-reminder-date>${selectedDay} ${monthNames[month]}</span>
        </div>
        <div data-reminder-list>${listMarkup(selectedDate)}</div>
      </section>

      <button class="reminder-add-button" data-action="reminder">＋ Создать напоминание</button>
      <p class="notice">Напоминания привязаны к выбранному автомобилю.</p>
    </section>
  `;
}

export function initReminderCalendar(root, dashboard = {}) {
  root._reminderCalendarData = Array.isArray(dashboard.reminders) ? dashboard.reminders : [];
  if (root.dataset.reminderCalendarBound === "true") return;
  root.dataset.reminderCalendarBound = "true";
  const state = root.querySelector(".reminders-screen");
  if (!state) return;
  let year = Number(state.dataset.calendarYear);
  let month = Number(state.dataset.calendarMonth);
  let selectedDay = Number(state.dataset.selectedDay);
  function getReminders() {
    return Array.isArray(root._reminderCalendarData) ? root._reminderCalendarData : [];
  }

  function render() {
    const reminders = getReminders();
    root.querySelector("[data-calendar-title]").textContent = `${monthNames[month]} ${year}`;
    root.querySelector("[data-calendar-content]").innerHTML = calendarMarkup(year, month, selectedDay, reminders);
    root.querySelector("[data-reminder-date]").textContent = `${selectedDay} ${monthNames[month]}`;
    const date = isoDate(year, month, selectedDay);
    const matches = reminders.filter((item) => item.reminder_date === date);
    root.querySelector("[data-reminder-list]").innerHTML = matches.length
      ? matches.map((item) => `<article class="reminder-item"><span class="reminder-item-icon">◷</span><div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.reminder_date)}</small></div></article>`).join("")
      : '<div class="reminders-empty"><div class="reminders-empty-icon">◷</div><strong>На этот день ничего не запланировано</strong><p class="muted">Выберите дату с отметкой или создайте новое напоминание.</p></div>';
  }

  root.addEventListener("click", (event) => {
    const shift = event.target.closest("[data-calendar-shift]");
    if (shift) {
      month += Number(shift.dataset.calendarShift);
      if (month < 0) { month = 11; year--; }
      if (month > 11) { month = 0; year++; }
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      selectedDay = Math.min(selectedDay, daysInMonth);
      render();
      return;
    }
    const day = event.target.closest("[data-calendar-day]");
    if (day) {
      selectedDay = Number(day.dataset.calendarDay);
      render();
    }
  });
}
