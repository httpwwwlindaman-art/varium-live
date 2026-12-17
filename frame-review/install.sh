#!/usr/bin/env bash
# frame-review を別のリポジトリに入れる
#   bash frame-review/install.sh <入れたいリポジトリのフォルダ>
# 入るもの:
#   <repo>/frame-review/                 検品画面・CLI
#   <repo>/.claude/skills/frame-review/  Claude Code が手順を覚えるためのスキル
set -euo pipefail

src="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dest="${1:-}"
if [ -z "$dest" ] || [ ! -d "$dest" ]; then
  echo "使い方: bash $0 <入れたいリポジトリのフォルダ>" >&2
  exit 1
fi
dest="$(cd "$dest" && pwd)"

mkdir -p "$dest/frame-review" "$dest/.claude/skills/frame-review"
for f in server.mjs cli.mjs lib.mjs index.html install.sh README.md; do
  cp "$src/$f" "$dest/frame-review/$f"
done
mkdir -p "$dest/frame-review/skill"
cp "$src/skill/SKILL.md" "$dest/frame-review/skill/SKILL.md"
cp "$src/skill/SKILL.md" "$dest/.claude/skills/frame-review/SKILL.md"

# package.json があれば npm スクリプトも足す（既にあれば上書きしない）
if [ -f "$dest/package.json" ] && command -v node >/dev/null; then
  node -e '
    const fs = require("fs");
    const f = process.argv[1];
    const p = JSON.parse(fs.readFileSync(f, "utf8"));
    p.scripts = p.scripts || {};
    const add = { "review": "node frame-review/server.mjs", "review:todo": "node frame-review/cli.mjs todo" };
    let changed = false;
    for (const [k, v] of Object.entries(add)) if (!p.scripts[k]) { p.scripts[k] = v; changed = true; }
    if (changed) fs.writeFileSync(f, JSON.stringify(p, null, 2) + "\n");
    console.log(changed ? "package.json に review / review:todo を足しました" : "package.json はそのままにしました");
  ' "$dest/package.json"
fi

echo "入れました: $dest/frame-review と $dest/.claude/skills/frame-review"
echo "起動: cd $dest && node frame-review/server.mjs   →  http://localhost:4545"
