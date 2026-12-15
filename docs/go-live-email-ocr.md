# Go live: email and screenshot reading (OCR) on justicearena.org

Written 14 Dec 2026, updated 15 Dec 2026.

## Where things stand (15 Dec 2026)

| | Live (justicearena.org) |
|---|---|
| Website + API | Runs commit `9dfab86` since 16 Dec 2026 (API revision `justice-api-00010-dag`). The upgrade SQL 2026-12-16 has been run. |
| Database password | To be changed before the next deploy (section 0). |
| Database upgrade | The new code needs new tables and columns. **Run the one SQL file before the deploy** (WhatsApp section, step 1): without it, the site can't load the tournament or teams. |
| Screenshot reading | **On**, through `justice-ocr` (Mumbai), which accepts only the API's key. Not yet tested with a real upload on live. |
| Email | **On** since 16 Dec 2026, from `no-reply@justicearena.org` through Brevo. In Brevo → Security → Authorized IPs, blocking must stay **off for API keys**, because the server's address changes. |
| WhatsApp (Meta) | **Off** until the two Meta secrets are saved and the new code is live. |

**Order to do things**

1. **You:** change the database password (section 0), first.
2. **You:** run the upgrade SQL (WhatsApp section, step 1).
3. **You, when ready:** save the Brevo key (step 2) and the two Meta secrets (WhatsApp section, step 2). The deploy can go ahead without them; email and WhatsApp just stay off.
4. **Claude, after you say go:** deploy the latest `nextgen` (API first, then the website), switch on whatever has its keys, run read-only checks.
5. **You:** the live tests (step 8).

---

## 0. Change the database password

Change the `arena_app` password before the tournament, and whenever someone else may have seen it.

Do these one after another. Between B and C the live site may fail to load data, so do them without a break.

**A. Choose a new password:** 40+ letters and digits, no symbols. Save it in your password manager.

**B. Save it for the API.** This asks for the new password without showing it, and keeps the rest of the address as it is:

```bash
read -rs "PW?New arena_app password: " && echo && gcloud secrets versions access latest --secret arena-database-url --project don-justice-ocr | PW="$PW" perl -pe 's{^(postgresql://[^:]+:).*@}{$1$ENV{PW}@}' | gcloud secrets versions add arena-database-url --data-file=- --project don-justice-ocr; unset PW
```

**C. Change it in the database, then restart the API.** In Supabase → project **squad-cup** → SQL editor, run this with your new
password in place of the capitals (don't save the query):

```sql
alter role arena_app with password 'NEW_PASSWORD_HERE';
```

Then right away:

```bash
gcloud run services update justice-api --project don-justice-ocr --region asia-southeast1 --update-secrets "DATABASE_URL=arena-database-url:latest" --revision-suffix "pw-$(date +%s)"
```

**D. Check:** https://www.justicearena.org/api/health/ready must say `{"ok":true,"db":"up"}`. Then switch the old version off:

```bash
gcloud secrets versions disable 1 --secret arena-database-url --project don-justice-ocr
```

---

## Your steps (keys stay with you)

### 1. Set up the sender in Brevo

**Decided 16 Dec 2026:** emails go out from `no-reply@justicearena.org` (name `Justice Arena`). It is an alias of the
Hostinger mailbox `official@justicearena.org`, so any reply to it arrives there. This replaces the Gmail sender.

1. Brevo -> **Senders, Domains & Dedicated IPs -> Domains -> Add a domain** -> `justicearena.org`. Choose to add the records yourself.
2. Hostinger -> **Domains -> justicearena.org -> DNS / Nameservers**: add the records Brevo shows (a Brevo code and the DKIM records).
   Don't change the existing MX and SPF records (they run the mailbox) or the website's records. There is already one
   `_dmarc` record; a domain may have only one, so if Brevo asks for a different value, edit that one.
3. Back in Brevo, click **Authenticate** until the domain shows as authenticated.
4. **Senders -> Add a sender** -> name `Justice Arena`, email `no-reply@justicearena.org`. If Brevo sends a code, it arrives in the
   `official@` inbox.

### 2. Save the Brevo API key as a Google secret

In Brevo: **SMTP & API → API keys → Generate a new API key** (name it `justice-api`).
You can use the same Brevo account as the old site. A new key keeps the two sites separate.

Then run this in Terminal. It asks for the key without showing it, saves it and forgets it:

```bash
read -rs "K?Brevo API key: " && echo && printf %s "$K" | gcloud secrets create brevo-api-key --data-file=- --project don-justice-ocr; unset K
```

### 3. Create the key the API uses to call the screenshot reader

This makes a random 96-character key and saves it straight into Google. Nobody ever sees it:

```bash
openssl rand -hex 48 | tr -d '\n' | gcloud secrets create ocr-api-key --data-file=- --project don-justice-ocr
```

**Done 14 Dec 2026** (the owner ran it).

---

## Claude's steps (only after you say go)

### 4. Give the API access to the new secrets

`ocr-api-key` is done. `brevo-api-key` waits for step 2; the two WhatsApp secrets need the same access.

The API runs as `230767052980-compute@developer.gserviceaccount.com`. The new screenshot reader runs as the same account.

```bash
for S in brevo-api-key ocr-api-key; do
  gcloud secrets add-iam-policy-binding "$S" --project don-justice-ocr \
    --member serviceAccount:230767052980-compute@developer.gserviceaccount.com --role roles/secretmanager.secretAccessor
done
```

### 5. Deploy a screenshot reader for the new site: `justice-ocr`

**Done 14 Dec 2026.** Kept here for the next redeploy.

This is a **new** Cloud Run service. The old one (`squad-ocr`) keeps serving the old site and is not touched.

- It accepts **only** the API's key (`X-OCR-Key`). With no Supabase settings, anyone else gets 401.
- Same size and settings as the old one: 2 CPU, 4 GB, gen2 (required: the OCR engine crashes on gen1).
- It sleeps when idle, so it costs nothing while unused. The first upload after a quiet spell waits 30–60 s.
- Mumbai (`asia-south1`), which has the full free allowance, next to the old reader.

```bash
cd ocr-service
gcloud run deploy justice-ocr --source . --project don-justice-ocr --region asia-south1 \
  --port 8765 --cpu 2 --memory 4Gi --min-instances 0 --max-instances 2 --concurrency 1 \
  --timeout 300 --cpu-boost --execution-environment gen2 --allow-unauthenticated --quiet \
  --set-env-vars "OCR_ALLOW_ORIGINS=https://www.justicearena.org" \
  --set-secrets "OCR_API_KEY=ocr-api-key:latest"
gcloud run services describe justice-ocr --region asia-south1 --format='value(status.url)'
```

Checks right after:

- `GET <url>/health` gives `{"ok":true,"models_loaded":true}`.
- `POST <url>/extract` **without** the key gives 401.

### 6. Deploy the new API code, then switch email on

1. Only after the upgrade SQL has been run: build the image (`infrastructure/deployment/cloudbuild-api.yaml`) and deploy it to `justice-api`.
2. Once `brevo-api-key` exists, switch email on:

```bash
gcloud run services update justice-api --project don-justice-ocr --region asia-southeast1 \
  --update-env-vars "EMAIL_FROM=no-reply@justicearena.org,EMAIL_FROM_NAME=Justice Arena" \
  --update-secrets "BREVO_API_KEY=brevo-api-key:latest"
```

The API refuses to start if `OCR_URL` isn't `https://` or the OCR key is shorter than 32 characters. A wrong setting
therefore shows up at once and does not break the running version.

### 7. Deploy the website (Vercel)

Deploy it after the API, so new pages never call the old server.
Use the same prebuilt production deploy as last time.

---

## Decision for you: keep the email sender awake?

Cloud Run gives the API CPU only while it is answering a request. The email sender sends 1.5 s after something is queued, and
every 15 s after that. Between requests Cloud Run may pause it, so emails can wait until the next visit to the site.

| Option | What it means | Cost |
|---|---|---|
| **A. Leave as is** (default) | Emails go out when the site is being used. They may wait minutes on a quiet night. | Free |
| **B. `--no-cpu-throttling`** (recommended during the tournament) | The sender keeps running while an instance is up. Instances still shut down when idle (min 0). | Small: you pay for the time an instance is up (about 15 min after the last visit), mostly inside the free allowance |

To switch on B (Claude runs it only if you choose B):

```bash
gcloud run services update justice-api --project don-justice-ocr --region asia-southeast1 --no-cpu-throttling
```

---

## Step 8: tests after go-live

**Email** (to your own address only; never to the sample teams):

1. Admin → **Wild Cards** → invite your own email address.
2. Check your inbox (and spam) for "You are invited to Justice Cup Season 2 as a Wild Card".
3. Admin → **WhatsApp** (Emails, at the bottom) should show it under emails as *sent*.
4. Cancel the invite afterwards.

**Screenshot reading:**

1. The admin **Upload screenshots** page no longer says screenshot reading is not set up.
2. A real test needs a published stage. After Stage 1 is published, upload one end-of-match screenshot to any match, check the
   table, and **don't** press Publish (or publish the real result if it is that match).
3. Upload a full-size phone screenshot (5–10 MB) once. This confirms large files pass through Vercel to the API.

---

## Limits to know

- **Brevo free plan: 300 emails a day.** Publishing Stage 1 for 252 teams queues 252 "your group" emails at once. With
  registration emails the same day, the 300 can run out. Emails Brevo refuses are retried 4 times over about 30 minutes, then
  marked *failed* in Admin → WhatsApp. Upgrade Brevo for the tournament days, or publish stages on different days.
- Match results, room details and reminders go **only** to the WhatsApp queue (Admin → WhatsApp), not by email, to save
  the daily email limit.

## Undo

- Email off: `gcloud run services update justice-api --region asia-southeast1 --remove-env-vars EMAIL_FROM` (emails then wait in the queue).
- OCR off: `gcloud run services update justice-api --region asia-southeast1 --remove-env-vars OCR_URL`.
- Remove the reader: `gcloud run services delete justice-ocr --region asia-south1`.

## WhatsApp (Meta) and the features ported from the old demo (added 14 Dec 2026, local only, not live)

**1. Database (you run this).** In the Supabase SQL editor, run
`infrastructure/database/upgrades/2026-12-16-sponsors-settings.sql`. **This one file is enough**: it also holds the
two columns of the 2026-12-15 file. It adds the tables `media` (uploaded files) and `sponsors`, and columns for ads, the
tournament logo, the rules, "pause messages", result screenshots, cancelled matches and the "next tournament" opt-in. It deletes nothing, is safe to run twice, and ends with a check where
every column should say `true`.

**2. Meta secrets (you save these).** In Google Secret Manager (project `don-justice-ocr`), save the Meta
permanent token as `whatsapp-token` and the Phone number ID as `whatsapp-phone-id`. Claude never reads them.

**3. Claude's step (only after you say go).** Point `justice-api` at those two secrets
(`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`) and deploy. Optional settings, with their defaults:
`WHATSAPP_API_VERSION=v24.0`, `WHATSAPP_LANG=en`, `WHATSAPP_DAILY_CAP=240`,
`WA_TEMPLATES=basic`, `WA_TPL_REGISTERED=team_registered`, `WA_TPL_APPROVED=team_approved`, `WA_TPL_UPDATE=team_update`.
**Never set `DEMO_TOOLS` on live**: it turns on "Reset everything".

Admin → **WhatsApp** lists all 16 templates with the text to paste into Meta and a backup wording. `WA_TEMPLATES=basic` sends
with the registered, approved and general update templates. All 16 were checked in Meta on 16 Dec 2026 (WhatsApp account "Don Justice", active, English, same words and blanks), so set `WA_TEMPLATES=full` when switching on. Their buttons open old addresses such as `/#/my-team`; the new site sends those to the right page (`apps/web/lib/old-links.ts`). The "next tournament" news (Marketing) goes only to captains who
ticked the news box at registration, and never by itself while `WA_TEMPLATES=basic`.

**Uploaded files** (ads, sponsor logos, tournament logo, complaint screenshots) are kept in the database: images up to 2 MB,
videos up to 8 MB, 120 MB per tournament. Result screenshots have their own 200 MB (up to 4 per match). Complaint and
result screenshots can be opened by staff only. The free Supabase plan holds 500 MB in total.

**How sending works**
- Only captains who ticked "Send me match updates on WhatsApp" at registration get automatic messages.
  Everyone else stays in the hand-sent list (Admin → WhatsApp) as before.
- `team_registered` {{5}} was the old demo's temporary password. The new site has none, so {{5}} says
  "set it with the link in your email". Check the approved template text still reads well with that.
- Meta's "won't work" answers (bad number, template not approved, no payment method) are marked
  **Failed** with the reason; other errors are tried 3 times. "Retry automatically" puts failed ones back.
