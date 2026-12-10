#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "Restoring the demo workspace…"
npm run seed -w server -- --force
