#!/usr/bin/env bash
# Opens the index of everything there is to look at: every map of every campaign, the art, and the game.
#
#   ./pages.sh             start it and open it in a browser
#   ./pages.sh --no-open   only start it
#
# It needs neither the game nor the model, and it can run next to both. Ctrl+C stops it.
set -u
cd "$(dirname "$0")/game" || exit 1
port=${PARABLE_PAGES:-5198}; address="http://localhost:$port"
show() { if command -v open >/dev/null; then open "$address"; elif command -v xdg-open >/dev/null; then xdg-open "$address" >/dev/null 2>&1; fi; }
[ "${1:-}" = --no-open ] && show() { :; }
command -v node >/dev/null || { echo 'This needs Node. ./setup.sh gets it.'; exit 1; }
[ -d node_modules/vite ] || (npm ci --no-audit --no-fund) || exit 1
if curl -s -m 2 "$address/running" 2>/dev/null | grep -q '"game"'; then echo "It is running already: $address"; show; exit 0; fi
(for _ in $(seq 40); do sleep .25; curl -s -m 1 -o /dev/null "$address/running" && { show; break; }; done) &
exec node tools/pages.mjs
