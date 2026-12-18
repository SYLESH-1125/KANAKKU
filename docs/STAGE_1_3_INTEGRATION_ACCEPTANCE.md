# Stage 1–3 integration acceptance

Integration branch includes Stage 1/2 checkpoint `1d08434` and Stage 3 checkpoint `744927d`. The merge was simulated with `git merge-tree --write-tree` (exit 0) before the real conflict-free merge. No other worktree or shared database was changed.

## Combined verification

- Backend: 296 tests passed after the merge, including authenticated Stage 1–3 flow and worker isolation.
- Mobile: 269 Jest tests in 36 suites passed; TypeScript and ESLint passed.
- Ruff passed; Expo web export passed.
- The connected Nila test captured ₹1,000 work, ₹400 cash, ₹200 UPI and ₹400 pending. Stage 1 history, Stage 2 profile version 2 and Stage 3 intelligence agreed. Adding receipt evidence did not change totals. A later ₹400 settlement yielded ₹1,000 received and zero pending. A ₹150 business expense yielded ₹850 net business cash flow. The assistant and generated PDF reflected the persisted figures.
- The disposable longitudinal test and isolated demo database contain 66 work entries across 22 recorded months. Received ₹99,999; pending ₹8,721; business expenses ₹11,811; net business cash flow ₹88,188. Repeated higher months include April, October and November; August was lower. The two missing recording months were not treated as zero.
- The isolated demo database also verified Meena (₹5,250 work / ₹4,650 received / ₹600 pending), Arun (₹5,000 / ₹4,700 / zero pending), and Ramesh (₹2,500 / ₹1,700 / ₹800).

## Phone demonstration

Run from a normal PowerShell terminal:

```powershell
Set-Location 'C:\Users\SANJAY S\Downloads\kanakku-integration'
.\start-integration-demo.ps1
```

The script uses only `backend/var/integration-demo-postgres`, seeds the three baselines if absent, seeds Nila idempotently, checks all four personas, starts FastAPI on 8015, then runs Expo on 8095. Backend API is `http://<Wi-Fi IPv4>:8015/api/v1`; Expo prints the phone QR. The phone and computer must share Wi-Fi. On the verified Wi-Fi network, the address was `http://10.6.131.62:8015/api/v1` and the Expo URL was `exp://10.6.131.62:8095`. The script sets matching CORS origins for port 8095 and passes the LAN API URL to Expo. Development codes appear in the app's sign-in flow; no credentials are stored in this document.

In the app, choose **Explore a demo workspace** and then Meena, Arun, Ramesh, or Nila. Nila is the longitudinal Stage 3 worker. Open **Insights** and tap **View full demo history**, then review the chart, occupations, repeated patterns, collections, readiness, Ask KANAKKU and income report preview/PDF. **History** opens dated records; **TrustGraph** and **Income Inbox** are available from Insights. Select this month for current-period data. All demo records are synthetic.

The startup script supplies `EXPO_PUBLIC_API_URL=http://<Wi-Fi IPv4>:8015`; customer confirmation links use that same LAN host and port. From this computer the integrated LAN health endpoint and Expo each returned HTTP 200, while an invalid confirmation token returned the expected link-unavailable page with HTTP 410 on port 8015. This verifies routing on the LAN address; a second phone still needs to be tested on the same Wi-Fi. The existing public WhatsApp tunnel may remain routed to the primary backend; this integration script does not reconfigure or expose it.

## Stage 4 bridge and limits

`GET /api/v1/stage3/snapshot?start=...&end=...` requires the worker bearer token and returns version 1, `snapshot_version: stage3-intelligence-v1`, `access_scope: WORKER_SELF_ONLY`, plus dated intelligence. Stage 2 all-time reconciliation remains context; it is never added to period totals. The snapshot carries coverage, seasonality, collections, evidence limits, readiness and household information only within its authorized scope. No external sharing is implemented.

The rendered browser pass could not be completed: the browser access host was unavailable and Chrome computer use was not approved. No screenshot claim is made. The backend, mobile tests, web bundle and persisted API journey passed. Live local Ollama inference was not exercised while the primary session was active; deterministic answers and numeric rejection were tested. Native PDF uses Expo Print, while web downloads the backend PDF.
