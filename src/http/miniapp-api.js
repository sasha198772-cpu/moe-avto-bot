import { validateTelegramWebAppInitData } from "../telegram/webapp-auth.js";
import { transcribeVoiceAudio, VoiceInputError } from "../telegram/voice-input.js";
import { parseVoiceCommand, isOilChangeMutationRequest } from "../telegram/voice-command.js";
import { enrichVoiceExpenseIntent } from "../telegram/voice-expense-intent.js";
import { enrichVoiceDocumentIntent } from "../telegram/voice-document-intent.js";
import { listVoiceCorrectionRules } from "../data/voice-correction-dictionary.js";
import { consumeVoiceRequestLimit } from "../data/voice-request-limits.js";
import { getUserLanguage } from "../application/user-service.js";
import { getKazakhstanToday } from "../domain/dates.js";
import { getVehiclePhotoForOwner, saveVehiclePhotoForOwner } from "../data/vehicle-photos.js";
import {
  getMiniAppBootstrap,
  getMiniAppVehicleDashboard,
  createMiniAppVehicle,
  updateMiniAppVehicle,
  switchMiniAppVehicle,
  deleteMiniAppVehicle,
  updateMiniAppMileage,
  updateMiniAppOilSettings,
  deleteMiniAppOilSettings,
  createMiniAppExpense,
  updateMiniAppExpense,
  deleteMiniAppExpense,
  createMiniAppMaintenance,
  createMiniAppReminder,
  createMiniAppDocument,
  getMiniAppDocumentHistory,
  updateMiniAppDocument,
  deleteMiniAppDocument,
  updateMiniAppLanguage
} from "../application/miniapp-service.js";

const API_PREFIX = "/api/v1";
const MAX_BODY_BYTES = 32 * 1024;

function jsonResponse(data, status, origin) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, PUT, DELETE, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type, X-Confirm-Delete, X-Oil-Type";
    headers["Access-Control-Max-Age"] = "600";
  }
  return new Response(status === 204 ? null : JSON.stringify(data), { status, headers });
}

async function readJsonBody(request) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw Object.assign(new Error("Content-Type must be application/json"), { status: 415 });
  }
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    throw Object.assign(new Error("Request body is too large"), { status: 413 });
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    throw Object.assign(new Error("Request body is too large"), { status: 413 });
  }
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("Invalid JSON body"), { status: 400 });
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw Object.assign(new Error("JSON body must be an object"), { status: 400 });
  }
  return value;
}

function parseId(value) {
  if (!/^\d+$/.test(value || "")) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function routeNotFound() {
  return Object.assign(new Error("Route not found"), { status: 404 });
}

async function handleMiniAppVoiceCommand(request, env, ownerId) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    throw Object.assign(new Error("Voice audio must be sent as multipart/form-data"), { status: 415 });
  }
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > 8 * 1024 * 1024 + 64 * 1024) {
    throw Object.assign(new Error("Voice recording is too large"), { status: 413 });
  }
  const form = await request.formData();
  const audio = form.get("audio");
  const durationSeconds = Number(form.get("duration"));
  if (!audio || typeof audio.arrayBuffer !== "function" || !Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 12) {
    throw Object.assign(new Error("A valid voice recording of up to 12 seconds is required"), { status: 400 });
  }
  if (audio.size <= 0 || audio.size > 8 * 1024 * 1024) {
    throw Object.assign(new Error("Voice recording is too large or empty"), { status: 413 });
  }
  const allowed = await consumeVoiceRequestLimit(env.DB, ownerId);
  if (!allowed) throw Object.assign(new Error("Voice request limit reached. Try again in a few minutes."), { status: 429 });
  const locale = await getUserLanguage(env.DB, ownerId);
  const transcript = await transcribeVoiceAudio({
    audio: await audio.arrayBuffer(),
    durationSeconds,
    ai: env.AI
  });
  const correctionRules = await listVoiceCorrectionRules(env.DB, ownerId);
  let command = parseVoiceCommand(transcript, locale, getKazakhstanToday(), correctionRules);
  command = await enrichVoiceDocumentIntent({ ai: env.AI, transcript, parsed: command, todayIso: getKazakhstanToday() });
  command = await enrichVoiceExpenseIntent({ ai: env.AI, transcript, parsed: command, todayIso: getKazakhstanToday() });
  if (command.intent !== "oil_change_status" && isOilChangeMutationRequest(transcript, correctionRules)) {
    command = { intent: "oil_settings_form", status: "ready", confidence: 0.99 };
  }
  return { transcript, command };
}

async function uploadMiniAppVehiclePhoto(request, db, ownerId, vehicleId, botToken) {
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > 10 * 1024 * 1024) {
    throw Object.assign(new Error("Фотография слишком большая. Максимум 9 МБ."), { status: 413 });
  }

  const form = await request.formData();
  const photo = form.get("photo");
  if (!photo || typeof photo.arrayBuffer !== "function" || photo.size <= 0) {
    throw Object.assign(new Error("Не удалось получить файл фотографии."), { status: 400 });
  }
  if (photo.size > 9 * 1024 * 1024) {
    throw Object.assign(new Error("Фотография слишком большая. Максимум 9 МБ."), { status: 413 });
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
    throw Object.assign(new Error("Поддерживаются фотографии JPG, PNG и WebP."), { status: 415 });
  }

  const telegramForm = new FormData();
  telegramForm.append("chat_id", ownerId);
  telegramForm.append("photo", photo, "vehicle.jpg");
  const telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
    method: "POST",
    body: telegramForm
  });
  let telegramPayload;
  try { telegramPayload = await telegramResponse.json(); }
  catch { throw Object.assign(new Error("Telegram вернул некорректный ответ при загрузке фотографии."), { status: 502 }); }
  if (!telegramResponse.ok || !telegramPayload?.ok) {
    throw Object.assign(new Error(telegramPayload?.description || "Telegram не смог принять фотографию."), { status: 502 });
  }

  const photos = telegramPayload.result?.photo;
  const fileId = Array.isArray(photos) && photos.length
    ? photos[photos.length - 1]?.file_id
    : null;
  const messageId = telegramPayload.result?.message_id;
  if (!fileId) {
    throw Object.assign(new Error("Telegram не вернул идентификатор фотографии."), { status: 502 });
  }

  try {
    const saved = await saveVehiclePhotoForOwner(db, vehicleId, ownerId, fileId);
    if (!saved) throw Object.assign(new Error("Автомобиль не найден или недоступен."), { status: 404 });
  } finally {
    // The temporary Telegram message is removed; only its file_id remains in vehicle_photos.
    if (messageId) {
      try {
        await fetch(`https://api.telegram.org/bot${botToken}/deleteMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: ownerId, message_id: messageId })
        });
      } catch (error) {
        console.warn("Mini App temporary photo message cleanup failed");
      }
    }
  }

  return { uploaded: true };
}

async function getMiniAppVehiclePhoto(db, ownerId, vehicleId, botToken, origin) {
  const savedPhoto = await getVehiclePhotoForOwner(db, vehicleId, ownerId);
  if (!savedPhoto?.file_id) {
    throw Object.assign(new Error("Vehicle photo not found"), { status: 404 });
  }

  const fileInfoResponse = await fetch(
    `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(savedPhoto.file_id)}`
  );
  if (!fileInfoResponse.ok) {
    throw Object.assign(new Error("Telegram could not locate the vehicle photo"), { status: 502 });
  }

  const fileInfo = await fileInfoResponse.json();
  if (!fileInfo?.ok || typeof fileInfo.result?.file_path !== "string") {
    throw Object.assign(new Error("Telegram returned invalid vehicle photo information"), { status: 502 });
  }

  const photoResponse = await fetch(
    `https://api.telegram.org/file/bot${botToken}/${fileInfo.result.file_path}`
  );
  if (!photoResponse.ok) {
    throw Object.assign(new Error("Telegram could not download the vehicle photo"), { status: 502 });
  }

  const photoBytes = await photoResponse.arrayBuffer();
  const bytes = new Uint8Array(photoBytes);
  let contentType = "";

  // Telegram may serve a valid photo as application/octet-stream.
  // Trust the file signature rather than the HTTP Content-Type header.
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    contentType = "image/jpeg";
  } else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    contentType = "image/png";
  } else if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    contentType = "image/gif";
  } else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    contentType = "image/webp";
  } else {
    throw Object.assign(new Error("Telegram returned an unsupported vehicle photo format"), { status: 502 });
  }

  return new Response(photoBytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Vary": "Origin",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Confirm-Delete, X-Oil-Type"
    }
  });
}

async function dispatch(request, env, ownerId, url) {
  const method = request.method.toUpperCase();
  const parts = url.pathname.slice(API_PREFIX.length).split("/").filter(Boolean);
  if (parts.length === 2 && parts[0] === "voice" && parts[1] === "command" && method === "POST") {
    return handleMiniAppVoiceCommand(request, env, ownerId);
  }
  if (parts.length === 3 && parts[0] === "vehicles" && parts[2] === "photo" && method === "POST") {\n    const vehicleId = parseId(parts[1]);\n    if (!vehicleId) throw routeNotFound();\n    return uploadMiniAppVehiclePhoto(request, env.DB, ownerId, vehicleId, env.BOT_TOKEN);\n  }\n  const body = ["POST", "PATCH"].includes(method) ? await readJsonBody(request) : null;

  if (parts.length === 1 && parts[0] === "bootstrap" && method === "GET") {
    return getMiniAppBootstrap(env.DB, ownerId);
  }

  if (parts.length === 1 && parts[0] === "me" && method === "GET") {
    return getMiniAppBootstrap(env.DB, ownerId);
  }

  if (parts.length === 2 && parts[0] === "me" && parts[1] === "language" && method === "PATCH") {
    await updateMiniAppLanguage(env.DB, ownerId, body.language);
    return { updated: true };
  }

  if (parts.length === 1 && parts[0] === "vehicles" && method === "POST") {
    return createMiniAppVehicle(env.DB, ownerId, body);
  }

  if (parts.length >= 2 && parts[0] === "vehicles") {
    const vehicleId = parseId(parts[1]);
    if (!vehicleId) throw routeNotFound();

    if (parts.length === 3 && parts[2] === "photo" && method === "GET") {
      return getMiniAppVehiclePhoto(env.DB, ownerId, vehicleId, env.BOT_TOKEN, env.MINI_APP_ORIGIN);
    }
    if (parts.length === 3 && parts[2] === "dashboard" && method === "GET") {
      return getMiniAppVehicleDashboard(env.DB, ownerId, vehicleId);
    }
    if (parts.length === 3 && parts[2] === "active" && method === "PUT") {
      return switchMiniAppVehicle(env.DB, ownerId, vehicleId);
    }
    if (parts.length === 3 && parts[2] === "mileage" && method === "PATCH") {
      await updateMiniAppMileage(env.DB, ownerId, vehicleId, body.mileage);
      return { updated: true };
    }
    if (parts.length === 3 && parts[2] === "oil-settings" && method === "PATCH") {
      return updateMiniAppOilSettings(env.DB, ownerId, vehicleId, body);
    }
    if (parts.length === 3 && parts[2] === "oil-settings" && method === "DELETE") {
      if (request.headers.get("X-Confirm-Delete") !== "true") {
        throw Object.assign(new Error("Explicit oil data deletion confirmation is required"), { status: 400 });
      }
      const oilType = request.headers.get("X-Oil-Type") || "engine";
      return deleteMiniAppOilSettings(env.DB, ownerId, vehicleId, oilType);
    }
    if (parts.length === 2 && method === "PATCH") {
      return updateMiniAppVehicle(env.DB, ownerId, vehicleId, body);
    }
    if (parts.length === 2 && method === "DELETE") {
      if (request.headers.get("X-Confirm-Delete") !== "true") {
        throw Object.assign(new Error("Explicit vehicle deletion confirmation is required"), { status: 400 });
      }
      return deleteMiniAppVehicle(env.DB, ownerId, vehicleId);
    }

    if (parts.length === 3 && parts[2] === "expenses" && method === "POST") {
      return createMiniAppExpense(env.DB, ownerId, vehicleId, body);
    }
    if (parts.length === 4 && parts[2] === "expenses") {
      const expenseId = parseId(parts[3]);
      if (!expenseId) throw routeNotFound();
      if (method === "PATCH") return updateMiniAppExpense(env.DB, ownerId, vehicleId, expenseId, body);
      if (method === "DELETE") return deleteMiniAppExpense(env.DB, ownerId, vehicleId, expenseId);
    }

    if (parts.length === 3 && parts[2] === "maintenance" && method === "POST") {
      return createMiniAppMaintenance(env.DB, ownerId, vehicleId, body);
    }
    if (parts.length === 3 && parts[2] === "reminders" && method === "POST") {
      return createMiniAppReminder(env.DB, ownerId, vehicleId, body.title, body.reminder_date);
    }
    if (parts.length === 3 && parts[2] === "documents" && method === "POST") {
      return createMiniAppDocument(env.DB, ownerId, vehicleId, body);
    }
    if (parts.length === 5 && parts[2] === "documents" && parts[4] === "history" && method === "GET") {
      const documentId = parseId(parts[3]);
      if (!documentId) throw routeNotFound();
      return getMiniAppDocumentHistory(env.DB, ownerId, vehicleId, documentId);
    }
    if (parts.length === 4 && parts[2] === "documents") {
      const documentId = parseId(parts[3]);
      if (!documentId) throw routeNotFound();
      if (method === "PATCH") return updateMiniAppDocument(env.DB, ownerId, vehicleId, documentId, body);
      if (method === "DELETE") return deleteMiniAppDocument(env.DB, ownerId, vehicleId, documentId);
    }
  }

  throw routeNotFound();
}

export async function handleMiniAppApi(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== API_PREFIX && !url.pathname.startsWith(API_PREFIX + "/")) {
    return jsonResponse({ error: "Not found" }, 404);
  }

  const configuredOrigin = env.MINI_APP_ORIGIN;
  const requestOrigin = request.headers.get("Origin");
  if (!configuredOrigin) {
    return jsonResponse({ error: "Mini App origin is not configured" }, 503);
  }
  if (!requestOrigin || requestOrigin !== configuredOrigin) {
    return jsonResponse({ error: "Origin not allowed" }, 403);
  }

  if (request.method === "OPTIONS") {
    return jsonResponse({}, 204, configuredOrigin);
  }

  if (!["GET", "POST", "PATCH", "PUT", "DELETE"].includes(request.method.toUpperCase())) {
    return jsonResponse({ error: "Method not allowed" }, 405, configuredOrigin);
  }

  if (!env.DB || !env.BOT_TOKEN) {
    return jsonResponse({ error: "Mini App API is not configured" }, 503, configuredOrigin);
  }

  try {
    const authorization = request.headers.get("Authorization") || "";
    if (!authorization.startsWith("tma ") || authorization.length <= 4) {
      return jsonResponse({ error: "Telegram authorization required" }, 401, configuredOrigin);
    }

    const identity = await validateTelegramWebAppInitData(authorization.slice(4), env.BOT_TOKEN, {
      maxAgeSeconds: 24 * 60 * 60
    });
    const result = await dispatch(request, env, String(identity.user.id), url);
    if (result instanceof Response) return result;
    return jsonResponse({ ok: true, data: result ?? null }, 200, configuredOrigin);
  } catch (error) {
    if (error?.diagnosticCode) {
      // Log only a fixed reason code; never log initData, hashes, tokens, or user data.
      console.warn("Mini App auth rejected:", error.diagnosticCode);
    }
    const voiceError = error instanceof VoiceInputError;
    const voiceStatus = voiceError
      ? (error.code === "NOT_CONFIGURED" || error.code === "TRANSCRIPTION_FAILED" ? 503 : 400)
      : null;
    const status = voiceStatus ?? (Number.isInteger(error?.status)
      ? error.status
      : error?.name === "MiniAppNotFoundError"
        ? 404
        : error instanceof TypeError || error instanceof RangeError
          ? 400
          : 500);
    if (status >= 500) console.error("Mini App API error:", error);
    const message = status >= 500 && !voiceError ? "Internal server error" : error.message;
    return jsonResponse({ ok: false, error: message }, status, configuredOrigin);
  }
}
