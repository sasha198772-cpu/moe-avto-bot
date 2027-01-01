const encoder = new TextEncoder();
const DEFAULT_MAX_AGE_SECONDS = 60 * 60;
const DEFAULT_FUTURE_TOLERANCE_SECONDS = 30;
const MAX_INIT_DATA_LENGTH = 16 * 1024;

function invalidInitData(diagnosticCode) {
  return Object.assign(new Error("Invalid Telegram Mini App initData"), { status: 401, diagnosticCode });
}

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function hmacSha256(keyBytes, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return crypto.subtle.sign("HMAC", key, encoder.encode(value));
}

/**
 * Validates Telegram Web App initData using the bot token.
 * Never trust the user object until this function has succeeded.
 */
export async function validateTelegramWebAppInitData(rawInitData, botToken, options = {}) {
  const maxAgeSeconds = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  const futureToleranceSeconds = options.futureToleranceSeconds ?? DEFAULT_FUTURE_TOLERANCE_SECONDS;
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (
    typeof rawInitData !== "string" ||
    rawInitData.length === 0 ||
    rawInitData.length > MAX_INIT_DATA_LENGTH ||
    typeof botToken !== "string" ||
    botToken.length === 0 ||
    !Number.isSafeInteger(maxAgeSeconds) ||
    maxAgeSeconds < 0 ||
    !Number.isSafeInteger(futureToleranceSeconds) ||
    futureToleranceSeconds < 0 ||
    !Number.isSafeInteger(nowSeconds)
  ) {
    throw invalidInitData("invalid_input");
  }

  let params;
  try {
    params = new URLSearchParams(rawInitData);
  } catch {
    throw invalidInitData("malformed_query");
  }

  const values = new Map();
  for (const [key, value] of params.entries()) {
    if (values.has(key)) throw invalidInitData("duplicate_parameter");
    values.set(key, value);
  }

  const receivedHash = values.get("hash");
  const authDateRaw = values.get("auth_date");
  const userRaw = values.get("user");

  if (
    typeof receivedHash !== "string" ||
    !/^[a-f0-9]{64}$/i.test(receivedHash) ||
    typeof authDateRaw !== "string" ||
    !/^\d+$/.test(authDateRaw) ||
    typeof userRaw !== "string"
  ) {
    throw invalidInitData("missing_or_invalid_required_fields");
  }

  const authDate = Number(authDateRaw);
  if (!Number.isSafeInteger(authDate)) throw invalidInitData("invalid_auth_date");
  if (authDate > nowSeconds + futureToleranceSeconds) throw invalidInitData("auth_date_in_future");
  if (maxAgeSeconds > 0 && nowSeconds - authDate > maxAgeSeconds) throw invalidInitData("auth_date_expired");

  const dataCheckString = Array.from(values.entries())
    .filter(([key]) => key !== "hash" && key !== "signature")
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = await hmacSha256(encoder.encode("WebAppData"), botToken);
  const calculatedHash = toHex(await hmacSha256(secretKey, dataCheckString));

  if (!constantTimeEqual(calculatedHash, receivedHash.toLowerCase())) {
    throw invalidInitData("hash_mismatch");
  }

  let user;
  try {
    user = JSON.parse(userRaw);
  } catch {
    throw invalidInitData("invalid_user_json");
  }

  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
    throw invalidInitData("invalid_user_id");
  }

  return {
    user: {
      id: user.id,
      first_name: typeof user.first_name === "string" ? user.first_name : "",
      last_name: typeof user.last_name === "string" ? user.last_name : undefined,
      username: typeof user.username === "string" ? user.username : undefined,
      language_code: typeof user.language_code === "string" ? user.language_code : undefined
    },
    authDate
  };
}
