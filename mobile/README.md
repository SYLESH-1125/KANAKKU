# KANAKKU mobile app

React Native with Expo SDK 58. Folder layout follows the `expo-project-structure` skill.

| Folder | What goes in it |
|---|---|
| `src/app` | Routes only. Each file is a screen address and just shows something from `src/screens` |
| `src/app/welcome`, `src/app/setup` | First opening, and filling in or changing the profile later |
| `src/app/(tabs)` | Home, Activity, Add, Insights, Profile |
| `src/app/add` | Cash, payment receipt. Later SMS, statements, voice |
| `src/app/transaction` | One record: details, evidence, receipt, acknowledgement |
| `src/screens` | What each screen looks like and does |
| `src/components` | Buttons, cards, evidence badge and other shared parts |
| `src/db` | Data saved on the phone (SQLite) |
| `src/drafts` | Entries being typed, before they are saved as records |
| `src/profile` | The worker's own details, kept on the phone |
| `src/account` | Login, the session, leaving or erasing the account |
| `src/sync` | Sends changes to the worker's account and stores what comes back |
| `src/api` | Calls to the FastAPI server |
| `src/i18n` | Tamil, Hindi and English text |
| `src/theme` | Colours, fonts, spacing |
| `src/hooks`, `src/utils` | Small shared helpers, such as paise to rupees |
| `assets` | Icons, images, fonts. The icons are Expo placeholders for now |

Tests sit beside the file they test. No secret keys belong in this folder.
