const API_BASE = "https://throbbing-math-2bc5.sasha198772.workers.dev/api/v1";

export class MiniAppApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "MiniAppApiError";
    this.status = status;
  }
}

export async function apiRequest(path, options = {}) {
  const webApp = window.Telegram?.WebApp;
  if (!webApp) {
    throw new MiniAppApiError(
      "Telegram WebApp SDK не обнаружен. Откройте приложение кнопкой внутри Telegram.",
      401
    );
  }

  const initData = webApp.initData || "";
  if (!initData) {
    throw new MiniAppApiError(
      "Telegram не передал данные авторизации. Откройте приложение из тестового бота.",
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

export function getVehicleDashboard(vehicleId) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/dashboard`);
}

export function switchActiveVehicle(vehicleId) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/active`, { method: "PUT" });
}

export function setLanguage(language) {
  return apiRequest("/me/language", { method: "PATCH", body: { language } });
}

export function createVehicle(vehicle) {
  return apiRequest("/vehicles", { method: "POST", body: vehicle });
}

export function updateVehicle(vehicleId, vehicle) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}`, { method: "PATCH", body: vehicle });
}

export async function uploadVehiclePhoto(vehicleId, photoBlob) {
  const webApp = window.Telegram?.WebApp;
  const initData = webApp?.initData || "";
  if (!initData) throw new MiniAppApiError("Telegram не передал данные авторизации.", 401);
  const form = new FormData();
  form.append("photo", photoBlob, "vehicle.jpg");
  const response = await fetch(`${API_BASE}/vehicles/${encodeURIComponent(vehicleId)}/photo`, {
    method: "POST",
    headers: { "Authorization": `tma ${initData}` },
    body: form
  });
  let payload;
  try { payload = await response.json(); }
  catch { throw new MiniAppApiError("Сервер вернул некорректный ответ.", response.status); }
  if (!response.ok || payload?.ok !== true) {
    throw new MiniAppApiError(payload?.error || `Ошибка сервера (${response.status}).`, response.status);
  }
  return payload.data;
}

export function createExpense(vehicleId, expense) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/expenses`, { method: "POST", body: expense });
}

export function updateExpense(vehicleId, expenseId, expense) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/expenses/${encodeURIComponent(expenseId)}`, { method: "PATCH", body: expense });
}

export function deleteExpense(vehicleId, expenseId) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/expenses/${encodeURIComponent(expenseId)}`, { method: "DELETE" });
}

export function createMaintenance(vehicleId, record) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/maintenance`, { method: "POST", body: record });
}

export function createReminder(vehicleId, reminder) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/reminders`, { method: "POST", body: reminder });
}

export function updateReminder(vehicleId, reminderId, reminder) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/reminders/${encodeURIComponent(reminderId)}`, { method: "PATCH", body: reminder });
}

export function deleteReminder(vehicleId, reminderId) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/reminders/${encodeURIComponent(reminderId)}`, { method: "DELETE" });
}

export function updateMileage(vehicleId, mileage) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/mileage`, { method: "PATCH", body: { mileage } });
}

export function createDocument(vehicleId, document) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/documents`, { method: "POST", body: document });
}
export function updateDocument(vehicleId, documentId, document) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/documents/${encodeURIComponent(documentId)}`, { method: "PATCH", body: document });
}
export function deleteDocument(vehicleId, documentId) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/documents/${encodeURIComponent(documentId)}`, { method: "DELETE" });
}
export function getDocumentHistory(vehicleId, documentId) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/documents/${encodeURIComponent(documentId)}/history`);
}


export async function getVehiclePhoto(vehicleId) {
  const webApp = window.Telegram?.WebApp;
  const initData = webApp?.initData || "";
  if (!initData) {
    throw new MiniAppApiError("Telegram не передал данные авторизации.", 401);
  }
  const response = await fetch(`${API_BASE}/vehicles/${encodeURIComponent(vehicleId)}/photo`, {
    method: "GET",
    headers: { "Authorization": `tma ${initData}` }
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new MiniAppApiError(`Не удалось загрузить фотографию (${response.status}).`, response.status);
  }
  return response.blob();
}


export async function submitVoiceCommand(audioBlob, durationSeconds) {
  const webApp = window.Telegram?.WebApp;
  const initData = webApp?.initData || "";
  if (!initData) {
    throw new MiniAppApiError("Telegram не передал данные авторизации. Откройте приложение из тестового бота.", 401);
  }
  if (!(audioBlob instanceof Blob) || !audioBlob.size) {
    throw new MiniAppApiError("Аудиозапись пустая. Попробуйте ещё раз.", 400);
  }
  const form = new FormData();
  const mimeType = audioBlob.type || "audio/webm";
  const extension = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "m4a" : "webm";
  form.append("audio", audioBlob, `voice.${extension}`);
  form.append("duration", String(durationSeconds));
  const response = await fetch(`${API_BASE}/voice/command`, {
    method: "POST",
    headers: { "Authorization": `tma ${initData}` },
    body: form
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

export function updateOilSettings(vehicleId, settings) {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/oil-settings`, { method: "PATCH", body: settings });
}

export function deleteOilSettings(vehicleId, oilType = "engine") {
  return apiRequest(`/vehicles/${encodeURIComponent(vehicleId)}/oil-settings`, {
    method: "DELETE",
    headers: { "X-Confirm-Delete": "true", "X-Oil-Type": oilType }
  });
}
