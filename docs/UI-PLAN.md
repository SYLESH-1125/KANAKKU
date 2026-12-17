# Screen plan

How each part of [UI-SPEC.md](UI-SPEC.md) is being built. [SPEC.md](SPEC.md) stays the master for what KANAKKU does;
UI-SPEC decides how it looks and flows. Phases are the ones in [PLAN.md](PLAN.md).

| Part of the UI spec | Where | State |
|---|---|---|
| Five tabs: Home, Activity, Add, Insights, Profile | `src/app/(tabs)` | Built |
| Splash, language, welcome | `/welcome/hello`, `language`, `intro` | Built in English, Tamil, Hindi |
| Mobile number and OTP, Login | `/welcome/login`, `/login` | Built, one path for new and returning workers. **Needs an SMS provider**: for now the code is shown on screen as a test |
| Details, occupation, work profile, income sources, privacy, success | `/welcome/[step]`, `/setup/[step]` | Built. Saved as typed, resumes, can be skipped |
| Data input preferences | | With voice and SMS. Today only two ways of adding exist |
| Home: greeting, progress, totals, quick actions, next step, recent, chart | `src/screens/home` | Built |
| Things to look at (the bell) | `/alerts` | Built. Lists only what is true now. Phone notifications come later |
| Money to collect | `/dues`, `/dues/add` | Built. Only on this phone, not in the backup |
| Check records: possible repeats, disputed, no proof | `/checks` | Built |
| GST and TDS | `/tax` | Built: the year's totals and plain explanations. Nothing is filed |
| Ask KANAKKU | `/ask` | Built: six questions answered from the records on the phone. Not AI |
| Payment receipt upload | `/add/receipt` | Built |
| Add income, add expense | `/add/cash`, `/add/steps/[step]` | Built: guided steps with a saved draft, or one page. The phone remembers which was used |
| Four customer questions (done, agreed, paid, amount) | `/transaction/[id]/acknowledge` | Built, with optional signature and Skip, or a link they answer on their own phone |
| Receipt and success screen | `/transaction/[id]/saved`, `/receipt` | Built: view, save or share as PDF, add another, go to Activity |
| Expense bill photo | `/add/steps/bill` | Built. Kept on the phone, not read |
| Activity: search, date, filters | `/activity` | Built. SMS and Voice filters come with those sources |
| Transaction details | `/transaction/[id]` | Built |
| Transaction evidence: what was checked, matched, not matched, possible repeats | `/transaction/[id]/evidence` | Built |
| Document categories, statement reading, table review | | Phase 3 |
| Voice entry | | Phase 4 |
| Connect channels, with true status | `/channels` | Built. Receipts work, the rest say "Not available yet" |
| Insights: overview, trends | `/insights` | Built from real records |
| Cash flow forecast | `/forecast`, `/insights` | Built. Needs 3 finished months, always a range |
| Insights: daily, weekly, yearly, stability, seasons | `/insights` | Phase 5 |
| Financial health score and steps | `/score` | Built, version 1. No number until 60 of 100 points can be checked |
| Financial Passport, sharing, revoking | | Phase 6 |
| Scheme discovery | | Phase 7 |
| Profile: details, language, channels, proof, privacy | `/profile` | Built |
| Account, backup, log out, account deletion | `/account` | Built |
| App lock, sharing history | | Phase 6 |
| Telugu, Kannada, Malayalam | | After the wording settles. They also need their own fonts |

## Choices made where the specs differ

- **No button without a function.** A screen that is not built is named in plain text, never shown as a button.
- **Payment receipt first.** Upload is the main button on Home, as asked on 2026-12-13. It is the only way of
  adding shown there. On 2026-12-14 the user found the same buttons on Home and Add, so the rest are only on Add. Home
  has six tiles as in the picture, Scan receipt first, and a new worker also sees Write down cash.
- **Components stay our own.** The spec allows React Native Paper or the existing library. Ours is kept, so there is one look.
- **Zustand** keeps the profile and **Zod** checks it when it is loaded. TanStack Query is not used:
  the phone's own database is the source for every screen, so there is no server data to cache. React Hook Form is not
  needed for forms this short.
- **Guided steps for income keep the short form too.** The spec asks for six screens and also for as few as possible, so
  a regular worker can save in one page.
- **The customer types the amount they paid.** It is never filled in for them, because a suggested answer proves less.
- **Correcting a record** changes the main details. Type of work, order and completion dates and notes cannot be
  corrected yet.
- **Light theme in sky blue, lime and yellow**, from the picture the user gave on 2026-12-14. It replaces the green
  look and the earlier rule of no gradients. Words always sit on white or a very pale colour, because the app is used
  outdoors. Colours are in `src/theme/colors.ts`.
- **The helper.** One character in a blazer, drawn by `mobile/design/character/render.py`. He is decoration: hidden from
  screen readers, and he leaves the card when an amount needs the room.
- **Bank officer (2026-12-14).** The user asked for a suit, tie and badge, and for the screens and functions of the
  picture. The score, forecast, bell, GST / TDS, receivables and question screens were added with real calculations.
- **Not copied from the picture:** the sample numbers, the microphone button (the phone keyboard has one) and the claim
  of an AI answer. "Supported documents" names only what is really read. The name stays KANAKKU.
- **Fonts**, as the user listed them: Poppins ExtraBold for the name, Poppins SemiBold for headings, Manrope SemiBold for
  subheadings, Inter for text and amounts. None of them has Tamil letters, and only Poppins has Hindi ones, so Tamil uses
  Mukta Malar and Hindi text uses Mukta.
