@AGENTS.md

## Claude Code だけの注意

ルールの本体は `AGENTS.md`。ここには、Claude Code の設定に関わることだけを書く。

- **動かす場所**：Dev Container の中で動かすのが基本（VS Code の拡張機能は `.devcontainer/devcontainer.json` に入れてある。ログイン情報はボリュームに残る）。コンテナの外で動いているときは、コマンドの前に `scripts/in-container.sh` を付ける
- **権限**（`.claude/settings.json`）：デプロイとリモートの操作（`npm run deploy`・`setup`・`destroy`、`wrangler deploy`、`--remote`、`wrangler secret`）と、`.env`・`.dev.vars` を読むことを拒否している。gh では、マージ・ドラフトを外すこと・ラベルの作成と変更と削除・secret と variable・リポジトリとイシューの削除を拒否し、読むだけのコマンド（`gh issue view` など）を許可している。拒否のパターンはコマンドの文字列のどこにあっても当たるので、文字列の中にそのコマンド名を書いただけでも拒否される。拒否されたら、別の書き方で通そうとせず、人間に頼む。Playwright MCP の操作の許可・確認・拒否は、下の「Playwright MCP」
- **実行前のフック**：Bash のコマンドを実行する前に、人間だけが行う gh の操作（人間のみのラベルを付ける、「/claude」や「vN 承認」のコメント、マージ、ドラフトを外す）を止める（`scripts/guard-gh.ts`）。止められたら、別の書き方で通そうとせず、人間に頼む
- **編集後のフック**：ファイルを編集すると、Biome（整形と Lint の自動修正）がそのファイルにかかる（`scripts/format-edited.ts`）。直せない指摘が残ると、その内容が返ってくるので、その場で直す。コンテナの外では動かないので、最後に `npm run check` を通す
- **文章の推敲（yomiyasu）**：イシューの本文、イシュー・PR のコメント、PR の本文、`docs/` の文書（`docs/spec.md` を除く）を書いたら、投稿・保存する前に yomiyasu（`.claude/skills/yomiyasu`）で推敲する。推敲の結果は最終稿だけを使い、「変えたところ」や「書き手に確かめたい点」は投稿しない（確かめたい点があれば、この会話で聞く）。次のものは推敲で変えない
  - 見出しの文字とレベル（承認の無効化の GitHub Actions が見出しで節を探す）、AC の ID、テンプレートの決まった行（`Closes #…(親: #…)`、「親: #…」「依存: …」など）
  - 末尾の目印の行 `🤖 Generated with [Claude Code](https://claude.com/claude-code)`（yomiyasu は絵文字を外すが、これは外さない）
  - 仕様書から写した文言（画面名、ボタン名、エラーメッセージなど。AGENTS.md「文言」）、コード、識別子、コマンド、パス、URL
- 個人用の設定は `.claude/settings.local.json` に書く（コミットしない）

## Playwright MCP（画面を操作して確かめる）

開発用コンテナの中では、Playwright MCP（`.mcp.json` の `playwright`）で、開発サーバーの画面を開いて操作できる。ブラウザは画面なしの Chromium で、Claude Code のセッションごとに別のブラウザが起動する（プロファイルはメモリの中だけ）。

- **開く URL**：開発サーバーを起動してから、`http://localhost:<ポート>` を開く。メインの作業ディレクトリは `http://localhost:8787`、worktree は `.claude/worktrees/<親番号>-<サブ番号>.port` に書いてある番号（例：`http://localhost:8788`）。`127.0.0.1` ではなく `localhost` と書く
- **確認と拒否**（判定は実行前のフック `scripts/guard-playwright.ts`。拒否と、必ず確認する操作は `.claude/settings.json` にも書いてある）
  - 確認なしで実行する：`localhost` の画面を開く（`browser_navigate`、`browser_tabs`）、開いた画面の中の操作（クリック、入力、キー入力、マウスを重ねる、プルダウンの選択、ダイアログの応答、待つ、戻る、画面の大きさの変更）、画面の読み取り、スクリーンショット、コンソールと通信の読み取り
  - 実行のたびに人に確認が出る：`localhost` 以外の URL を開く、`browser_evaluate`、`browser_file_upload`、`browser_drop`、保存先が `.playwright-mcp/` の外になりうるファイル名を渡す、上に挙げていない操作（ドラッグ、ブラウザを閉じる など）
  - 拒否される：`browser_run_code_unsafe`
  - ローカルの D1 のデータは、画面の操作で確認なしに登録・削除される。残したいデータがあるときは、先に頼む人に伝える
  - 調べるのは、開くときに渡す URL だけ。リンクのクリックやリダイレクトで外部のサイトに移る場合は止められない
- **スクリーンショットの保存先**：名前を付けないときは `.playwright-mcp/` に保存される（git の管理外）。名前を付けるときは `.playwright-mcp/` の下を指定する。`filename` は `.playwright-mcp/` を基準に解決されるので、`styleguide.png` のようにファイル名だけを渡す（絶対パスや `..` を書かない）
- **Edge での確認は手作業で行う。** コンテナには Chromium だけが入っている（対応環境は Chrome・Edge）
- 使えないとき（`/mcp` で接続されていない、ブラウザが起動しない）は、コンテナを作り直す必要があるかもしれない。手順は `README.md`「Playwright MCP を使うための作り直し」

## 運用のコマンド（`.claude/commands/`）

ルールは `AGENTS.md` の「開発の進め方」、流れは `docs/operation-rules.md`。

| コマンド | やること |
|---|---|
| `/refine-issue <番号>` | 粗いイシューに質問し、要件と未決事項を本文に反映する。反映の前に、サブエージェントに 5 観点で案をレビューさせて直しておく。設計のアイデアはコメントに残す |
| `/review-issue <番号>` | 仕様レビューの 5 観点で、重さ（重要／軽微）付きの指摘をコメントする（確認を取らずに投稿し、要点を報告する）。承認の前に 1 回使う |
| `/split-issue <親番号>` | 分割プランを作り、サブイシューを作成する（「承認:仕様」が必要） |
| `/start-sub <番号>` | 統合ブランチから worktree を作り（なければ確認してから作る）、実装プランをコメントする |
| `/pr` | プランの承認・承認:仕様・要判断を確かめ、品質チェック（`/simplify`、`/code-review` high。`/pr skip-review <理由>` で飛ばせる）と、経緯を知らないサブエージェントによる AC の検証をしてから、テスト・対応表を確かめ、テンプレートに従って PR を作り（ドラフトのまま）、サブイシューを「作業:レビュー待ち」にする。満たさなければ作らずに理由を報告する |
| `/handoff` | 引き継ぎメモを書き、「引き継ぎ」を付ける |
| `/status <親番号>` | サブイシューごとの状態、着手できるもの、判断待ちを報告する（読むだけ） |

- worktree で作業するときは、そのフォルダ（`/app/.claude/worktrees/<親番号>-<サブ番号>`）を VS Code で開き、そこで Claude Code を動かす（コンテナのターミナルで `cd` してから `claude` を起動してもよい）。メインの作業ディレクトリのセッションから、worktree のファイルを編集しない
