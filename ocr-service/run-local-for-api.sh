#!/bin/bash
# Starts the OCR service on 127.0.0.1:8765 for the NEW API (apps/api), using the same local service key as
# apps/api/dev/local-env.mjs (kept in apps/api/.local-db/ocr-key, git-ignored). Local development only.
# Usage: ocr-service/run-local-for-api.sh [path-to-python]   (default: ocr-service/.venv/bin/python)
set -e
cd "$(dirname "$0")"
PY="${1:-.venv/bin/python}"
KEYDIR=../apps/api/.local-db
mkdir -p "$KEYDIR"
[ -s "$KEYDIR/ocr-key" ] || (umask 077 && openssl rand -hex 32 > "$KEYDIR/ocr-key")
export OCR_API_KEY="$(cat "$KEYDIR/ocr-key")"
export OCR_ALLOW_ORIGINS="${OCR_ALLOW_ORIGINS:-http://localhost:8095,http://localhost:8096,http://127.0.0.1:8095,http://127.0.0.1:8096}"
exec "$PY" -m uvicorn app:app --host 127.0.0.1 --port 8765
