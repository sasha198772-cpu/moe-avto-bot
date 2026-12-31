# Mini App UI

Static Telegram Mini App frontend for «Автомобильный помощник».

## Current implementation

- Five-tab navigation: Garage, Finance, Service, Reminders, Profile.
- Telegram WebApp SDK initialization and verified initData authorization through the test Worker.
- Garage bootstrap data and active-vehicle switching.
- Vehicle dashboard reads for expenses, maintenance history, maintenance totals and reminders.
- Finance shows all-time category totals and up to 20 latest expenses. It deliberately does not label the limited history as monthly/yearly totals.
- Service shows up to 20 latest records and all-time maintenance totals.
- Reminders show upcoming reminders in a calendar.
- Profile saves the selected language preference to the account and stores appearance settings locally. Full interface translation is still pending.
- Create forms are connected for expenses, maintenance records, reminders, mileage updates and vehicle registration.

## Not yet implemented in the frontend

- Edit/delete controls for existing expenses and documents.
- Maintenance/reminder edit and delete operations (not currently exposed by the Worker API).
- Document management screens and vehicle photo upload.
- Accurate month/year expense summaries and charts (the API needs period-based aggregation).
- Complete Russian/Kazakh/English interface localization.
- End-to-end UI smoke tests for every tab and write action.

## Development and safety

- This branch is the Cloudflare Pages frontend preview branch.
- The API base URL currently points to the isolated test Worker.
- Do not point it to production or change production bot/database configuration without explicit approval.
- Keep Telegram initData, bot tokens and other credentials out of logs and UI.
- Open the app inside the Telegram test bot to exercise authenticated API calls; a normal browser preview cannot supply Telegram initData.
