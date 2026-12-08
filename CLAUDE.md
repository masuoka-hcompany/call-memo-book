@AGENTS.md

## Claude Code だけの注意

ルールの本体は `AGENTS.md`。ここには、Claude Code の設定に関わることだけを書く。

- **動かす場所**：Dev Container の中で動かすのが基本（VS Code の拡張機能は `.devcontainer/devcontainer.json` に入れてある。ログイン情報はボリュームに残る）。コンテナの外で動いているときは、コマンドの前に `scripts/in-container.sh` を付ける
- **権限**（`.claude/settings.json`）：デプロイとリモートの操作（`npm run deploy`・`setup`・`destroy`、`wrangler deploy`、`--remote`、`wrangler secret`）と、`.env`・`.dev.vars` を読むことを拒否している。gh では、マージ・ドラフトを外すこと・ラベルの作成と変更と削除・secret と variable・リポジトリとイシューの削除を拒否し、読むだけのコマンド（`gh issue view` など）を許可している。拒否のパターンはコマンドの文字列のどこにあっても当たるので、文字列の中にそのコマンド名を書いただけでも拒否される。拒否されたら、別の書き方で通そうとせず、人間に頼む
- **実行前のフック**：Bash のコマンドを実行する前に、人間だけが行う gh の操作（人間のみのラベルを付ける、「/claude」や「vN 承認」のコメント、マージ、ドラフトを外す）を止める（`scripts/guard-gh.ts`）。止められたら、別の書き方で通そうとせず、人間に頼む
- **編集後のフック**：ファイルを編集すると、Biome（整形と Lint の自動修正）がそのファイルにかかる（`scripts/format-edited.ts`）。直せない指摘が残ると、その内容が返ってくるので、その場で直す。コンテナの外では動かないので、最後に `npm run check` を通す
- **文章の推敲（yomiyasu）**：イシューの本文、イシュー・PR のコメント、PR の本文、`docs/` の文書（`docs/spec.md` を除く）を書いたら、投稿・保存する前に yomiyasu（`.claude/skills/yomiyasu`）で推敲する。推敲の結果は最終稿だけを使い、「変えたところ」や「書き手に確かめたい点」は投稿しない（確かめたい点があれば、この会話で聞く）。次のものは推敲で変えない
  - 見出しの文字とレベル（承認の無効化の GitHub Actions が見出しで節を探す）、AC の ID、テンプレートの決まった行（`Closes #…(親: #…)`、「親: #…」「依存: …」など）
  - 末尾の目印の行 `🤖 Generated with [Claude Code](https://claude.com/claude-code)`（yomiyasu は絵文字を外すが、これは外さない）
  - 仕様書から写した文言（画面名、ボタン名、エラーメッセージなど。AGENTS.md「文言」）、コード、識別子、コマンド、パス、URL
- 個人用の設定は `.claude/settings.local.json` に書く（コミットしない）

## 運用のコマンド（`.claude/commands/`）

ルールは `AGENTS.md` の「開発の進め方」、流れは `docs/operation-rules.md`。

| コマンド | やること |
|---|---|
| `/refine-issue <番号>` | 粗いイシューに質問し、要件と未決事項を本文に反映する。設計のアイデアはコメントに残す |
| `/review-issue <番号>` | 仕様レビューの 5 観点で指摘をコメントする |
| `/split-issue <親番号>` | 分割プランを作り、サブイシューを作成する（「承認:仕様」が必要） |
| `/start-sub <番号>` | 統合ブランチから worktree を作り（なければ確認してから作る）、実装プランをコメントする |
| `/pr` | プランの承認・承認:仕様・要判断・テスト・対応表を確かめてから、テンプレートに従って PR を作る（ドラフトのまま）。満たさなければ作らずに理由を報告する |
| `/handoff` | 引き継ぎメモを書き、「引き継ぎ」を付ける |
| `/status <親番号>` | サブイシューごとの状態、着手できるもの、判断待ちを報告する（読むだけ） |

- worktree で作業するときは、そのフォルダ（`/app/.claude/worktrees/<親番号>-<サブ番号>`）を VS Code で開き、そこで Claude Code を動かす（コンテナのターミナルで `cd` してから `claude` を起動してもよい）。メインの作業ディレクトリのセッションから、worktree のファイルを編集しない
