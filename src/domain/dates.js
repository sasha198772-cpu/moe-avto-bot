/**
 * Date helpers for the legacy DD.MM.YYYY input and Kazakhstan-local day.
 * The parser is intentionally strict: it does not trim or normalize input.
 */
export function parseDayMonthYear(value) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(value ?? ""));
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return {
    day,
    month,
    year,
    isoDate: year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0")
  };
}

export function getKazakhstanToday(now = Date.now()) {
  return new Date(now + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function daysUntilISODate(date, today = getKazakhstanToday()) {
  return Math.ceil(
    (Date.parse(date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000
  );
}


export function parseISODate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ""));
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day, isoDate: value };
}
