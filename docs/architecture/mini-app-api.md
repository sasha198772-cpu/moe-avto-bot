# Mini App API foundation

This implementation is intentionally isolated in `refactor/miniapp-foundation-20261227`.
It is not merged into `test` or `main`, and this branch is not configured as a Cloudflare deployment branch.

## Security model

- The browser sends Telegram's raw `Telegram.WebApp.initData` in `Authorization: tma <initData>`.
- The Worker verifies the HMAC-SHA-256 signature using the existing `BOT_TOKEN` secret.
- The server rejects duplicate query parameters, missing/invalid hashes, malformed users, stale data (24-hour maximum age), and timestamps more than 30 seconds in the future.
- Only the Telegram user ID from the verified payload is used as the owner identity. A client-supplied owner ID is never accepted.
- All vehicle operations first verify that the vehicle belongs to the verified Telegram account. Expense and document operations additionally scope records by owner and vehicle.
- The API requires an exact `Origin` match against the non-secret Worker variable `MINI_APP_ORIGIN`; wildcard CORS is not used.
- Responses are marked `Cache-Control: no-store`. The API does not use cookies or browser local storage for authentication.
- Request JSON bodies are limited to 32 KiB. Vehicle deletion requires the explicit `X-Confirm-Delete: true` header.

## HTTP contract

Base path: `/api/v1`

Authorization on all non-preflight requests:

```http
Authorization: tma <raw Telegram.WebApp.initData>
Content-Type: application/json
```

Routes:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/bootstrap` | Verified user, language, profile counters, vehicles and active vehicle |
| GET | `/me` | Same initial account payload |
| PATCH | `/me/language` | Change language (`kk`, `ru`, `en`) |
| POST | `/vehicles` | Register a vehicle |
| PATCH | `/vehicles/:vehicleId` | Update an owned vehicle |
| DELETE | `/vehicles/:vehicleId` | Delete an owned vehicle and its vehicle-scoped records; requires explicit confirmation header |
| PUT | `/vehicles/:vehicleId/active` | Select an owned vehicle |
| GET | `/vehicles/:vehicleId/dashboard` | Vehicle, mileage/oil settings, expenses, maintenance, reminders and documents |
| PATCH | `/vehicles/:vehicleId/mileage` | Update current mileage |
| PATCH | `/vehicles/:vehicleId/oil-settings` | Update last oil-change mileage and/or interval |
| POST | `/vehicles/:vehicleId/expenses` | Add an expense |
| PATCH | `/vehicles/:vehicleId/expenses/:expenseId` | Update an owned expense |
| DELETE | `/vehicles/:vehicleId/expenses/:expenseId` | Delete an owned expense |
| POST | `/vehicles/:vehicleId/maintenance` | Add a maintenance record |
| POST | `/vehicles/:vehicleId/reminders` | Add a reminder |
| POST | `/vehicles/:vehicleId/documents` | Add a document |
| GET | `/vehicles/:vehicleId/documents/:documentId/history` | Read history for an owned document |
| PATCH | `/vehicles/:vehicleId/documents/:documentId` | Update an owned document and record history |
| DELETE | `/vehicles/:vehicleId/documents/:documentId` | Delete an owned document and record history |

The API delegates to the same application services and validation rules already used by the Telegram adapter. It does not create a second set of SQL queries or business rules.

## Required Worker configuration before an API smoke test

Set `MINI_APP_ORIGIN` to the exact HTTPS origin hosting the Mini App, without a trailing slash. Keep `BOT_TOKEN` as a Worker secret. No D1 migration or schema change is required by this API foundation on the audited test schema. Before any production deployment, compare the complete live production schema with the tested schema; do not assume they are identical or run historical migrations automatically.

Do not configure this variable on production until the Mini App hosting origin and security review are approved.

## Not yet included

- Mini App frontend/static assets and Telegram launch-button configuration.
- Browser-side client, loading/error states, navigation and form UX.
- Vehicle photo upload flow.
- Support ticket UI/API.
- A disposable-D1 end-to-end integration test.
- Rate limiting and abuse monitoring policy.
- A deployment-specific review of the allowed origin and Telegram initData lifetime.

These items are deliberate gates before deployment, not assumed to be complete.

## Payload conventions

All successful responses use the envelope `{ "ok": true, "data": ... }`. Errors use `{ "ok": false, "error": "..." }`. Dates preserve the existing application contracts:

- Expenses and maintenance: `DD.MM.YYYY`.
- Reminders and document expiry: ISO `YYYY-MM-DD`.
- Omit optional text fields or send an empty string; the application layer normalizes them before persistence.

Example request bodies:

- Vehicle create/update: `{ "brand": "Mitsubishi", "model": "Pajero", "year": 1996, "engine": "Diesel", "engine_volume": 2.8, "mileage": 319740, "vin": null }`. Send `engine_volume: null` when unknown.
- Expense: `{ "category": "Fuel", "expense_date": "27.12.2026", "amount": 15000, "notes": "" }`. Expense PATCH requests may include only changed fields.
- Maintenance: `{ "service_name": "Oil change", "service_date": "27.12.2026", "mileage": 319740, "cost": 25000, "notes": "" }`.
- Reminder: `{ "title": "Check tires", "reminder_date": "2027-01-15" }`.
- Document: `{ "document_type": "insurance", "expiry_date": "2027-06-30", "notes": "" }`. Use `null` for a document without an expiry date.
- Mileage: `{ "mileage": 319740 }`.
- Oil settings: `{ "lastOilChangeMileage": 315000, "intervalKm": 10000 }`; either property may be omitted.
- Language: `{ "language": "ru" }`.

Vehicle updates and document updates preserve omitted fields. Vehicle deletion is intentionally more explicit than a normal DELETE: the caller must also send `X-Confirm-Delete: true`.
