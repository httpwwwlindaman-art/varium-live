# frame-review（動画の検品画面）

AI に作らせた動画を見て、**止めたコマのクリックした位置にコメント**を付け、それを Claude Code に読ませて直してもらうための道具です。
直したら、Claude Code が**直した内容のメモ付きで解決済み**にします。

参考にした記事: 「AI 動画の検品と直しの指示が面倒なので、動画のコマにコメントするだけで Claude Code に直させる画面を作った」（Zenn, satoyoshi さん）

- 依存パッケージなし（Node.js 18 以上だけ）
- どのリポジトリにもコピーして使える
- コメントは `review-comments/` に JSON と PNG で保存。commit しておけば、クラウドのセッションや別の worktree からも同じコメントが見える

## 別のリポジトリに入れる

```bash
bash frame-review/install.sh ../varium-radio
```

`frame-review/` と、Claude Code 用のスキル `.claude/skills/frame-review/SKILL.md` が入ります。
`package.json` があれば `npm run review` と `npm run review:todo` も足されます。

## 使い方

### 1. 検品画面を開く（自分のパソコンで）

```bash
node frame-review/server.mjs
# → http://localhost:4545 をブラウザで開く
```

| オプション | 意味 | 既定 |
| --- | --- | --- |
| `--root <フォルダ>` | 動画を探すフォルダ（中を全部たどる） | 今いるフォルダ |
| `--store <フォルダ>` | コメントの置き場所（root からの相対） | `review-comments` |
| `--port <番号>` | ポート | `4545` |

### 2. コメントを付ける

- 左の一覧から動画を選ぶ（数字は 未解決/全部）
- 動画を止めて、気になる場所をクリック → コメントを書いて保存（Ctrl+Enter）
- そのコマの画像も、**クリックした位置に赤い丸を描いて**保存される
- `Space` 再生・停止、`← →` 1コマ、`Shift + ← →` 1秒
- fps は動画ごとに覚える（コマ番号の計算に使う。Remotion なら書き出しと同じ値に）

### 3. Claude Code に直してもらう

右上の **「コメントした動画をコピー」** を押して、Claude Code にそのまま貼ります。
スキルが入っていれば「検品コメントを直して」だけでも通じます。

Claude Code が使うコマンド:

```bash
node frame-review/cli.mjs todo                                    # 未解決の一覧（画像のパス付き）
node frame-review/cli.mjs show <動画>                              # その動画のコメントを全部
node frame-review/cli.mjs resolve <動画> <id> --note "直した内容"   # 解決済みに（メモ必須）
node frame-review/cli.mjs wontfix <動画> <id> --note "直さない理由" # 直さない
node frame-review/cli.mjs reopen  <動画> <id>                      # 未解決に戻す
```

画面は 4 秒ごとに読み直すので、Claude Code が解決済みにすると、画面にもメモが出ます。

### クラウドの Claude Code で直してもらうとき

1. 自分のパソコンでコメントを付ける
2. `review-comments/` を commit して push
3. クラウドのセッションで「検品コメントを直して」と頼む（同じブランチで）
4. 直ったら pull して、画面で確かめる

## コメントのデータ

`review-comments/<動画のパスを _ でつないだ名前>-<パスのハッシュ>.json`（日本語のフォルダ名でも重なりません）

```json
{
  "video": "out/cat-01.mp4",
  "fps": 30,
  "comments": [
    {
      "id": "a1b2c3",
      "time": 3.12,
      "x": 0.62, "y": 0.40,
      "text": "こいつなんで喋らないの？",
      "status": "resolved",
      "image": "review-comments/frames/out_cat-01.mp4-1f2e3d4c-a1b2c3.png",
      "note": "右の猫にセリフを付けた。検査にも追加",
      "created_at": "...", "resolved_at": "..."
    }
  ]
}
```

`x`, `y` は動画の左上を 0、右下を 1 とした位置です。
