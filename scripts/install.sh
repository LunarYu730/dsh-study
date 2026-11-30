#!/usr/bin/env bash
# 把 dsh-study 装进 Desktop profile（回滚：uninstall.sh）
set -uo pipefail
PROFILE="$HOME/.dsh/profiles/desktop"
SRC_WIN='C:\Users\a3093\Desktop\edu\dsh-study'
LINK="$PROFILE/node_modules/dsh-study"
TS=$(date +%Y%m%d-%H%M%S)

echo "== profile: $PROFILE"
[ -f "$PROFILE/package.json" ] || { echo "no package.json"; exit 1; }

cp -p "$PROFILE/package.json" "$PROFILE/package.json.bak-$TS" || exit 1
cp -p "$PROFILE/cordis.patch.yml" "$PROFILE/cordis.patch.yml.bak-$TS" || true
echo "== backups: *.bak-$TS"

if [ -e "$LINK" ]; then
  echo "== link already present: $LINK"
else
  echo "== creating junction"
  node "$(dirname "$0")/link.mjs" 'C:/Users/a3093/Desktop/edu/dsh-study' "$LINK" || { echo "link failed"; exit 1; }
fi

if [ -f "$LINK/package.json" ]; then echo "== junction ok"; else echo "== junction MISSING"; exit 1; fi

echo "== patching package.json"
node "$(dirname "$0")/patch-profile.mjs" "$PROFILE" add 'file:C:/Users/a3093/Desktop/edu/dsh-study' || exit 1

if grep -q -- '- id: dsh-study' "$PROFILE/cordis.patch.yml"; then
  echo "== patch layer already lists dsh-study"
else
  cp "$PROFILE/cordis.patch.yml" "$PROFILE/cordis.patch.yml.tmp" || exit 1
  printf -- '- id: dsh-study\n  disabled: false\n' > "$PROFILE/cordis.patch.yml" || exit 1
  cat "$PROFILE/cordis.patch.yml.tmp" >> "$PROFILE/cordis.patch.yml" || exit 1
  rm -f "$PROFILE/cordis.patch.yml.tmp"
  echo "== patch layer: prepended dsh-study row"
fi
echo "== done"
