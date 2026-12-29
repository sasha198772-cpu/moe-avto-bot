/**
 * Parse a vehicle mileage value using the formats accepted by the legacy Worker.
 *
 * Accepted examples include standard thousands grouping and speech-recognition
 * splits such as "320 0 44" / "320.0.44" for the spoken value 320044.
 * Invalid values return NaN (the legacy caller relies on this contract).
 */
export function parseMileage(value) {
  const input = String(value ?? "").trim();
  const valid =
    /^\d+$/.test(input) ||
    /^\d{1,3}(?:\s\d{1,3})+$/.test(input) ||
    /^\d{1,3}(?:\.\d{1,3})+$/.test(input) ||
    /^\d{1,3}(?:-\d{1,3})+$/.test(input);

  if (!valid) return NaN;

  const mileage = Number(input.replace(/[\s.-]/g, ""));
  return Number.isSafeInteger(mileage) ? mileage : NaN;
}
