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
