#!/usr/bin/env bash
# Local UI end-to-end: hardhat node + seeded programmes + Next dev server + Playwright (preinstalled Chromium).
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_USE_ENV_PROXY=1 NODE_PATH="$(npm root -g)"
pkill -f "hardhat node" 2>/dev/null || true; pkill -f "next-server" 2>/dev/null || true; pkill -f "next dev" 2>/dev/null || true; sleep 1
SEED=$(mktemp); WEB_PID=""
npx hardhat node >/tmp/e2e-node.log 2>&1 & NODE_PID=$!
trap 'kill $NODE_PID $WEB_PID 2>/dev/null || true' EXIT
sleep 8
npx ts-node scripts/seed-ui.ts 2>/dev/null | tail -1 > "$SEED"
export NEXT_PUBLIC_CHAIN_ID=31337 NEXT_PUBLIC_RPC_URL=http://127.0.0.1:8545 NEXT_PUBLIC_TOKEN_SYMBOL=mUSDC
export NEXT_PUBLIC_RPC_FALLBACK_URLS=http://127.0.0.1:${NODE2_PORT:-8546}   # a second node for the browser suite (a forwarding proxy it starts), so failover and cross-checks are exercised
export NEXT_PUBLIC_QIE_ID_URL=${NEXT_PUBLIC_QIE_ID_URL-http://127.0.0.1:${QIE_ID_PORT:-8547}/mcp}   # default: the stand-in the browser suite starts; preset it to use the real service
export NEXT_PUBLIC_FOOTFALL_ADDRESS=$(python3 -c "import json;print(json.load(open('$SEED'))['footfall'])")
export NEXT_PUBLIC_FOOTFALL_DEPLOY_BLOCK=$(python3 -c "import json;print(json.load(open('$SEED'))['deployBlock'])")
export NEXT_PUBLIC_FEATURED_PROGRAM_ID=$(python3 -c "import json;print(json.load(open('$SEED'))['rehearsalId'])")
npx next dev web -p 3000 >/tmp/e2e-web.log 2>&1 & WEB_PID=$!
for i in $(seq 1 90); do curl -s -o /dev/null localhost:3000 && break; sleep 1; done
SEED="$SEED" node scripts/e2e-ui.js
