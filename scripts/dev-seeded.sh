#!/usr/bin/env bash
# Starts a seeded local stack for UI work: hardhat node, seeded programmes, Next dev (or prod) server.
#   ./scripts/dev-seeded.sh [dev|prod]   -> writes /tmp/seed-ui.json and leaves the servers running
set -euo pipefail
cd "$(dirname "$0")/.."
MODE=${1:-dev}
export NODE_USE_ENV_PROXY=1
pkill -f "hardhat node" 2>/dev/null || true; pkill -f "next-server" 2>/dev/null || true; pkill -f "next dev" 2>/dev/null || true; pkill -f "next start" 2>/dev/null || true; sleep 1
(nohup npx hardhat node >/tmp/n.log 2>&1 &); sleep 8
npx ts-node scripts/seed-ui.ts 2>/dev/null | tail -1 > /tmp/seed-ui.json
export NEXT_PUBLIC_CHAIN_ID=31337 NEXT_PUBLIC_RPC_URL=http://127.0.0.1:8545 NEXT_PUBLIC_TOKEN_SYMBOL=mUSDC
export NEXT_PUBLIC_QIE_ID_URL=${NEXT_PUBLIC_QIE_ID_URL-http://127.0.0.1:${QIE_ID_PORT:-8547}/mcp}   # default: the stand-in the browser suite starts; preset it to use the real service
export NEXT_PUBLIC_FOOTFALL_ADDRESS=$(python3 -c "import json;print(json.load(open('/tmp/seed-ui.json'))['footfall'])")
export NEXT_PUBLIC_FOOTFALL_DEPLOY_BLOCK=$(python3 -c "import json;print(json.load(open('/tmp/seed-ui.json'))['deployBlock'])")
export NEXT_PUBLIC_FEATURED_PROGRAM_ID=$(python3 -c "import json;print(json.load(open('/tmp/seed-ui.json'))['rehearsalId'])")
if [ "$MODE" = prod ]; then
  npx next build web >/tmp/web-build.log 2>&1 || { tail -30 /tmp/web-build.log; exit 1; }
  (nohup npx next start web -p 3000 >/tmp/web.log 2>&1 &)
else
  (nohup npx next dev web -p 3000 >/tmp/web.log 2>&1 &)
fi
for i in $(seq 1 90); do curl -s -o /dev/null localhost:3000 && break; sleep 1; done
echo "ready ($MODE): $(cat /tmp/seed-ui.json | head -c 120)"
