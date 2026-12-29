/**
 * Parse a vehicle mileage value using the formats accepted by the legacy Worker.
 *
 * Accepted examples: "12345", "12 345", "12.345", "320-046".
 * Invalid values return NaN (the legacy caller relies on this contract).
 */
export function parseMileage(value) {
  const input = String(value ?? "").trim();
  const valid =
    /^\d+$/.test(input) ||
    /^\d{1,3}(?:\s\d{3})+$/.test(input) ||
    /^\d{1,3}(?:\.\d{3})+$/.test(input) ||
    /^\d{1,3}(?:-\d{3})+$/.test(input);

  if (!valid) return NaN;

  const mileage = Number(input.replace(/[\s.-]/g, ""));
  return Number.isSafeInteger(mileage) ? mileage : NaN;
}
