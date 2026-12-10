#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v mongosh >/dev/null 2>&1 && ! command -v mongo >/dev/null 2>&1; then
  echo "MongoDB does not appear to be installed locally."
  echo "Run 'docker compose up --build' instead, or start MongoDB manually."
fi

npm run dev
