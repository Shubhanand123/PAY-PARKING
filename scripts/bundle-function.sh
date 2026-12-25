#!/bin/sh
# Bundle the parking Edge Function (index.ts + the shared src/ rules) into ONE file. A copy of each deployed
# build is kept in Supabase Storage (bucket "server") as a backup of the exact server code.
# without loading code from GitHub. Output: dist-function/app.js. Deploy it next to the guard wrapper
# supabase/functions/parking/deploy-index.ts (renamed index.ts on upload) — see HOW-TO-DEPLOY in that file.
set -e
cd "$(dirname "$0")/.."
npx --yes esbuild@0.24.0 supabase/functions/parking/index.ts --bundle --format=esm --platform=neutral --target=es2022 \
  --external:'npm:*' --external:'jsr:*' --external:'node:*' --legal-comments=none \
  --banner:js="// Built $(date -u +%Y-%m-%dT%H:%MZ) from commit $(git rev-parse --short HEAD). Do not edit: run scripts/bundle-function.sh" \
  --outfile=dist-function/app.js
