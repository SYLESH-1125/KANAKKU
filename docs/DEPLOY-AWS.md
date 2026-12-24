# Running the KANAKKU server on AWS

Nothing here has been deployed. It is the plan, and the files it needs are in `backend/`:
`Dockerfile`, `.dockerignore` and `.env.example`. Every AWS service below is paid; check the
prices for your region with the AWS Pricing Calculator before creating anything.

## Before it can go live

1. **Login codes.** With a real database the server refuses to send login codes, because no SMS
   service is connected (`app/api/account.py`). Workers cannot sign in until one is chosen and
   added. This blocks a real launch.
2. **Receipt photos** are kept as files in `KANAKKU_FILES_DIR`. A container's own disk is wiped
   when it is replaced, so the folder must be a lasting volume (EFS below), or the code changed to
   keep files in S3.
3. **WhatsApp** needs a lasting access token (a system user in Meta Business settings), not the
   24-hour token from API Setup, and the business verified in Meta to message more than the five
   test numbers.

## The shape

```
WhatsApp (Meta) ─┐
Phone app ───────┼─ HTTPS ─> Load balancer (certificate from ACM)
                 │                │
                 │          ECS Fargate: one task of the kanakku-server image, port 8000
                 │             │                    │
                 │      RDS PostgreSQL 16      EFS volume at /data/files
                 │      (private subnet)       (receipt photos)
                 └─ Secrets Manager: every KANAKKU_* secret, given to the task as variables
```

Use the **Mumbai region (ap-south-1)** so workers' records stay in India.

One task is enough to start. WhatsApp duplicates are stopped in the database, and migrations take
a lock, so a second task later is safe.

## Steps

1. **Database.** Create RDS PostgreSQL 16 in a private subnet. Note its address, then
   `KANAKKU_DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/kanakku?sslmode=require`.
2. **Secrets.** In Secrets Manager store: `KANAKKU_DATABASE_URL`, `KANAKKU_SECRET` (long random
   text), the four `KANAKKU_WHATSAPP_*` secrets, and `ANTHROPIC_API_KEY` if used.
   `KANAKKU_WHATSAPP_NUMBER` is not secret and can be a plain variable.
3. **Image.** Create an ECR repository, then from the repository root:
   ```
   docker build -t kanakku-server backend
   docker tag kanakku-server <account>.dkr.ecr.ap-south-1.amazonaws.com/kanakku-server:1
   docker push <account>.dkr.ecr.ap-south-1.amazonaws.com/kanakku-server:1
   ```
4. **Files.** Create an EFS file system and mount it in the task at `/data/files`
   (owner uid 10001, the user the image runs as).
5. **Migrations.** Before each new version takes traffic, run the image once as a one-off ECS task
   with the command `python -m app.db.migrate`. The server never changes the database by itself.
6. **Service.** Create an ECS Fargate service behind an Application Load Balancer:
   container port 8000, health check path `/api/v1/health`, HTTPS listener with an ACM
   certificate for your domain, logs to CloudWatch. Start with 1 vCPU and 2 GB: the receipt
   reader needs the memory.
7. **App.** Point the phone app's server address at `https://<your domain>`.
8. **WhatsApp.** In the Meta app, WhatsApp > Configuration > Webhook: callback URL
   `https://<your domain>/api/v1/whatsapp/webhook`, the same verify token, and subscribe to
   **messages**. Then run the settings check inside the task:
   `python -m app.services.whatsapp_check`.

## Simpler, with a limit: App Runner

App Runner runs the same image and gives an HTTPS address with no load balancer, which is enough
for the WhatsApp webhook. It cannot mount EFS, so receipt photos would be lost on each restart.
Fine for a demo; not for real records until files move to S3.

## What the image does for safety

- Runs as a plain user, not root. No `.env`, tests or local data are copied in.
- Trusts the load balancer's forwarded headers, so addresses and HTTPS are seen correctly.
- Has a health check on `/api/v1/health`, which also checks the database.
- Secrets come only from the environment and are never logged. WhatsApp failures log Meta's
  error number, never message text.
