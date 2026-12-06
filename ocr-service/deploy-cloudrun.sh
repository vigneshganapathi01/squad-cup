#!/usr/bin/env bash
# Deploys the OCR service (PP-OCRv5 server model) to Google Cloud Run with free-tier settings.
# Run from this folder after `gcloud auth login`:   ./deploy-cloudrun.sh YOUR_PROJECT_ID
#
# - Region asia-south1 (Mumbai, Tier 1 = full free allowance, next to the Supabase database).
# - Sleeps when idle (min instances 0): costs nothing while unused; the first upload after a quiet spell waits ~30-60 s.
# - Only the live site may call it (CORS), and every request must carry a signed-in staff member's Supabase token
#   (checked by app.py against the live database). Anyone else gets 401.
# - gen2 is required: in Cloud Run's default (gen1) sandbox the OCR engine crashes on every image (SIGFPE in oneDNN, Dec 2026).
# - The Supabase "anon" key is the public key already in prototype/config.js; it is not a secret.
set -euo pipefail
cd "$(dirname "$0")"
PROJECT="${1:?Give your Google Cloud project ID, e.g. ./deploy-cloudrun.sh justice-cup-ocr}"
REGION="asia-south1"
SERVICE="squad-ocr"
SITE="https://squad-cup.vercel.app"
SUPABASE_URL="https://ltovogzztttbjrhgojhc.supabase.co"
SUPABASE_ANON_KEY="$(grep -o "supabaseKey: *'[^']*'" ../prototype/config.js | cut -d"'" -f2)"
[ -n "$SUPABASE_ANON_KEY" ] || { echo "Could not read the public Supabase key from ../prototype/config.js"; exit 1; }

gcloud config set project "$PROJECT"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

gcloud run deploy "$SERVICE" \
  --source . \
  --region "$REGION" \
  --port 8765 \
  --cpu 2 --memory 4Gi \
  --min-instances 0 --max-instances 2 --concurrency 1 \
  --timeout 300 --cpu-boost \
  --execution-environment gen2 \
  --allow-unauthenticated --quiet \
  --set-env-vars "SUPABASE_URL=${SUPABASE_URL},SUPABASE_ANON_KEY=${SUPABASE_ANON_KEY},OCR_ALLOW_ORIGINS=${SITE}"

echo
echo "OCR address:"
gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)'
