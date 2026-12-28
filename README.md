# moe-avto-bot

Telegram-бот для автомобилистов: обслуживание, история ремонтов, расходы, документы и напоминания.

## Development checks

The refactor branch includes a dependency-free Node.js test harness:

- npm run check — syntax-check Worker and extracted modules.
- npm test — run unit and boundary tests using Node's built-in test runner.

No third-party runtime dependency is required by the extracted modules.

## Architecture

- worker.js — Cloudflare Worker Telegram webhook entry point and Telegram routing.
- src/application/ — shared feature service boundaries and scheduled notification workflow.
- src/domain/ — pure domain helpers.
- src/data/ — D1 persistence modules with owner/vehicle scoping.
- src/telegram/ — Telegram transport and formatting helpers.
- test/ — automated tests for extracted behavior and persistence boundaries.
- docs/architecture/refactoring-plan.md — baseline, invariants, schema notes, extracted modules, remaining work, and safety boundaries.

The current branch is an isolated refactor branch. It is not the configured production branch for the existing Cloudflare Worker. Do not deploy it or merge it without explicit approval.

## Voice input (isolated test branch)

- `src/telegram/voice-assistant.js` is the dedicated voice feature coordinator: it manages the per-user processing lease, transcript review/correction, duplicate checks, and routes confirmed writes through the existing application services. `worker.js` adapts the coordinator results to the existing menu and message presentation.
- See `docs/voice-assistant-architecture.md` for module boundaries, current scope, known gaps, and the pre-release checklist.
- `src/telegram/voice-input.js` handles Telegram voice download and Workers AI Whisper transcription.
- `src/telegram/voice-command.js` converts recognized text into a deterministic intent proposal; it does not access D1 or write records.
- `src/data/voice-*` contains isolated persistence for transcript review, processing leases, and idempotency receipts. `src/application/voice-operation-service.js` validates voice write inputs and delegates to the same D1 data boundary.
- The Worker routes supported read-only requests into existing sections and asks for explicit confirmation before voice-created expenses or mileage updates.
- Voice-based vehicle registration and destructive account/vehicle actions are intentionally blocked.
- Current voice command coverage is an initial slice; maintenance, reminders, and documents still use their existing guided flows.
- The voice feature is developed on `feature/voice-input-test-2026-12-28`; it must be merged into the configured test branch before the test Worker can receive it. Do not merge to `main` or deploy the production Worker as part of this work.
