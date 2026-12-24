<p align="center">
  <img src="docs/media/hero.svg" width="100%" alt="KANAKKU: making invisible income visible. Four records of the same ₹400 payment, from the worker, a receipt, a bank row and the customer, are stitched into one ₹400 payment that is counted once.">
</p>

<p align="center">
  <b>KANAKKU turns cash, UPI, voice notes and WhatsApp messages into an income record that informal workers can explain, support with evidence, and share on their own terms.</b>
</p>

<p align="center">
  <a href="#-watch-the-film">Film</a> ·
  <a href="#-a-400-question">The idea</a> ·
  <a href="#-one-earning-four-stages">Product</a> ·
  <a href="#-run-it">Run it</a> ·
  <a href="#-under-the-hood">Architecture</a> ·
  <a href="#-what-is-real-today">Status</a> ·
  <a href="#-team-star_dynamite">Team</a>
</p>

---

Meena has run a tailoring shop for ten years. Some customers pay cash, some pay by UPI, some pay next week. When a bank asks for proof of income, she has nothing to show.

She isn't short of income. She is short of a **record**.

## 🎬 Watch the film

<p align="center">
  <a href="docs/media/kanakku-film.mp4">
    <img src="docs/media/film-preview.webp" width="100%" alt="Preview from the KANAKKU film: four ₹400 records are added up to ₹1,600, struck out, then merged into one ₹400 payment.">
  </a>
  <br>
  <a href="docs/media/kanakku-film.mp4"><b>▶ Play the full film with sound (2:56)</b></a> · <a href="docs/media/kanakku-film.srt">English subtitles</a>
</p>

## 🧵 A ₹400 question

A worker records a ₹400 payment. The receipt says ₹400. The bank statement says ₹400. The customer confirms ₹400.

**How much did she earn?**

<details>
<summary><b>₹1,600</b></summary>
<br>

That is what you get when every source is treated as income. It is the mistake KANAKKU is built to avoid.

</details>

<details>
<summary><b>₹400</b></summary>
<br>

Yes. Four observations, one payment, counted once. KANAKKU links them by reference, amount, direction and account context, and keeps every original source.

It is careful the other way too: two payments with the same amount on the same date are **never** merged on that basis alone. A tutor really can be paid ₹500 twice.

</details>

### How to read the threads

In the app, evidence is drawn as stitching. Each kind has its own **stitch shape** as well as its own colour, so it can be read without seeing colour.

| Thread | What it means | What it does not mean |
|:---:|---|---|
| <img src="docs/media/thread-declared.svg" alt="Loose hand stitch" width="120"> | **Worker declared.** She said so. | That anyone else has backed it up |
| <img src="docs/media/thread-customer.svg" alt="Cross stitch" width="120"> | **Customer corroborated.** The customer agreed. | Proof that the money moved |
| <img src="docs/media/thread-digital.svg" alt="Continuous machine stitch" width="120"> | **Digitally recorded.** A receipt, SMS or bank row exists. | "Verified by the bank" |
| <img src="docs/media/thread-disputed.svg" alt="Torn thread" width="120"> | **Disputed.** Two sources disagree. | That anyone is accused of fraud |
| <img src="docs/media/thread-missing.svg" alt="Needle holes with no thread" width="120"> | **Not enough evidence yet.** | That the income is false |

## 📱 One earning, four stages

<table>
  <tr>
    <th width="25%">1 · Capture</th>
    <th width="25%">2 · Trust</th>
    <th width="25%">3 · Intelligence</th>
    <th width="25%">4 · Access</th>
  </tr>
  <tr>
    <td><img src="docs/media/screen-capture.webp" alt="A spoken sentence turned into a draft: work value ₹1,000, cash ₹400, UPI ₹200, still due ₹400"></td>
    <td><img src="docs/media/screen-trust.webp" alt="TrustGraph showing a ₹400 payment and the records that support it"></td>
    <td><img src="docs/media/screen-intelligence.webp" alt="History filtered to money due: 38 records, ₹8,721 still due"></td>
    <td><img src="docs/media/screen-access.webp" alt="The read-only financial passport that a reviewer sees"></td>
  </tr>
  <tr>
    <td valign="top"><b>Say it once.</b><br>“Divya, blouse stitching, total 1000. She paid 400 cash and 200 UPI. Balance 400 next week.” One sentence becomes a draft she checks and saves.</td>
    <td valign="top"><b>See why it holds up.</b><br>TrustGraph connects each payment to its sources. If a receipt says ₹2,100 and the claim says ₹2,150, both are kept and the gap goes to her Inbox.</td>
    <td valign="top"><b>Ask it anything recorded.</b><br>“Who owes me money?” opens the records behind the answer. A month with no records stays <i>unknown</i>. It is never ₹0.</td>
    <td valign="top"><b>Share, then take it back.</b><br>She picks the period, sections and expiry, then shares a read-only passport by QR. She can revoke it at any time.</td>
  </tr>
</table>

The app is available in **English, தமிழ் and हिन्दी**. Voice capture has English, Tamil and mixed Tamil–English modes.

## 🚀 Run it

You need **Windows**, [Git](https://git-scm.com), [Node.js 22](https://nodejs.org), [Python 3.13](https://www.python.org/downloads/) and a Wi-Fi connection. You don't need an API key, a cloud account or an existing database.

```powershell
git clone https://github.com/SYLESH-1125/KANAKKU.git
Set-Location KANAKKU

py -3.13 -m venv backend/.venv
& ./backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt

Push-Location mobile
npm ci
Pop-Location

./start-integration-demo.ps1
```

The script creates its own PostgreSQL database, loads the demo workers, checks their totals, and starts the API on port `8015` and Expo on port `8095`. Scan the QR code with **Expo Go** on a phone on the same Wi-Fi, or press `w` for the browser. Then choose **Explore demo** and sign in with the code shown on screen.

### Meet the workers

Every person and every rupee below is synthetic. The startup script stops if the received or pending totals don't match.

| Worker | Earns from | Work value | Received | Still due | Open this first |
|---|---|---:|---:|---:|---|
| **Meena** | Tailoring and tuition | ₹5,250 | ₹4,650 | ₹600 | TrustGraph, then the ₹2,150 / ₹2,100 mismatch in Inbox |
| **Arun** | Deliveries | ₹5,000 | ₹4,700 | ₹0 | How a ₹300 platform deduction is kept apart from income |
| **Ramesh** | Dairy | ₹2,500 | ₹1,700 | ₹800 | 50 litres × ₹40, checked against the amount agreed |
| **Nila** | 66 jobs over 22 recorded months | ₹1,10,480 | ₹99,999 | ₹8,721 | Insights, then “Who owes me money?” |

There is also an **Analysis Demo** account for exploring the twelve checks.

<details>
<summary><b>Turn on voice, local AI or WhatsApp</b></summary>
<br>

Manual entry, evidence, Insights and Passport all work without these.

**Voice.** Download Whisper Small once, from the repository root:

```powershell
& ./backend/.venv/Scripts/python.exe -c "from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-small', cache_dir='.tools/huggingface/hub')"
```

**Local language model.** Install [Ollama](https://ollama.com) and pull `gemma4:e4b`, with `qwen3.5:4b` as the fallback. If neither is running, rules and manual entry still work.

**WhatsApp.** This needs your own Meta app and a signed webhook. Follow [WHATSAPP_SETUP.md](docs/WHATSAPP_SETUP.md).

Setting names are in [`backend/.env.example`](backend/.env.example). Never commit a filled-in `.env`.

</details>

<details>
<summary><b>Something didn't start?</b></summary>
<br>

| What you see | What to do |
|---|---|
| `Port 8015 is occupied` (or `8095`) | Something is already using that port. Stop it in its own terminal, then run the script again. |
| `Connect this computer to Wi-Fi` | The script needs an adapter named `Wi-Fi` to give the phone an address. |
| `Create backend/.venv…` | Run the two Python commands above from the repository root. |
| The phone can't connect | Put both devices on the same Wi-Fi and allow Python and Node through the Windows firewall. |

To run the server and app separately, see [RUN.md](RUN.md).

</details>

## 🧠 Under the hood

```mermaid
flowchart LR
  subgraph IN["Capture"]
    V["Voice"]
    W["WhatsApp"]
    R["Receipts"]
    M["Manual entry · CSV"]
  end
  subgraph READ["Read, on our own server"]
    A["Faster Whisper<br/>RapidOCR"]
    L["Rules first,<br/>then Gemma / Qwen"]
  end
  H{{"Worker checks<br/>and confirms"}}
  subgraph CORE["Deterministic core · FastAPI"]
    S1["Claims"]
    O[("PostgreSQL<br/>+ outbox")]
    S2["Reconciliation<br/>TrustGraph · 12 checks"]
    S3["Income intelligence"]
  end
  P["Consent-controlled<br/>passport"]
  V --> A
  R --> A
  A --> L
  W --> L
  L --> H
  M --> H
  H --> S1 --> O --> S2 --> S3 --> P
  S2 -. "mismatch → Inbox" .-> H
```

**AI reads. Rules decide. The worker confirms.** A language model can suggest what a sentence means, but it can't save a payment, and values found by the rules take priority over the model's.

### The rules we hold ourselves to

| Rule | Where it lives |
|---|---|
| Money is whole paise, never a floating-point number | [`migrations/`](backend/migrations) |
| Nothing a model reads is saved until the worker confirms it | [`stage1_rules.py`](backend/app/services/stage1_rules.py), [`whatsapp_drafts.py`](backend/app/services/whatsapp_drafts.py) |
| More evidence can support a payment, but can't increase it | [`stage2.py`](backend/app/services/stage2.py) |
| When sources conflict, both are kept and neither is overwritten | [`stage2.py`](backend/app/services/stage2.py) |
| A missing month is unknown, not zero | [`stage3.py`](backend/app/services/stage3.py) |
| Only a SHA-256 digest of each share token is stored | [`stage4_consent.py`](backend/app/services/stage4_consent.py) |

<details>
<summary><b>The twelve checks behind an entry</b></summary>
<br>

Each check returns a status and a reason. The result describes **how well an entry is documented**. It isn't a credit score or a fraud score. Defined in [`transaction_assessment.py`](backend/app/services/transaction_assessment.py).

| Plausibility · 30 points | Authenticity · 40 points | Evidence · 30 points |
|---|---|---|
| Work and payment arithmetic | Transaction reference | Receipt and OCR consistency |
| Quantity × rate for the occupation | Duplicate evidence and payments | Bank or platform support |
| Payment allocation and settlement | Amount and direction across sources | Customer acknowledgment |
| Date and sequence | Source independence and issuer | Discrepancies resolved |

</details>

<details>
<summary><b>Tech stack and project layout</b></summary>
<br>

| Layer | Built with |
|---|---|
| App | React Native 0.88, Expo SDK 58, TypeScript, Zustand, Zod, on-device SQLite |
| API | FastAPI, Pydantic, psycopg 3 |
| Data | PostgreSQL, transactional outbox, plain SQL migrations |
| Reading | Faster Whisper, RapidOCR on ONNX Runtime, RapidFuzz, Ollama (Gemma 4 / Qwen 3.5) |
| Reports | ReportLab PDF |

```text
KANAKKU/
├── backend/
│   ├── app/api/          HTTP routes, one module per stage
│   ├── app/services/     rules, reconciliation, intelligence, consent
│   ├── app/sharing/      customer and reviewer pages
│   ├── migrations/       database schema, in order
│   ├── scripts/          demo data and verification
│   └── tests/            unit and API tests
├── mobile/
│   └── src/              app routes, screens, on-device data, en / ta / hi text
├── demo_assets/          synthetic receipts, bank CSV and sample report
├── docs/                 specification, design and handoff notes
└── start-integration-demo.ps1
```

</details>

### Tests

The [unified release](docs/UNIFIED_RELEASE.md) passed **332 backend tests** and **290 mobile tests**. To run them yourself:

```powershell
# from backend/
.venv\Scripts\python -m pytest

# from mobile/
npm test
npm run typecheck
npm run lint
```

On our 100-sentence synthetic test set, the rules-only reader matched the exact received total in 89 cases. In the 52 cases where no money was received, it never invented a receipt. [Method and limits](docs/VOICE_EVALUATION.md).

## 🔎 What is real today

KANAKKU is a hackathon build. A product about honest records should be honest about itself.

| | State |
|---|---|
| Capture, reconciliation, TrustGraph, Insights, Passport, revocation | ✅ Works end to end on synthetic data |
| Receipt reading and speech | ✅ Runs on our own server. Accuracy on varied real receipts and real Tamil speech isn't measured yet |
| WhatsApp | 🟡 Tested with a Meta test number. Needs your own Meta setup |
| Bank records | 🟡 Imported by the worker as CSV. No live bank or Account Aggregator connection |
| Reviewer access | 🟡 Anyone with the link can open it until it expires or is revoked. The reviewer's identity isn't verified |
| Login codes by SMS, cloud deployment | ⬜ Not connected. There is an [AWS plan](docs/DEPLOY-AWS.md) |
| Phone-call (IVR) capture | ⬜ Not built |

> [!IMPORTANT]
> KANAKKU documents income. It doesn't certify it, approve loans or decide eligibility for a scheme. Revoking a passport stops further access, but can't recall a PDF someone has already downloaded.

## 📚 Go deeper

| If you want to know… | Read |
|---|---|
| What we set out to build | [Specification](docs/SPEC.md) |
| How the system fits together | [High-level design](docs/SYSTEM_DESIGN_HLD.md) · [Low-level design](docs/SYSTEM_DESIGN_LLD.md) |
| How evidence becomes one payment | [TrustGraph](docs/STAGE_2_TRUSTGRAPH.md) |
| How a sentence becomes a record | [AI pipeline](docs/AI_PIPELINE.md) · [Voice](docs/VOICE_ARCHITECTURE.md) |
| How to present it in five minutes | [Demo guide](docs/DEMO_GUIDE.md) |
| What it could cost to run | [Cost analysis](docs/COST_ANALYSIS.md) |
| Endpoints and tables | [API contracts](docs/API_CONTRACTS.md) · [Data model](docs/DATA_MODEL.md) |

## 👥 Team STAR_DYNAMITE

Built for the **KHACK** hackathon.

<table>
  <tr>
    <td align="center" width="25%"><a href="https://github.com/SYLESH-1125"><img src="https://github.com/SYLESH-1125.png?size=160" width="80" alt=""><br><b>Sylesh Pavendan</b></a><br>Team Lead</td>
    <td align="center" width="25%"><a href="https://github.com/hema027"><img src="https://github.com/hema027.png?size=160" width="80" alt=""><br><b>Hemalatha S</b></a><br>Member</td>
    <td align="center" width="25%"><a href="https://github.com/Sellamuthu2007"><img src="https://github.com/Sellamuthu2007.png?size=160" width="80" alt=""><br><b>Sellamuthu</b></a><br>Member</td>
    <td align="center" width="25%"><a href="https://github.com/SanjayS-007"><img src="https://github.com/SanjayS-007.png?size=160" width="80" alt=""><br><b>Sanjay S</b></a><br>Member</td>
  </tr>
</table>

Found a bug or have an idea? [Open an issue](https://github.com/SYLESH-1125/KANAKKU/issues). For a code change, run the tests above before you open a pull request.

## License

[MIT](LICENSE) © 2026 Sylesh Pavendan

<p align="center"><br><b>A missing salary slip should never mean a missing financial identity.</b></p>
