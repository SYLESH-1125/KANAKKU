KANAKKU 2.0 — COMPLETE MOBILE UI/UX WORKFLOW PROMPT
Act as a Senior Mobile UI/UX Designer, Product Designer and React Native Engineer.
Design the complete KANAKKU 2.0 mobile application using the existing React Native + Expo project.
Your responsibility is to create a connected, user-friendly mobile experience with a clear screen-to-screen navigation flow.
Do not design isolated screens. Every button, card, form, navigation item and action must lead to the appropriate next screen or perform its stated function.
The application should feel like a modern fintech product, while remaining extremely simple for informal workers who may have limited digital experience.
==================================================

1. PRODUCT CONTEXT
==================================================

Product: KANAKKU 2.0
Tagline: Every Work Counts. Every Income Has Evidence.
KANAKKU helps informal workers create a financial identity using:

* Cash income.
* UPI payments.
* Bank transactions.
* SMS transaction records.
* Voice-based income entries.
* Uploaded documents.
* WhatsApp conversations.
* Customer-acknowledged cash transactions.

The application includes:

1. Multi-channel data ingestion.
2. Unified financial activity timeline.
3. Cash transaction verification.
4. Transaction Trust and Evidence Engine.
5. Income Intelligence Agent.
6. Financial Readiness Agent.
7. KANAKKU Score.
8. Financial Passport.
9. Scheme Discovery Agent.

Use:

* React Native.
* Expo.
* TypeScript.
* Expo Router.
* React Native Paper or the existing selected component library.
* React Native Reanimated.
* Gesture Handler.
* Zustand.
* TanStack Query.
* React Hook Form.
* Zod.

Design direction:

* Premium modern fintech UI.
* Clean, minimal and polished layouts.
* Friendly and approachable visual language.
* Professional typography.
* Consistent spacing and alignment.
* Carefully designed cards.
* Subtle gradients where appropriate.
* Smooth screen transitions.
* Meaningful micro-interactions.
* Clear icons.
* Well-designed charts and timelines.
* Accessible colour contrast.
* Large touch targets.
* Responsive layouts for different Android and iOS screen sizes.

Avoid:

* Generic AI-generated dashboard designs.
* Excessive cards.
* Overcrowded screens.
* Unnecessary animations.
* Tiny text.
* Inconsistent colours and spacing.
* Decorative buttons with no functionality.
* Too many steps for routine actions.

Create a reusable design system with:

* Colour palette.
* Typography.
* Spacing scale.
* Border radius.
* Shadows.
* Icons.
* Buttons.
* Input fields.
* Cards.
* Bottom sheets.
* Dialogs.
* Status indicators.
* Charts.
* Empty states.
* Loading states.
* Error states.

Keep the existing installed architecture and component libraries consistent.
Use a five-item bottom navigation bar:

1. HOME
2. ACTIVITY
3. ADD
4. INSIGHTS
5. PROFILE

HOME:
Worker overview, financial progress, recommended next action and quick actions.
ACTIVITY:
Complete unified financial activity timeline.
ADD:
Income, expenses, documents and voice entries.
INSIGHTS:
Income intelligence, seasonal analysis, forecasting, KANAKKU Score and financial readiness.
PROFILE:
Personal profile, Financial Passport, scheme discovery, connected channels, consent and settings.
All screens must have functional navigation.
Create the following screen sequence:
SCREEN 1 — SPLASH SCREEN
Display:

* KANAKKU logo.
* Tagline.
* Short brand animation.

Button:
Get Started.
Action:
Navigate to language selection.
SCREEN 2 — LANGUAGE SELECTION
Support:

* English.
* Tamil.
* Hindi.
* Telugu.
* Kannada.
* Malayalam.

Button:
Continue.
SCREEN 3 — WELCOME SCREEN
Headline:
"Your work deserves financial recognition."
Explain KANAKKU in simple language.
Buttons:

* Create Account.
* Login.

SCREEN 4 — MOBILE AUTHENTICATION
Fields:

* Mobile number.
* OTP.

Button:
Verify and Continue.
SCREEN 5 — PERSONAL DETAILS
Fields:

* Full name.
* Date of birth or age information where required.
* State.
* District.
* City or village.
* Preferred language.

Button:
Next.
SCREEN 6 — OCCUPATION SELECTION
Display selectable occupation cards:

* Tailor.
* Dairy worker.
* Small vendor.
* Freelancer.
* Tutor.
* Delivery worker.
* Self-help group.
* Other.

Allow multiple selections.
Button:
Next.
SCREEN 7 — WORK PROFILE
Questions:

* How long have you been working?
* Do you work from home or a business location?
* Are your earnings regular or seasonal?
* How frequently do you receive orders?
* Do you have repeat customers?

Button:
Next.
SCREEN 8 — INCOME SOURCES
Question:
"How do you receive money?"
Selectable options:

* Cash.
* UPI.
* Bank transfer.
* Digital platforms.
* Other.

Allow multiple selections.
Button:
Continue.
SCREEN 9 — DATA INPUT PREFERENCES
Display:

* Document upload.
* Voice input.
* WhatsApp.
* SMS import.
* IVR.

Allow users to select preferred methods or skip.
SCREEN 10 — CONSENT AND PERMISSIONS
Explain each permission separately.
Request permissions only when the associated function is used.
SCREEN 11 — INITIAL FINANCIAL SETUP
Options:

* Add first income.
* Upload bank statement.
* Report earnings through voice.
* Skip for now.

SCREEN 12 — PROFILE CREATED
Display a success screen.
Button:
Go to Home.
The onboarding flow must have:

* Progress indicator.
* Back button.
* Next button.
* Save and resume capability.
* Form validation.
* Clear error messages.

This is the most important screen.
The home screen should provide an overview of the worker's financial journey.
TOP SECTION:

* Greeting with worker name.
* Profile or avatar.
* Notifications.
* Location and occupation information.

SECTION 1 — FINANCIAL PROFILE PROGRESS
Display:

* Profile completion percentage.
* Progress bar.
* Current profile status.
* Recommended next action.

Button:
Continue Setup.
Action:
Resume the next incomplete onboarding or profile-completion step.
SECTION 2 — FINANCIAL OVERVIEW
Show:

* Recorded income this month.
* Recorded expenses this month.
* Number of transactions.
* Available financial history period.

Do not confuse recorded money inflows with confirmed earned income.
SECTION 3 — QUICK ACTIONS
Create four main action cards:
A. ADD INCOME
Opens the income-entry wizard.
B. UPLOAD DOCUMENTS
Opens document upload.
C. VOICE ENTRY
Opens audio recording.
D. CONNECT CHANNELS
Opens integration settings for WhatsApp, SMS and other channels.
SECTION 4 — NEXT RECOMMENDED ACTION
Display one personalised task based on missing information.
Examples:

* Add more income records.
* Upload a bank statement.
* Record cash transactions.
* Review an extracted transaction.
* Complete your financial profile.

Button:
Continue.
SECTION 5 — RECENT ACTIVITY
Show the latest transactions.
Each item should display:

* Transaction description.
* Date.
* Amount.
* Payment mode.
* Evidence status.

Tapping an item opens Transaction Details.
SECTION 6 — FINANCIAL INSIGHT PREVIEW
Show a short income trend visualisation.
Button:
View All Insights.
SECTION 7 — BOTTOM NAVIGATION
Home | Activity | Add | Insights | Profile.
The home screen must be informative without becoming overcrowded.
When the worker selects Add Income, open a full-screen guided workflow.
SCREEN 1 — PAYMENT METHOD
Ask:
"How did you receive the money?"
Options:

* Cash.
* UPI.
* Bank transfer.
* Other.

Button:
Next.
SCREEN 2 — WORK DETAILS
Fields:

* Work category.
* Description.
* Order date.
* Completion date.
* Service type.

Button:
Next.
SCREEN 3 — CUSTOMER DETAILS
Fields:

* Customer name.
* Optional phone number.
* Repeat customer: Yes / No.

Customer phone number must not be mandatory for cash transactions.
Button:
Next.
SCREEN 4 — PAYMENT DETAILS
Fields:

* Amount received.
* Date received.
* Full or partial payment.
* Notes.

Button:
Next.
SCREEN 5 — REVIEW TRANSACTION
Display all entered information.
Buttons:

* Back.
* Confirm Transaction.

SCREEN 6 — CONDITIONAL CASH ACKNOWLEDGEMENT
Only show this additional workflow when cash is selected.
Ask the customer to separately confirm:

1. Was the work completed?
2. Was the agreed amount correct?
3. Was payment made?
4. What amount was paid?

Provide:

* On-device acknowledgement.
* Optional signature.
* Optional phone-based confirmation.

Provide:

* Confirm.
* Skip acknowledgement.

If skipped, classify the record as worker-declared.
Do not claim that a digital signature or acknowledgement independently proves a cash payment occurred.
SCREEN 7 — RECEIPT GENERATION
Automatically create a transaction receipt.
Include:

* Unique transaction ID.
* Customer name, if provided.
* Work description.
* Amount.
* Payment method.
* Date.
* Acknowledgement status.
* Evidence classification.

Buttons:

* View Receipt.
* Download Receipt.
* Add Another Transaction.
* Go to Activity.

All buttons must work.
When the user selects Add Expense:
SCREEN 1:
Choose expense category.
SCREEN 2:
Enter amount, date and description.
SCREEN 3:
Optionally upload supporting receipt.
SCREEN 4:
Review expense.
SCREEN 5:
Save expense.
SCREEN 6:
Show confirmation and navigate to Activity.
Keep expenses distinct from income.
Home → Upload Documents.
SCREEN 1 — CHOOSE CATEGORY

* Bank statements.
* Passbook.
* Receipts.
* Expense bills.
* Loan records.
* Other documents.

SCREEN 2 — SELECT FILE
Use mobile document picker or image picker.
SCREEN 3 — UPLOAD PROGRESS
Show upload progress.
SCREEN 4 — EXTRACTION IN PROGRESS
Display OCR/PDF extraction status.
SCREEN 5 — EXTRACTED DATA PREVIEW
Show:

* Transaction date.
* Description.
* Credit.
* Debit.
* Available reference details.

Allow the worker to edit incorrect extracted information.
SCREEN 6 — REVIEW AND CONFIRM
Button:
Save Extracted Records.
SCREEN 7 — SUCCESS
Buttons:

* View Financial Timeline.
* Upload Another Document.
* Back to Home.

Never save uncertain extracted transactions as confirmed income without review.
Home → Voice Entry.
SCREEN 1:
Display a large recording button.
Message:
"Tell KANAKKU about your earnings."
SCREEN 2:
Record audio.
SCREEN 3:
Show recording preview.
Buttons:

* Play.
* Delete.
* Submit.

SCREEN 4:
Speech-to-text processing.
SCREEN 5:
Show transcript.
SCREEN 6:
Extract:

* Amount.
* Description.
* Date.
* Payment method.
* Transaction type.

SCREEN 7:
Worker reviews extracted information.
Buttons:

* Confirm.
* Edit.
* Cancel.

SCREEN 8:
Save to timeline.
Support regional-language input.
Home → Connect Channels.
Create a channel-management screen.
Options:
A. WhatsApp:

* Explain the connection.
* Connect through the official WhatsApp Business Platform workflow where applicable.
* Display connection status.
* Display recent synchronisation status.

B. SMS:

* Explain SMS import.
* Allow permitted user-selected message import.
* Display parsed messages.
* Show SMS-derived transaction timeline.

C. IVR:

* Display KANAKKU phone service information.
* Show supported language and connection status.

D. Bank records:

* Display document import.
* Show future Account Aggregator connection availability.

Show:

* Connected.
* Not Connected.
* Permission Needed.
* Synchronisation Failed.

Do not present mocked integrations as live connections.
Bottom Navigation → Activity.
TOP SECTION:

* Page title.
* Search.
* Date filter.
* Filter icon.

FILTER TABS:

* All.
* Income.
* Expenses.
* Cash.
* UPI.
* Bank.
* SMS.
* Voice.

TRANSACTION CARD:
Display:

* Date.
* Description.
* Amount.
* Payment mode.
* Source.
* Evidence status.

TAPPING A TRANSACTION:
Open Transaction Details.
TRANSACTION DETAILS SCREEN:
Show:

* Transaction information.
* Original source.
* Supporting document or message.
* Customer acknowledgement.
* Related transaction records.
* Trust-engine checks.
* Evidence history.
* Any disputed information.

Buttons:

* Report Incorrect Transaction.
* View Receipt.
* Go Back.

Access through a transaction card or transaction detail page.
Screen title:
"Transaction Evidence"
Show the evidence available for this record:

* Worker declaration.
* Customer acknowledgement.
* Digital transaction record.
* Supporting documents.
* Field corroboration.

Display the classifications:

* Worker-Declared.
* Customer-Corroborated.
* Digitally Recorded.
* Field-Corroborated.
* Model-Estimated.
* Disputed.
* Insufficient Evidence.

Show:

* What was checked.
* What matched.
* What did not match.
* Duplicate records.
* Supporting references.
* Why the classification was assigned.

Use simple explanations for workers.
Do not expose complex technical fraud-detection information unnecessarily.
Bottom Navigation → Insights.
Create four sub-navigation tabs:
A. OVERVIEW
Show:

* Recorded income.
* Recorded expenses.
* Monthly earning overview.
* Income history period.

B. TRENDS
Show:

* Daily income.
* Weekly income.
* Monthly income.
* Annual income.
* Working days.
* Average earnings.
* Income stability.
* Income volatility.

C. SEASONALITY
Show:

* High-income months.
* Low-income months.
* Seasonal patterns.
* Recurring work periods.
* Income gaps.

D. FORECAST
Show:

* Expected future income.
* Forecast range.
* Historical comparison.
* Confidence and assumptions.

Use professional financial charts.
If historical information is insufficient, show "Not enough data to generate a reliable forecast."
Insights → Financial Readiness.
Create a guided financial assessment.
SCREEN 1 — READINESS OVERVIEW
Show:

* KANAKKU Score.
* Assessment date.
* Profile completeness.
* Overall readiness summary.

SCREEN 2 — INCOME RELIABILITY
Explain:

* Declared income.
* Corroborated income.
* Digitally recorded income.
* Estimated income.

SCREEN 3 — INCOME STABILITY
Show:

* Historical earnings.
* Regularity.
* Volatility.
* Seasonality.

SCREEN 4 — TRANSACTION INTEGRITY
Show:

* Reconciled transactions.
* Duplicate records.
* Disputed records.
* Evidence quality.

SCREEN 5 — EXPENSES AND LIABILITIES
Show:

* Recorded expenses.
* Existing loans.
* Financial obligations.

SCREEN 6 — PROFILE COMPLETENESS
Display missing information and next recommended actions.
SCREEN 7 — KANAKKU SCORE
Show score components, explanations and history.
The score must be transparent and clearly labelled as a financial-readiness indicator, not an official credit score or loan approval.
Profile → Financial Passport.
Create the following screens:

1. Passport Overview.
2. Worker Details.
3. Occupation.
4. Income History.
5. Evidence Quality.
6. Income Stability.
7. Seasonality.
8. Expenses and Liabilities.
9. KANAKKU Score.
10. Passport Preview.
11. Consent-Based Sharing.

SHARING WORKFLOW:
When the worker taps Share:

1. Select information categories.
2. Select purpose or intended recipient.
3. Choose access duration.
4. Preview shared information.
5. Confirm consent.
6. Generate a controlled sharing link or report.
7. Show sharing history and revocation options.

Do not share all records automatically.
Profile or Home → Scheme Discovery.
SCREEN 1 — SCHEME DASHBOARD
Show available potential matches.
SCREEN 2 — SCHEME DETAILS
Show:

* Scheme name.
* Department.
* Support offered.
* Why the worker matched.

SCREEN 3 — ELIGIBILITY
Show:

* Requirements.
* Conditions.
* Potential eligibility.
* Unconfirmed criteria.

SCREEN 4 — MISSING DOCUMENTS
Show documents the worker may need.
SCREEN 5 — APPLICATION GUIDANCE
Show:

* Steps.
* Required documents.
* Official application URL.

Always distinguish potential eligibility from confirmed government approval.
Bottom Navigation → Profile.
Include:

* Personal information.
* Occupation.
* Location.
* Language.
* Financial Passport.
* Scheme Discovery.
* Connected channels.
* Upload history.
* Consent settings.
* Sharing history.
* Security.
* Notifications.
* Privacy.
* Account deletion.

Every screen must have a clear purpose.
Every button must perform its intended action.
Use:

* Back navigation.
* Continue buttons.
* Next buttons.
* Progress indicators.
* Confirmation dialogs.
* Bottom sheets.
* Search.
* Filters.
* Tabs.
* Contextual help.
* Empty states.
* Loading states.
* Error states.
* Success feedback.

All multi-step workflows must support:

* Saving drafts.
* Returning to previous screens.
* Resuming incomplete steps.
* Form validation.
* Clear confirmation before important actions.

Routine actions should require as few screens as possible.
Do not force workers to complete the entire financial profile before using income recording features.
The home screen must dynamically adapt to profile status.
Examples:
A new worker:

* Greeting.
* Profile completion.
* Start setup.
* Add first income.

A worker who regularly records transactions:

* Recorded income.
* Recent activity.
* Add income.
* Financial timeline.

A worker with enough financial history:

* Income trends.
* Seasonal insights.
* Financial readiness progress.
* Financial Passport completion.

A worker with incomplete evidence:

* Review transactions.
* Add supporting information.
* Complete missing steps.

Show only the most useful next action.
KANAKKU must work for people who are not familiar with accounting or financial software.
Use simple terms:

* Money received instead of credit inflow.
* Money spent instead of debit outflow.
* Work completed instead of service fulfilment.
* Money owed instead of receivables.

Use regional-language-ready interfaces.
Use large, clear action buttons.
Keep forms simple.
Allow optional information to be skipped.
Support offline data entry and safe synchronisation.
Provide clear privacy and permission explanations.
Never show confusing financial scores without explanations.
Use the existing React Native and Expo architecture.
Before implementing screens:

1. Inspect the existing mobile application.
2. Inspect existing design skills and component libraries.
3. Define screen routes.
4. Define reusable UI components.
5. Define navigation transitions.
6. Map screens to existing backend API contracts.

Do not replace existing working modules unnecessarily.
Implement the UI in connected user journeys.
Use clearly labelled sample data when backend APIs are unavailable.
Connect actual backend APIs where available.
Test every navigation path and interactive control.
The final application must support the complete user journey:
ONBOARDING
→ HOME
→ ADD FINANCIAL DATA
→ CASH / DOCUMENT / VOICE / SMS INPUT
→ FINANCIAL TIMELINE
→ TRANSACTION EVIDENCE
→ INCOME INTELLIGENCE
→ FINANCIAL READINESS
→ KANAKKU SCORE
→ FINANCIAL PASSPORT
→ SCHEME DISCOVERY
→ CONSENT-BASED SHARING.
The most important UX objective is to make KANAKKU feel like a simple financial companion for informal workers, not a complicated accounting application.
END OF UI/UX SPECIFICATION.
