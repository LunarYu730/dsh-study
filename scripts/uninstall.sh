#!/usr/bin/env bash
# 回滚 install.sh：删 junction、撤回 package.json 与 patch 行
set -uo pipefail
PROFILE="$HOME/.dsh/profiles/desktop"
LINK="$PROFILE/node_modules/dsh-study"

node "$(dirname "$0")/patch-profile.mjs" "$PROFILE" remove || exit 1
if [ -e "$LINK" ]; then MSYS_NO_PATHCONV=1 cmd //c rmdir "$(cygpath -w "$LINK")" || rm -rf "$LINK"; fi
if grep -q -- '- id: dsh-study' "$PROFILE/cordis.patch.yml"; then
  awk 'skip_next && /^  disabled: false$/ { skip_next=0; next } /^- id: dsh-study$/ { skip_next=1; next } { skip_next=0; print }' \
    "$PROFILE/cordis.patch.yml" > "$PROFILE/cordis.patch.yml.cut" && mv "$PROFILE/cordis.patch.yml.cut" "$PROFILE/cordis.patch.yml"
fi
echo "== removed (backups kept: *.bak-*)"
