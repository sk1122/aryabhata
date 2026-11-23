#!/usr/bin/env bash
# Installs Aryabhata from source: clones (or updates) the repo, installs dependencies with Bun and
# puts an `aryabhata` command on your PATH.
#
#   ARYABHATA_DIR   where the source lives       (default ~/.aryabhata)
#   ARYABHATA_BIN   where the command goes       (default ~/.local/bin)
#   ARYABHATA_REPO  the git URL to clone         (default https://github.com/sk1122/aryabhata.git)
set -euo pipefail

REPO=${ARYABHATA_REPO:-https://github.com/sk1122/aryabhata.git}
DIR=${ARYABHATA_DIR:-$HOME/.aryabhata}
BIN=${ARYABHATA_BIN:-$HOME/.local/bin}

say() { printf '\033[0;2m%s\033[0m\n' "$*"; }

command -v git >/dev/null || { echo "Aryabhata needs git. Install it and run this again." >&2; exit 1; }

if ! command -v bun >/dev/null; then
  say "Installing Bun…"
  curl -fsSL https://bun.sh/install | bash
  export PATH="$HOME/.bun/bin:$PATH"
fi
BUN=$(command -v bun)

if [ -d "$DIR/.git" ]; then
  say "Updating $DIR…"
  git -C "$DIR" pull --ff-only
else
  say "Cloning into $DIR…"
  git clone --depth 1 "$REPO" "$DIR"
fi

say "Installing dependencies…"
(cd "$DIR" && "$BUN" install)

mkdir -p "$BIN"
cat >"$BIN/aryabhata" <<EOF
#!/usr/bin/env bash
# Runs Aryabhata from $DIR. With no arguments it opens the current folder; a folder argument opens that one.
export OPENCODE_FLAGS="\${OPENCODE_FLAGS:-trading_panel}"
if [ \$# -eq 0 ]; then set -- "\$PWD"; elif [ -d "\$1" ]; then set -- "\$(cd "\$1" && pwd)" "\${@:2}"; fi
exec "$BUN" run --cwd "$DIR/packages/cli" src/index.ts "\$@"
EOF
chmod +x "$BIN/aryabhata"

say "Installed. Run: aryabhata /path/to/your/study"
case ":$PATH:" in
  *":$BIN:"*) ;;
  *) say "Add $BIN to your PATH first, for example: echo 'export PATH=\"$BIN:\$PATH\"' >> ~/.zshrc" ;;
esac
