#!/usr/bin/env bash
# 一次性推送：PAT 只进环境变量和一个临时 askpass 脚本，不写进 .git/config、不进 shell 历史。
# 用法：bash scripts/push-to-github.sh [remote] [branch]
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE="${1:-origin}"
BRANCH="${2:-main}"

if ! git remote get-url "$REMOTE" >/dev/null 2>&1; then
  echo "没有 remote '$REMOTE'，先设置：git remote add origin https://github.com/LunarYu730/dsh-study.git" >&2
  exit 1
fi

echo "仓库：$(git rev-parse --show-toplevel)"
echo "remote：$REMOTE → $(git remote get-url "$REMOTE")"
echo "分支：$BRANCH（$(git rev-list --count HEAD) 个提交，$(git ls-files | wc -l) 个文件）"
echo
printf 'GitHub PAT（Contents 读写即可，输入不显示）：'
read -rsp '' GH_PAT
echo
[ -n "${GH_PAT:-}" ] || { echo '没有输入 token，取消。' >&2; exit 1; }

ASKPASS="$(mktemp)"
cat > "$ASKPASS" <<'EOS'
#!/usr/bin/env sh
case "$1" in
  *sername*) printf 'LunarYu730\n' ;;
  *) printf '%s\n' "${GH_PAT:-}" ;;
esac
EOS
chmod +x "$ASKPASS"
export GH_PAT
trap 'rm -f "$ASKPASS"' EXIT

echo '推送中…'
GIT_ASKPASS="$ASKPASS" GIT_TERMINAL_PROMPT=0 git push -u "$REMOTE" "$BRANCH"
echo
echo '完成。建议现在去 https://github.com/settings/tokens 撤销这个 token。'
