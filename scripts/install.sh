#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required (version 20 or newer)." >&2
  exit 1
fi

node -e "const major = Number(process.versions.node.split('.')[0]); if (major < 20) { console.error('Node.js 20+ is required, found ' + process.versions.node); process.exit(1); }"

echo "Installing workspace dependencies…"
npm install --no-audit --no-fund

if [ ! -f server/.env ]; then
  cp server/.env.example server/.env
  echo "Created server/.env from the example."
fi

if [ ! -f client/.env ]; then
  cp client/.env.example client/.env
  echo "Created client/.env from the example."
fi

echo
echo "Install complete."
echo "  Start both apps:  npm run dev"
echo "  MongoDB must be running at mongodb://127.0.0.1:27017"
echo "  Docker shortcut:  docker compose up --build"
