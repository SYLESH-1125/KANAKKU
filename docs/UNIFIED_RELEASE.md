# Unified release checkpoint

Branch: `release/unified-product`. Combines the complete committed primary, Stage 3,
Stage 4 and integration histories without altering their working directories.

Merge resolutions retain all Stage 1–4 routers, authenticated WhatsApp drafts,
History date/source/status filters and transaction assessment, and all five demo
choices (Meena, Arun, Ramesh, Nila, Analysis Demo).

Validation: 332 backend tests; 290 mobile tests across 44 suites; TypeScript,
Expo lint, Ruff and web export passed. Mobile Jest uses a private cache to avoid
Windows shared-cache permission errors. No live provider or physical-device
acceptance is implied by these checks.

Local runtime example (existing prepared dependencies):

```powershell
Set-Location 'C:\Users\SANJAY S\Downloads\kanakku-release'
$env:KANAKKU_RUNTIME_ROOT = 'C:\Users\SANJAY S\Downloads\kanakku'
.\start-integration-demo.ps1
```

The script uses ports 8015/8095 and refuses occupied ports. It creates/uses its
own demo database; it does not copy the primary database or WhatsApp drafts.
Do not run it alongside the existing integration listener on those ports.
WhatsApp ingress routing must be coordinated separately before a unified live
channel demonstration. No running service or webhook target was changed.

Fresh installations must install `backend/requirements-dev.txt` and run `npm ci`
in mobile. ReportLab is declared in both requirements and package metadata.
Model caches, virtual environments, node_modules, credentials, .env files and
runtime databases are excluded. The local `.env.example` demo-mode override was
not included; development demo mode remains an explicit runtime choice.

Remote destination: `git@github.com:SYLESH-1125/KHACK_STAR_DYNAMITE.git`, branch `main`.
Remote checkpoint `70c35d4` was merged without conflicts, preserving the hackathon
README and team information. SSH public-key acceptance succeeded, but signing
requires the owner's interactive authentication. No force push is permitted.

Fresh release-local database verification applied all 28 migration files (the two
0017 migrations are distinct filenames), reproduced baseline totals, Nila's 66
work records / 22 recorded months, and 13 Analysis Demo work records. Three open
synthetic drafts were inserted and a second run preserved them without duplicates.
No shared development database was modified. PowerShell startup syntax passed.
