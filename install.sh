#!/usr/bin/env bash
# Installs Aryabhata from source: clones (or updates) the repo, installs dependencies with Bun and
# puts an `aryabhata` command on your PATH.
#
#   ARYABHATA_DIR   where the source lives       (default ~/.aryabhata)
#   ARYABHATA_BIN   where the command goes       (default ~/.local/bin)
#   ARYABHATA_REPO  the git URL to clone         (default https://github.com/sk1122/aryabhata.git)
#   ARYABHATA_TARBALL  a source tarball to use instead of cloning (the install Worker sets this)
set -euo pipefail

REPO=${ARYABHATA_REPO:-https://github.com/sk1122/aryabhata.git}
DIR=${ARYABHATA_DIR:-$HOME/.aryabhata}
BIN=${ARYABHATA_BIN:-$HOME/.local/bin}

say() { printf '\033[0;2m%s\033[0m\n' "$*"; }

if [ -z "${ARYABHATA_TARBALL:-}" ]; then
  command -v git >/dev/null || { echo "Aryabhata needs git. Install it and run this again." >&2; exit 1; }
fi

if ! command -v bun >/dev/null; then
  say "Installing Bun…"
  curl -fsSL https://bun.sh/install | bash
  export PATH="$HOME/.bun/bin:$PATH"
fi
BUN=$(command -v bun)

if [ -n "${ARYABHATA_TARBALL:-}" ]; then
  # Set by the install Worker: a snapshot of the source instead of a git clone.
  if [ -d "$DIR/.git" ]; then echo "$DIR is a git checkout; update it with git instead." >&2; exit 1; fi
  say "Downloading the source to ${DIR}…"
  fresh=$(mktemp -d)
  curl -fsSL "$ARYABHATA_TARBALL" | tar -xz -C "$fresh"
  rm -rf "$DIR"
  mkdir -p "$(dirname "$DIR")"
  mv "$fresh" "$DIR"
elif [ -d "$DIR/.git" ]; then
  say "Updating ${DIR}…"
  git -C "$DIR" pull --ff-only
else
  say "Cloning into ${DIR}…"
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
# An update leaves the old background server running, which does not match the new screens.
if [ "$("$BIN/aryabhata" service status 2>/dev/null | tail -1)" != "stopped" ]; then
  say "A background server is still running the old version. Close Aryabhata, then run: aryabhata service restart"
fi
case ":$PATH:" in
  *":$BIN:"*) ;;
  *) say "Add $BIN to your PATH first, for example: echo 'export PATH=\"$BIN:\$PATH\"' >> ~/.zshrc" ;;
esac
