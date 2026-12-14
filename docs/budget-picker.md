# Budget picker after sign-in

- **Dec 14, 1.24.0.** A sign-in from the first screen (no one was using the app on this device) sets `pickBudget` in the device-only `app` record. Once the first sync has linked the device, two or more openable budgets (not archived, in `me.access`) show the picker (`js/views/gate/picker.js`); one opens by itself and none opens setup. Choosing, or creating a budget, clears the flag. A sign-in from Settings (a guest sharing their budget) doesn't ask. Rules: `js/pickbudget.js`, tests `tests/pickbudget.test.mjs`, smoke step `32-budget-picker`.
