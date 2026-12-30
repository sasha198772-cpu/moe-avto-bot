# Mini App UI

This directory contains the browser interface for the Telegram Mini App.

## Current stage

- Static HTML, CSS, and JavaScript; no framework or dependency download required.
- UI is isolated from the Telegram Worker and its existing bot flows.
- The five-tab navigation is a first working shell; labels and screen contents can be refined against the agreed product design.
- API integration is intentionally not enabled yet. It will be added only after the UI shell is reviewed and the Telegram WebApp launch origin is configured.

## Local preview

Open `index.html` in a browser. Telegram-specific authentication and API calls require opening the app inside Telegram.

## Safety

This branch is separate from the deployed test branch and production. Do not merge or deploy it until the UI and API integration have been reviewed.
