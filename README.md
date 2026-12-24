# STAR_DYNAMITE

## Hackathon: KHACK

**Project Name:** KANNAKU


## Team Members

| S.No | Name | Role | GitHub ID |
|---|---|---|---|
| 1 | Sylesh Pavendan | Team Lead | [SYLESH-1125](https://github.com/SYLESH-1125) |
| 2 | Hemalatha S | Member | [hema027](https://github.com/hema027) |
| 3 | Sellamuthu | Member | [Sellamuthu2007](https://github.com/Sellamuthu2007) |
| 4 | Sanjay S | Member | [SanjayS-007](https://github.com/SanjayS-007) |

## Repository Purpose

This repository is dedicated to the development of KANNAKU for the KHACK hackathon.

All project development will take place within the official 24-hour hackathon duration.


## Unified KANAKKU application (Stages 1–4)

The unified product includes financial capture, evidence reconciliation and TrustGraph,
income intelligence and reports, and consent-controlled Passport workflows.
All displayed demo records are synthetic. Financial documentation is not a credit score
or a guarantee of eligibility.

### Fresh Windows clone

Install Git, Node.js (supported by Expo 58), and Python 3.13 first. In PowerShell:

```powershell
git clone git@github.com:SYLESH-1125/KHACK_STAR_DYNAMITE.git
Set-Location KHACK_STAR_DYNAMITE
py -3.13 -m venv backend/.venv
& ./backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt
Push-Location mobile
npm ci
Pop-Location
./start-integration-demo.ps1
```

The startup script runs migrations, creates an isolated local PostgreSQL demo database,
seeds Meena/Arun/Ramesh plus Nila's longitudinal records and Analysis Demo, and adds
one unconfirmed synthetic draft per baseline worker without replacing existing drafts.
Rerunning preserves saved activity. It refuses occupied ports; do not stop unrelated services.
Backend: 8015. Expo: 8095. Phone and laptop must share Wi-Fi; permit local firewall
access if prompted. Open Explore demo and use the development OTP shown after requesting
it. Home/Inbox expose drafts; History opens work and transaction analysis.

No existing machine database, .env, access token, private key or model weight is required
for manual capture, synthetic evidence, Insights or Passport demonstration.
For actual speech, download Whisper Small once to `.tools/huggingface/hub` using
`huggingface_hub.snapshot_download("Systran/faster-whisper-small", cache_dir=".tools/huggingface/hub")`
from this repository root with the installed Python environment. The app then uses the
local cache only. Optional local interpretation uses Ollama with the configured Gemma
and Qwen models; unavailable models do not establish verified inference.
Live WhatsApp requires private Meta configuration and a signed webhook-only ingress
pointing to the same backend/database. Startup does not redirect existing ingress or
copy private messages between databases. See backend/.env.example for safe configuration
names; never commit a populated .env.

Validation and remaining device/provider limitations: [unified release notes](docs/UNIFIED_RELEASE.md).
