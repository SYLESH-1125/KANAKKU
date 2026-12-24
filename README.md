<p align="center">
  <img src="docs/media/hero.svg" width="100%" alt="KANAKKU: making invisible income visible. Four records of the same ₹400 payment, from the worker, a receipt, a bank row and the customer, are stitched into one ₹400 payment that is counted once.">
</p>

<p align="center">
  <a href="#problem-statement">Problem</a> ·
  <a href="#solution">Solution</a> ·
  <a href="#abstract">Abstract</a> ·
  <a href="#usp">USP</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#watch-the-film">Film</a> ·
  <a href="#run-it">Run it</a> ·
  <a href="#the-hands-behind-it">Team</a>
</p>

## Problem statement

<img src="docs/media/problem.svg" width="100%" alt="The problem. A worker’s income is scattered over cash with no receipt, UPI mixed with family money, WhatsApp promises to pay next week, a private notebook and app payouts after deductions. The proof of income box on a loan form stays empty.">

Tailors, tutors, dairy farmers and delivery riders earn real money with no payslip. Their income is scattered and unverifiable, so formal finance can't see it.

## Solution

<img src="docs/media/solution.svg" width="100%" alt="The solution. The same five scraps are sewn along one thread into a financial passport where the worker chooses the period, the sections and the expiry date. Four stages: capture, trust, intelligence, access.">

KANAKKU turns those scraps into one income record, backed by evidence, that a worker can explain and share.

## Abstract

> KANAKKU is an income intelligence app for informal workers. They record earnings by voice, WhatsApp, receipt, CSV or hand, in an app available in English, Tamil and Hindi. Speech recognition, OCR and local AI draft each entry, and the worker confirms it. Fixed rules then link every payment to its evidence, count it once and flag conflicts. The result is a clear income history and a financial passport, shared only with the worker's consent and revocable at any time.

## USP

<img src="docs/media/usp.svg" width="100%" alt="What makes it different, on four swing tags. Counts once: four proofs of a payment are one payment. Shows its proof: open a number to see the records. Admits gaps: a blank month is unknown, never zero. Answers to her: she consents, sets expiry and revokes.">

## Architecture

<img src="docs/media/architecture.svg" width="100%" alt="Architecture. Capture: voice, WhatsApp, receipts, CSV or typed. Read: Faster Whisper, RapidOCR, rules first, then local AI. Confirm: nothing counts until the worker says so. Work it out: reconciliation, TrustGraph, 12 checks, insights. Share: passport, QR with expiry, PDF report, revoke. When sources disagree, the entry goes back to the worker. Built on React Native with SQLite, FastAPI, and PostgreSQL with an outbox.">

**AI reads. Rules decide. The worker confirms.**

## Watch the film

<p align="center">
  <a href="docs/media/kanakku-film.mp4">
    <img src="docs/media/film-preview.webp" width="100%" alt="Preview from the KANAKKU film: four ₹400 records are added up to ₹1,600, struck out, then merged into one ₹400 payment.">
  </a>
  <br>
  <a href="docs/media/kanakku-film.mp4"><b>▶ Play the full film with sound (2:56)</b></a>
</p>

## Say it once

<img src="docs/media/sentence.svg" width="100%" alt="A spoken sentence becomes a record: work ₹1,000, cash ₹400, UPI ₹200, still due ₹400.">

She checks it, then saves it. The app comes in **English, தமிழ் and हिन्दी**.

<table>
  <tr>
    <td width="25%"><img src="docs/media/screen-capture.webp" alt="A spoken sentence turned into a draft for the worker to check"></td>
    <td width="25%"><img src="docs/media/screen-trust.webp" alt="TrustGraph showing a ₹400 payment and the records that support it"></td>
    <td width="25%"><img src="docs/media/screen-intelligence.webp" alt="History filtered to money due: 38 records, ₹8,721 still due"></td>
    <td width="25%"><img src="docs/media/screen-access.webp" alt="The read-only financial passport that a reviewer sees"></td>
  </tr>
  <tr align="center">
    <td><b>Capture</b><br>Speak, type or scan</td>
    <td><b>Trust</b><br>See what backs it up</td>
    <td><b>Intelligence</b><br>Ask who owes you</td>
    <td><b>Access</b><br>Share it, then revoke it</td>
  </tr>
</table>

## A ₹400 question

The worker says ₹400. So do the receipt, the bank and the customer. **How much did she earn?**

<details>
<summary><b>₹1,600</b></summary>
<br>

Every source counted as income. This is the mistake KANAKKU is built to avoid.

</details>

<details>
<summary><b>₹400</b></summary>
<br>

Yes. Four records, one payment, counted once. But two payments are never merged just because the amount and date match: a tutor really can be paid ₹500 twice.

</details>

## Read the stitches

The app draws evidence as sewing. Each kind has its own stitch, so you can read it without seeing colour.

<img src="docs/media/threads.svg" width="100%" alt="Five stitches. Loose hand stitch: declared by the worker. Cross stitch: the customer agreed. Solid seam: a receipt or bank row exists. Torn thread: two sources differ. Empty needle holes: not enough evidence yet.">

## Leave the gaps in

<img src="docs/media/nila.svg" width="100%" alt="Bar chart of money Nila received over 24 months. April, October and November are highest in both years. July 2025 and February 2026 have no records and are drawn as empty stitched outlines with a question mark, not as zero.">

## Twelve checks

Every entry goes through the same twelve checks, and each one explains itself. Together they show how well an entry is documented. They aren't a credit score.

<img src="docs/media/quilt.svg" width="100%" alt="A quilt of twelve checks. Plausible: sums add up, quantity times rate, payments fit, dates in order. Authentic: reference, duplicates, sources agree, issuer. Supported: receipt, bank or platform, customer, gaps resolved.">

<details>
<summary><b>Find it in the code</b></summary>
<br>

| | |
|---|---|
| Reading a sentence | [`stage1_rules.py`](backend/app/services/stage1_rules.py) |
| Turning four records into one payment | [`stage2.py`](backend/app/services/stage2.py) |
| The twelve checks | [`transaction_assessment.py`](backend/app/services/transaction_assessment.py) |
| Income patterns and gaps | [`stage3.py`](backend/app/services/stage3.py) |
| Sharing, expiry and revoking | [`stage4_consent.py`](backend/app/services/stage4_consent.py) |
| The stitches | [`stitch.tsx`](mobile/src/components/stitch.tsx) |

**App:** React Native, Expo, TypeScript, SQLite<br>
**Server:** Python, FastAPI, PostgreSQL<br>
**Reading:** Faster Whisper, RapidOCR, Ollama

</details>

<details>
<summary><b>Read the design docs</b></summary>
<br>

[Specification](docs/SPEC.md) · [High-level design](docs/SYSTEM_DESIGN_HLD.md) · [Low-level design](docs/SYSTEM_DESIGN_LLD.md) · [TrustGraph](docs/STAGE_2_TRUSTGRAPH.md) · [AI pipeline](docs/AI_PIPELINE.md) · [Voice results](docs/VOICE_EVALUATION.md) · [API](docs/API_CONTRACTS.md) · [Data model](docs/DATA_MODEL.md) · [Demo guide](docs/DEMO_GUIDE.md) · [Costs](docs/COST_ANALYSIS.md)

</details>

## Run it

You need Windows, [Git](https://git-scm.com), [Node.js 22](https://nodejs.org), [Python 3.13](https://www.python.org/downloads/) and Wi-Fi. No API keys.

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

Scan the QR code with **Expo Go**, or press `w` for the browser. Choose **Explore demo**, pick a worker, and sign in with the code on screen. All of them are fictional.

| | Earns from | Received | Still due | Go and see |
|---|---|---:|---:|---|
| **Meena** | Tailoring, tuition | ₹4,650 | ₹600 | A receipt that disagrees with her |
| **Arun** | Deliveries | ₹4,700 | ₹0 | A platform fee kept apart from income |
| **Ramesh** | Dairy | ₹1,700 | ₹800 | 50 litres × ₹40, checked |
| **Nila** | Three kinds of work | ₹99,999 | ₹8,721 | “Who owes me money?” |

<details>
<summary><b>Add voice, local AI or WhatsApp</b></summary>
<br>

**Voice:** download Whisper Small once, from the repository root.

```powershell
& ./backend/.venv/Scripts/python.exe -c "from huggingface_hub import snapshot_download; snapshot_download('Systran/faster-whisper-small', cache_dir='.tools/huggingface/hub')"
```

**Local AI:** install [Ollama](https://ollama.com) and pull `gemma4:e4b`. The fallback is `qwen3.5:4b`.

**WhatsApp:** bring your own Meta app and follow [the setup guide](docs/WHATSAPP_SETUP.md).

Settings are listed in [`backend/.env.example`](backend/.env.example). Never commit a filled-in `.env`.

</details>

<details>
<summary><b>It didn't start</b></summary>
<br>

| You see | Do this |
|---|---|
| `Port 8015 is occupied` (or `8095`) | Stop whatever is using the port, then run the script again |
| `Connect this computer to Wi-Fi` | Connect. The script looks for an adapter named `Wi-Fi` |
| The phone can't connect | Use the same Wi-Fi, and allow Python and Node through the firewall |

To run the server and app separately, see [RUN.md](RUN.md).

</details>

<details>
<summary><b>Run the tests</b></summary>
<br>

The [unified release](docs/UNIFIED_RELEASE.md) passed 332 backend and 290 mobile tests.

```powershell
# from backend/
.venv\Scripts\python -m pytest

# from mobile/
npm test
npm run typecheck
npm run lint
```

</details>

## Loose ends

A product about honest records should be honest about itself.

| Sewn | Tacked | Not started |
|---|---|---|
| Capture and drafts | WhatsApp, on a test number only | Live bank connection |
| TrustGraph and checks | Bank records, by CSV upload only | SMS login codes |
| Insights and reports | Speech and OCR, not yet measured on varied real input | Cloud hosting |
| Passport and revoking | Reviewer links, with no identity check | Phone-call capture |

> [!IMPORTANT]
> KANAKKU documents income. It doesn't certify it or approve loans. Revoking a passport stops new views, but can't recall a PDF someone already downloaded.

## The hands behind it

<table>
  <tr>
    <td align="center" width="25%"><a href="https://github.com/SYLESH-1125"><img src="https://github.com/SYLESH-1125.png?size=160" width="88" alt=""><br><b>Sylesh Pavendan</b></a><br>Lead</td>
    <td align="center" width="25%"><a href="https://github.com/hema027"><img src="https://github.com/hema027.png?size=160" width="88" alt=""><br><b>Hemalatha S</b></a></td>
    <td align="center" width="25%"><a href="https://github.com/Sellamuthu2007"><img src="https://github.com/Sellamuthu2007.png?size=160" width="88" alt=""><br><b>Sellamuthu</b></a></td>
    <td align="center" width="25%"><a href="https://github.com/SanjayS-007"><img src="https://github.com/SanjayS-007.png?size=160" width="88" alt=""><br><b>Sanjay S</b></a></td>
    <td align="center" width="25%"><a href="https://github.com/Mariamegha"><img src="https://github.com/Mariamegha.png?size=350" width="200" alt=""><br><b>Maria Megha L</b></a></td>
  </tr>
</table>

<p align="center">
  <a href="https://github.com/SYLESH-1125/KANAKKU/issues">Report a bug or share an idea</a> · <a href="LICENSE">MIT License</a>
  <br><br>
  <b>A missing salary slip should never mean a missing financial identity.</b>
</p>
