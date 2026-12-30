const API_BASE = "https://auto-helper-test-2026-12-23.sasha198772.workers.dev/api/v1";

export class MiniAppApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "MiniAppApiError";
    this.status = status;
  }
}

export async function apiRequest(path, options = {}) {
  const telegram = window.Telegram;
  const webApp = telegram?.WebApp;

  // Safe diagnostics only: never log or display the raw Telegram initData.
  console.info("Mini App Telegram diagnostics:", {
    telegramSdkLoaded: Boolean(telegram),
    webAppAvailable: Boolean(webApp),
    initDataPresent: Boolean(webApp?.initData),
    initDataLength: webApp?.initData?.length || 0,
    platform: webApp?.platform || "unknown",
    version: webApp?.version || "unknown"
  });

  if (!webApp) {
    throw new MiniAppApiError(
      "Диагностика: Telegram WebApp SDK не обнаружен. Откройте приложение кнопкой меню внутри Telegram.",
      401
    );
  }

  const initData = webApp.initData || "";
  if (!initData) {
    throw new MiniAppApiError(
      "Диагностика: Telegram WebApp загружен, но не передал initData. Значит, Telegram открыл страницу без данных авторизации.",
      401
    );
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method: options.method || "GET",
    headers: {
      "Authorization": `tma ${initData}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {})
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new MiniAppApiError("Сервер вернул некорректный ответ.", response.status);
  }

  if (!response.ok || payload?.ok !== true) {
    throw new MiniAppApiError(payload?.error || `Ошибка сервера (${response.status}).`, response.status);
  }
  return payload.data;
}

export function getBootstrap() {
  return apiRequest("/bootstrap");
}

export function switchActiveVehicle(vehicleId) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/active`, { method: "PUT" });
}
