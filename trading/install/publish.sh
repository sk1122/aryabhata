#!/usr/bin/env bash
# Publishes the committed source (HEAD) and install.sh to the aryabhata-install Worker on Cloudflare.
# The first run makes the install token and keeps it in ~/.config/aryabhata/install-token.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(git -C "$HERE" rev-parse --show-toplevel)
TOKEN_FILE="$HOME/.config/aryabhata/install-token"
BUCKET=aryabhata-install
WRANGLER=(bunx wrangler)
cd "$HERE"

[ -z "$(git -C "$ROOT" status --porcelain)" ] || echo "Note: uncommitted changes are not published; only HEAD is."

"${WRANGLER[@]}" r2 bucket list | grep -q "name: *$BUCKET\$" || "${WRANGLER[@]}" r2 bucket create "$BUCKET"

tarball=$(mktemp -t aryabhata-src).tar.gz
git -C "$ROOT" archive --format=tar.gz -o "$tarball" HEAD
"${WRANGLER[@]}" r2 object put "$BUCKET/source.tar.gz" --file "$tarball" --content-type application/gzip --remote
"${WRANGLER[@]}" r2 object put "$BUCKET/install.sh" --file "$ROOT/install.sh" --content-type text/x-shellscript --remote
rm -f "$tarball"

"${WRANGLER[@]}" deploy

if [ ! -s "$TOKEN_FILE" ]; then
  mkdir -p "$(dirname "$TOKEN_FILE")"
  (umask 077 && openssl rand -hex 24 >"$TOKEN_FILE")
  "${WRANGLER[@]}" secret put INSTALL_TOKEN <"$TOKEN_FILE"
fi

echo "Published $(git -C "$ROOT" rev-parse --short HEAD). Install command: see README (token in $TOKEN_FILE)."
