# Refactoring plan: layered architecture

## Scope and safety boundary

This document belongs to `refactor/layers-test-20261227`.

- The only authorized write target is this branch.
- Do not change `test` or `main`.
- Do not deploy a Worker, change webhook configuration, or touch either D1 database.
- Do not run migrations or alter the schema during the initial refactor.
- No dependency installation is planned until the need is demonstrated.
- Preserve the currently working Telegram bot behavior. Any behavior change must be separately identified and approved.

## Baseline

The branch starts from the exact same commit as `test` at the start of this work:

- Base commit: `6594f9278ec0479c88de248eb4572fdf8a3cb721`
- `worker.js` blob SHA: `1aeffb7d79a66ab72bd8f109d159bebde37395d0`
- The current `worker.js` is a bundled single-file Worker (about 350 KB in the GitHub API response).
- It ends with an export of `worker_default` and a source-map reference, but `worker.js.map` is not present in the repository.
- No `package.json`, `src/`, TypeScript config, or build config was present at the repository root during the audit.

The parent commit is the immutable Git baseline for comparison. Do not overwrite or reformat the baseline Worker as part of documentation-only work.

## Current runtime shape

The bundle has two Worker entry points:

- `fetch(request, env)`: GET health response; POST webhook; method and Telegram secret validation; required binding checks; update parsing and idempotency; Telegram routing and response handling.
- `scheduled(controller, env)`: periodic document and reminder notifications and processed-update cleanup.

Important implementation locations observed in the baseline bundle:

- `sendReply`: around line 341
- `updatePinnedUserStats`: around line 385
- `saveState`: around line 439
- `parseMileage`: around line 444
- close/cancel handling: around line 1197
- main menu handling: around line 1268
- numeric route handling: around line 1347
- scheduled handler: around line 2412
- `sendReminder`: around line 2434
- `sendDocumentNotice`: around line 2451

The Worker mixes Telegram transport/UI, routing, business rules, and D1 queries. SQL is issued directly from webhook and scheduled flows. Some Telegram API requests bypass shared send helpers. Refactor these boundaries incrementally; do not perform a broad mechanical move.

## Required invariants

1. Every user-owned record remains scoped by Telegram owner ID.
2. Vehicle-specific records remain scoped by both owner ID and vehicle ID.
3. Active-vehicle selection must continue validating that the vehicle belongs to the user.
4. Telegram update idempotency and cached-response behavior must be preserved.
5. Existing validation, limits, ordering, language selection, and notification flags must remain unchanged unless explicitly approved.
6. Scheduled notifications update their sent flags only after successful Telegram delivery.
7. The webhook secret and required environment binding checks remain in place.
8. Telegram presentation details (including photo/caption behavior and inline keyboards) must not be silently normalized.

## Data contract: current test D1 schema

The audited test database has 16 tables: 15 application tables and Cloudflare's internal `_cf_KV`. The internal table must not be touched.

Application tables:

- `document_history`
- `documents`
- `expenses`
- `maintenance`
- `pinned_stats_messages`
- `processed_updates`
- `reminders`
- `support_messages`
- `support_tickets`
- `user_active_vehicle`
- `user_preferences`
- `user_states`
- `vehicle_photos`
- `vehicles`
- `vehicles_old`

Important observed schema details:

- `documents` has `vehicle_id`, `telegram_update_id`, and `notified_14_days`.
- `expenses`, `maintenance`, and `reminders` have `vehicle_id` and `telegram_update_id`.
- `processed_updates` includes cached `response_text` and `response_markup`.
- Unique indexes exist on the `telegram_update_id` columns for documents, expenses, maintenance, and reminders.
- `document_history` is indexed by owner, vehicle, document, and change time.
- `vehicles_old` is still referenced by account deletion logic; do not remove it as presumed legacy.
- `_cf_KV` is Cloudflare-managed; do not query for application behavior or modify it.

The checked-in SQL migrations are older/incomplete relative to the live test schema. They are historical artifacts, not instructions to run. Never run them as part of this refactor.

## Existing behavior to characterize before extraction

### Expenses

- Add flow: category, date, amount, optional comment.
- History: latest 20 records for the selected vehicle.
- Totals: category breakdown and grand total.
- Edit: latest 10; category, date, amount, and notes can be changed.
- Delete requires confirmation.
- `/cancel` cancels an active flow.
- Inserts use duplicate-update protection; updates/deletes include record ID, owner, and vehicle.

### Maintenance

- Add flow captures service name, date, mileage, cost, and optional notes.
- Date validation checks a real calendar date; past dates are allowed.
- Mileage is a nonnegative integer; zero cost is allowed.
- History is limited to the latest 20 records for the selected vehicle.
- Totals include count, count with a specified cost, and total cost.
- No separate edit/delete flow was observed in the current menu.

### Documents

- Types include insurance, technical inspection, vehicle registration certificate, and driver license.
- List is limited to 30 documents for the selected vehicle.
- Statuses: valid, expiring soon, expired.
- Expiry date and notes can be edited; deletion requires confirmation.
- Edit/delete writes history; adding a document does not create an initial history row.
- Scheduled notices are sent 14 days before, 3 days before, and on expiry.
- Ownership and vehicle checks are required for open/edit/delete/history operations.

### Reminders

- Create flow captures title (up to 120 characters) and date.
- Past dates are rejected; date validation checks a real calendar date.
- List is limited to 30 future reminders for the selected vehicle.
- Notices are sent 3 days before and on the reminder date.
- No edit/delete flow was observed in the current menu.

### Vehicles and settings

- Vehicle registration/editing includes brand, model, year, engine details, mileage, and VIN/frame number.
- First vehicle is selected automatically when no active vehicle exists.
- Switching active vehicle validates ownership.
- Oil-change warning is triggered 500 km before due mileage.
- Oil interval bounds observed: 1,000–50,000 km.
- Language preference values: `kk`, `ru`, `en`.
- Conversation state is stored in `user_states`.

### Support and deletion

- Support tickets and messages are persisted.
- Admin access is checked using the configured admin Telegram ID.
- Account/vehicle deletion leaves some historical/support/pinned records. Retention behavior requires a separate product/privacy decision; do not change it during extraction.

## Known risks and edge cases

- Direct Telegram API calls exist outside shared send helpers.
- Duplicate-update handling caches text/markup. Error handling removes the claim so Telegram can retry.
- Photo retry behavior is not identical to the initial photo-send path in at least one long-caption scenario; preserve and test it before changing.
- Scheduled notification flows may need concurrency review; a race has not been proven.
- The reminder date calculation uses SQLite `date('now', '+5 hours')`. Kazakhstan's current unified time is UTC+5.
- Wrangler cron expressions are UTC. The current `0 3 * * *` therefore corresponds to 08:00 at UTC+5, not 09:00. Do not change the schedule without explicit approval.

## Refactoring sequence

1. Keep the baseline commit untouched and document observable contracts (this file).
2. Add a minimal Node built-in test harness; no third-party dependencies.
3. Extract and test pure helpers first (validation, date/mileage parsing, formatting) without changing outputs.
4. Introduce narrow adapters for D1 and Telegram transport, preserving SQL and payloads exactly.
5. Separate routing/use cases by feature in small increments, with tests after each extraction.
6. Separate the scheduled use cases while preserving cron and notification semantics.
7. Only after the Telegram behavior is covered, define the shared application interface for a future Mini App API.
8. Review the complete diff and test results with the user before any merge, deployment, webhook change, or database operation.

## Completion gate for each step

- Only this refactor branch changes.
- Syntax checks pass.
- New tests pass.
- The changed code is compared against the baseline behavior.
- No D1 schema, secrets, webhook, Worker binding, or production configuration is changed.
- Any uncovered behavior or uncertainty is reported rather than guessed.
