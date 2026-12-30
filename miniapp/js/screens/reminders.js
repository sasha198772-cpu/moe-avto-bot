const monthNames = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"
];
const weekDays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function calendarMarkup(year, month, selectedDay) {
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push('<span class="calendar-blank" aria-hidden="true"></span>');
  for (let day = 1; day <= daysInMonth; day++) {
    const isToday = isCurrentMonth && today.getDate() === day;
    const selected = selectedDay === day;
    cells.push(`<button class="calendar-day${isToday ? " today" : ""}${selected ? " selected" : ""}" data-calendar-day="${day}" aria-pressed="${selected}" aria-label="${day} ${monthNames[month]} ${year}">${day}</button>`);
  }
  return `
    <div class="calendar-weekdays">${weekDays.map(day => `<span>${day}</span>`).join("")}</div>
    <div class="calendar-days">${cells.join("")}</div>
  `;
}

export function renderReminders() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  return `
    <section class="reminders-screen" data-calendar-year="${year}" data-calendar-month="${month}" data-selected-day="${now.getDate()}">
      <div class="reminders-heading">
        <div>
          <p class="eyebrow">ПЛАНЫ И СРОКИ</p>
          <h2>Напоминания</h2>
          <p class="muted">Важные даты и обслуживание автомобиля</p>
        </div>
        <span class="reminders-counter">0 <small>активных</small></span>
      </div>

      <section class="calendar-panel">
        <div class="calendar-header">
          <button class="calendar-nav" data-calendar-shift="-1" aria-label="Предыдущий месяц">‹</button>
          <strong data-calendar-title>${monthNames[month]} ${year}</strong>
          <button class="calendar-nav" data-calendar-shift="1" aria-label="Следующий месяц">›</button>
        </div>
        <div data-calendar-content>${calendarMarkup(year, month, now.getDate())}</div>
        <div class="calendar-legend"><span><i></i> Сегодня</span><span><b></b> Выбранный день</span></div>
      </section>

      <section class="reminders-list-section">
        <div class="section-heading">
          <h2>Список напоминаний</h2>
          <span class="muted" data-reminder-date>${now.getDate()} ${monthNames[month]}</span>
        </div>
        <div class="reminders-empty">
          <div class="reminders-empty-icon">◷</div>
          <strong>На этот день ничего не запланировано</strong>
          <p class="muted">Добавленные напоминания появятся здесь. Например: замена масла, страховка или техосмотр.</p>
        </div>
      </section>

      <button class="reminder-add-button" data-action="reminder">＋ Создать напоминание</button>
      <p class="notice">Напоминания будут привязаны к выбранному автомобилю.</p>
    </section>
  `;
}

export function initReminderCalendar(root) {
  const state = root.querySelector(".reminders-screen");
  if (!state) return;
  let year = Number(state.dataset.calendarYear);
  let month = Number(state.dataset.calendarMonth);
  let selectedDay = Number(state.dataset.selectedDay);

  function render() {
    root.querySelector("[data-calendar-title]").textContent = `${monthNames[month]} ${year}`;
    root.querySelector("[data-calendar-content]").innerHTML = calendarMarkup(year, month, selectedDay);
    root.querySelector("[data-reminder-date]").textContent = `${selectedDay} ${monthNames[month]}`;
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
