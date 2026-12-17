KANAKKU 2.0 — COMPLETE PRODUCT REQUIREMENTS AND SYSTEM WORKFLOW
Act as a Senior Product Architect, Fintech Solutions Architect and Technical Lead.
You are working on KANAKKU 2.0, an Informal Income Intelligence and Financial Readiness Platform.
Your job is to understand the complete product vision, system workflow, modules, dependencies and financial logic described below.
Treat this document as the primary product specification for KANAKKU 2.0. Do not remove, simplify or independently change important features without explaining the reason.
1. PRODUCT VISION
Product Name: KANAKKU 2.0
Tagline: Every Work Counts. Every Income Has Evidence.
KANAKKU is designed to solve the problem of unverifiable income among informal workers.
Many informal workers earn money through different channels but lack formal financial records.
Examples:

* Neighbourhood tailors.
* Home-based businesses.
* Dairy workers.
* Small vendors.
* Self-help groups.
* Freelancers.
* Private tutors.
* Delivery workers.
* Independent service providers.

Consider a neighbourhood tailor who receives orders through word of mouth, completes the work and receives cash. The customer may not have GPay, a smartphone or any digital payment application. The tailor does not issue invoices.
This worker still earns money, but has little formal evidence of income.
KANAKKU aims to convert fragmented financial information and available work-related evidence into an explainable financial profile that can help the worker demonstrate financial activity and readiness to formal financial services.
2. COMPLETE SYSTEM WORKFLOW
The system has seven major stages:

1. Multi-Channel Data Ingestion.
2. Data Extraction, Normalisation and Unified Financial Timeline.
3. Transaction Trust and Evidence Engine.
4. Income Intelligence Agent.
5. Financial Readiness Agent.
6. Scheme Discovery Agent.
7. Financial Passport and Lender-Ready Outputs.

The complete flow is:
INFORMAL WORKER
↓
MULTI-CHANNEL DATA INGESTION
↓
DATA EXTRACTION AND NORMALISATION
↓
UNIFIED FINANCIAL ACTIVITY TIMELINE
↓
TRANSACTION TRUST AND EVIDENCE ENGINE
↓
INCOME INTELLIGENCE AGENT
↓
FINANCIAL READINESS AGENT
↓
KANAKKU SCORE
↓
FINANCIAL PASSPORT
↓
SCHEME DISCOVERY AGENT
↓
LENDER-READY REPORT AND WORKER FINANCIAL PROFILE
All stages must be connected through a common transaction and evidence architecture.
3. STAGE 1 — MULTI-CHANNEL DATA INGESTION
KANAKKU must support different methods of submitting financial information.
The system should not force workers to use only one channel.
A. Document Ingestion
Allow workers to upload:

* Bank statements.
* Passbook images.
* Receipts.
* Bills.
* Expense records.
* Loan documents.
* Other financial documents.
* PDF files and scanned images.

Extract relevant financial information and preserve the source document.
B. Voice-Note Ingestion
Allow workers to describe transactions using voice notes.
Example:
"Today I stitched three blouses and received ₹1,500 in cash."
The system should:

* Accept audio files.
* Transcribe speech.
* Support Indian regional languages.
* Extract transaction details.
* Identify amounts, dates and payment modes.
* Ask follow-up questions when information is unclear.
* Allow the worker to confirm extracted information.

C. WhatsApp Conversational Interface
Connect KANAKKU through the official WhatsApp Business Platform.
Workers should be able to:

* Send text messages.
* Send voice notes.
* Upload documents.
* Report income and expenses.
* Ask questions about financial history.
* Receive financial summaries.
* Receive transaction confirmations.

Use backend webhooks and official integrations.
Do not access personal WhatsApp inboxes.
D. IVR-Based Data Input
Provide a telephone-based financial entry option.
Workers without smartphones should be able to:

* Call a KANAKKU number.
* Select their language.
* Navigate voice menus.
* Report income and expenses.
* Answer simple financial questions.
* Provide transaction details through voice responses.

Convert the responses into structured financial records.
E. SMS Ingestion and SMS Timeline
Support importing or accessing supported bank transaction SMS notifications through permitted platform methods.
Extract:

* Credit or debit direction.
* Transaction amount.
* Transaction date.
* Available transaction reference.
* Available account or bank information.
* Available transaction description.

Create a dedicated SMS-derived transaction timeline.
Example:

* ₹2,000 credited.
* ₹500 debited.
* ₹1,200 UPI credit.

The SMS timeline must feed into the main unified financial timeline.
Preserve original message provenance.
Do not assume unrestricted SMS inbox access is available. Use user-selected imports or another permitted workflow initially. Evaluate Android permission policies and iOS limitations before introducing native inbox integration.
F. Bank and UPI Data
Initially support:

* Uploaded bank statements.
* Imported transaction records.
* User-provided financial data.

Prepare for future Account Aggregator integration through an appropriate eligible partner.
Do not claim direct Google Pay transaction-history API access.
Bank credits must not automatically be classified as business income. They may include transfers, loans, reimbursements and other non-income transactions.
G. Cash Transaction UI
This is a central feature of KANAKKU.
Build a dedicated interface for workers who:

* Receive cash.
* Do not issue bills.
* Do not use digital payment systems.
* Have customers who may not own smartphones.
* Do not maintain formal transaction records.

This feature must work without requiring customers to install KANAKKU.
4. STAGE 2 — CASH TRANSACTION AND RECEIPT GENERATION
Example scenario:
Meena is a home-based tailor.
A neighbour orders blouse stitching for ₹500 and pays entirely in cash.
The customer has no GPay, no smartphone and no interest in installing an application.
The workflow:

1. Meena opens the Cash Transaction UI.
2. Enters the customer's name, if available.
3. Enters the phone number optionally.
4. Enters the work description.
5. Enters the amount received.
6. Selects cash as the payment method.
7. Confirms the date.
8. The customer can acknowledge the transaction on Meena's device.
9. KANAKKU creates a unique transaction ID.
10. A timestamped transaction receipt is generated.
11. The transaction is added to the financial timeline.

Customer acknowledgement options may include:

* On-device confirmation.
* On-screen signature.
* Optional confirmation link for customers with phones.
* Other approved acknowledgement mechanisms.

The UI must remain simple.
The customer must not need to download KANAKKU.
Biometric clarification
Do not collect or store customer fingerprint or facial biometric templates.
Device biometric authentication can be used to authenticate the worker locally, but it does not prove that a customer paid cash.
A receipt created by the worker is not automatically independent proof of payment.
The transaction evidence status must accurately represent the acknowledgement received.
5. STAGE 3 — DATA EXTRACTION AND NORMALISATION
Every input channel produces different forms of information.
KANAKKU must convert these into one common transaction structure.
Use:

* OCR for documents.
* PDF extraction.
* Speech-to-text for audio.
* NLP for voice and text.
* SMS parsing.
* Transaction entity extraction.
* Amount and date validation.
* Source identification.
* Duplicate-safe ingestion.

Each financial record should contain:

* Transaction ID.
* Worker ID.
* Transaction type.
* Amount.
* Currency.
* Event date.
* Ingestion timestamp.
* Description.
* Payment method.
* Transaction category.
* Original source.
* Evidence status.
* Supporting document or message reference.
* Reconciliation status.

Preserve the original input and extracted data separately.
6. STAGE 4 — UNIFIED FINANCIAL ACTIVITY TIMELINE
Combine all financial information into one chronological timeline.
The timeline must contain:

* Bank transactions.
* UPI transactions.
* SMS-derived transactions.
* Cash transactions.
* Voice-declared income.
* WhatsApp-declared income.
* Uploaded document records.
* Business expenses.
* Other financial activities.

Every transaction must retain its original source.
Example:
12 December — ₹2,000 bank credit.
12 December — ₹500 cash received for blouse stitching.
13 December — ₹500 bank debit.
13 December — ₹1,500 worker-declared cash income.
The interface must show source labels and evidence status.
Do not count multiple representations of the same economic transaction as separate income.
Income classification must happen separately from the chronological display.
7. STAGE 5 — TRANSACTION TRUST AND EVIDENCE ENGINE
This is one of the most important intelligence components.
Its purpose is to assess transaction reliability and evidence quality.
Implement:

1. Exact duplicate detection.
2. Approximate duplicate detection.
3. Cross-source reconciliation.
4. Amount and date consistency.
5. Transaction reference matching.
6. Anomaly detection.
7. Suspicious repeated patterns.
8. Circular transaction detection where evidence supports it.
9. Evidence provenance.
10. Customer corroboration.
11. Field corroboration.
12. Contradiction detection.

Use these evidence classifications:
WORKER_DECLARED:
Information entered or reported by the worker.
CUSTOMER_CORROBORATED:
A customer separately acknowledged relevant transaction details.
DIGITALLY_RECORDED:
A corresponding digital transaction exists in an available bank or payment record.
FIELD_CORROBORATED:
A documented independent field verification supports the activity.
MODEL_ESTIMATED:
A value or pattern estimated by the analytical model.
DISPUTED:
Conflicting information or evidence exists.
INSUFFICIENT_EVIDENCE:
There is not enough information to assess reliability.
The system must explain:

* What evidence exists.
* Which source supplied it.
* What was cross-checked.
* What matched.
* What conflicted.
* Why the evidence classification was assigned.

Do not use an unexplained black-box trust score.
Important rules:

* A worker declaration is not independent proof.
* Customer acknowledgement strengthens evidence but does not guarantee payment occurred.
* A bank credit is not automatically earned income.
* Loans and personal transfers are not business revenue.
* Supplier purchases are not direct proof of sales.
* Multiple records of one transaction must not be counted multiple times.
* Do not delete original evidence because another source disagrees.

8. STAGE 6 — INCOME INTELLIGENCE AGENT
This agent analyses the unified and classified financial history.
It should calculate:

* Daily income.
* Weekly income.
* Monthly income.
* Annual income.
* Average transaction value.
* Working days.
* Income stability.
* Income volatility.
* Repeat customer patterns where available.
* Income gaps.
* Seasonal earnings.
* Future earning estimates.

Seasonal Intelligence
Understand that informal workers often have irregular and seasonal earnings.
For example:

* Tailors may receive more orders during festival and wedding seasons.
* Dairy units may have changing production patterns.
* Tutors may have predictable academic-season income.
* Vendors may have market and festival fluctuations.

The system must distinguish:

* Normal seasonality.
* Declining income.
* Temporary business disruption.
* Irregular work.
* Consistent income.

Use available 3-, 6- and 12-month history where appropriate.
Forecasting
Provide:

* Expected future income.
* Seasonal income patterns.
* Income uncertainty ranges.
* Historical trend comparison.
* Explanations of forecast assumptions.

Do not produce false confidence when insufficient history exists.
Do not transform forecasts into verified transactions.
9. STAGE 7 — FINANCIAL READINESS AGENT
This agent evaluates whether a worker has a sufficiently complete and reliable financial profile for financial institutions to assess.
Evaluate:

1. Income reliability.
2. Income stability.
3. Evidence quality.
4. Transaction integrity.
5. Expense patterns.
6. Existing liabilities.
7. Repayment capacity indicators.
8. Financial profile completeness.

Generate an explainable readiness assessment.
KANAKKU SCORE
Generate a named score:
KANAKKU SCORE.
The score should:

* Have documented components.
* Have transparent calculation logic.
* Explain positive and negative factors.
* Show evidence quality.
* Show missing information.
* Preserve score history.
* Avoid unfairly penalising workers simply because they have limited digital records.

It is a financial-readiness indicator.
It is not an official credit bureau score and does not guarantee loan approval.
A regulated lender must make its own lending decisions.
10. STAGE 8 — FINANCIAL PASSPORT
Generate an organised, portable financial profile.
The Financial Passport should include:

* Worker profile and occupation.
* Income history.
* Declared income.
* Corroborated income.
* Digitally recorded income.
* Estimated income.
* Expense history.
* Existing liabilities.
* Income stability.
* Seasonality.
* Working days.
* KANAKKU Score.
* Score explanation.
* Evidence classifications.
* Missing financial information.

Support worker-controlled, consent-based and time-limited sharing.
The report must show supporting evidence rather than only displaying a headline score.
11. STAGE 9 — SCHEME DISCOVERY AGENT
The Scheme Discovery Agent identifies potentially relevant government programmes.
Analyse:

* Worker occupation.
* Location.
* Income information.
* Business profile.
* Existing registrations.
* Required documentation.

Provide:

1. Potential scheme matches.
2. Scheme descriptions.
3. Eligibility criteria.
4. Missing document identification.
5. Application steps.
6. Official government URLs.
7. Last-verified information dates.

Use reliable official sources.
Clearly distinguish potential eligibility from confirmed eligibility or benefit approval.
12. FINAL SYSTEM OUTPUTS
The system must generate:
A. KANAKKU Score.
B. Unified Financial Activity Timeline.
C. Income Intelligence Report.
D. Seasonal Income Analysis.
E. Income Forecast.
F. Transaction Trust and Evidence Report.
G. Financial Passport.
H. Lender-Ready Financial Report.
I. Government Scheme Recommendations.
J. Worker Dashboard.
13. END-TO-END EXAMPLE
Use a neighbourhood tailor as the main product scenario.
Worker: Meena.
Occupation: Home-based tailor.
Income sources:

* Neighbourhood cash payments.
* Occasional UPI payments.
* Bank deposits.
* Voice-declared income.
* Uploaded bank records.

Example workflow:

1. Meena registers through the React Native mobile application.
2. She uploads her bank statement.
3. She reports work through a voice note.
4. She records a ₹500 cash stitching order.
5. The customer acknowledges the entry on her device.
6. KANAKKU generates a transaction receipt.
7. The transaction enters the financial timeline.
8. SMS-imported and bank records are added.
9. The trust engine detects duplicates and labels evidence.
10. The Income Intelligence Agent analyses monthly earnings.
11. The agent identifies seasonal income.
12. The Financial Readiness Agent calculates the KANAKKU Score.
13. The Financial Passport is generated.
14. The Scheme Discovery Agent searches relevant programmes.
15. Meena can share her financial report with a lender through consent-based access.

This must demonstrate that KANAKKU can accommodate both digital and cash-based income.
14. TECHNICAL ARCHITECTURE
The primary worker application must be built using:
MOBILE FRONTEND:

* React Native.
* Expo.
* TypeScript.
* Expo Router.

BACKEND:

* Python.
* FastAPI.
* Pydantic.
* Anthropic Claude API.

DATABASE:

* Supabase.
* PostgreSQL.
* Supabase Storage.
* Supabase Authentication.
* Row Level Security.

AI AND DATA:

* Claude API.
* OCR.
* Speech-to-text.
* Pandas.
* NumPy.
* Statsmodels.
* Appropriate anomaly detection and reconciliation algorithms.

The mobile application must be able to support low-connectivity environments and offline transaction entry with safe synchronisation.
Sensitive credentials must remain on the backend.
All external integrations must be clearly labelled as:

* Implemented and tested.
* Sandbox connected.
* Mocked.
* Awaiting credentials or approval.

15. PRODUCT AND FINANCIAL RULES
These rules are non-negotiable.

1. Never treat every bank credit as earned income.
2. Never treat a worker's declaration as independent verification.
3. Never treat a customer acknowledgement as conclusive proof of payment.
4. Never count loans, reimbursements or personal transfers as earned revenue.
5. Never treat supplier purchases as direct proof of sales.
6. Never count duplicated records as multiple earnings.
7. Always preserve source provenance.
8. Keep declared, corroborated and estimated figures separate.
9. Do not store customer biometric templates.
10. Use proper consent and access controls.
11. Never invent external API connectivity.
12. Clearly label forecasts and uncertain information.
13. Never promise loan approval.
14. Make score calculations explainable.

16. HOW TO UNDERSTAND AND USE THIS SPECIFICATION
Treat this document as the master product requirements document for KANAKKU 2.0.
Do not immediately start coding every feature.
First:

1. Understand the whole workflow.
2. Map all input channels.
3. Map the transaction and evidence lifecycle.
4. Map relationships between the AI agents.
5. Identify dependencies between modules.
6. Design the unified transaction data model.
7. Design the database schema.
8. Define APIs between React Native and FastAPI.
9. Define the evidence classification process.
10. Create a complete architecture and implementation roadmap.

Preserve all the features and concepts described in this document.
Do not independently remove or rename major modules.
If a technical limitation exists, explain it and propose an alternative without losing the product requirement.
The most important objective is to build a platform that turns fragmented informal financial activity, including cash-only work, into a transparent, explainable and evidence-backed financial profile.
KANAKKU 2.0 — Every Work Counts. Every Income Has Evidence.
