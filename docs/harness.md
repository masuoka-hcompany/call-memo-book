# ハーネスの方針

AI エージェントと人間が、同じ手順で安全に開発するための土台（ハーネス）の方針。
範囲は、AI 設定（ルールファイル）、テスト、型チェック、Lint、Format、マイグレーションの適用。

- 決めた日：2026-11-24（益岡）。Claude と ChatGPT に別々に検討させ、結果を突き合わせて決めた
- エージェントが守るルールそのものは `AGENTS.md`。このファイルは、なぜそうしたかと、これからの予定を書く

## 1. 方針

道具は増やさず、「コンテナの中で実行」「ルールは `AGENTS.md` に 1 つ」「DB は素の SQL のまま」を軸にする。

| 論点 | 方針 | 理由・補足 |
|---|---|---|
| コマンドを実行する場所 | 開発用コンテナの中で実行する。コンテナの外のエージェントは `scripts/in-container.sh` を通す | `node_modules`・workerd・ローカルの D1 はコンテナの中にしかない。実行する場所を 1 つにすると、手元と CI の結果がずれにくい。入口は `npm run check` の 1 つ |
| ルールファイル | `AGENTS.md` を正にする。`CLAUDE.md` は `@AGENTS.md` の読み込みと、Claude Code だけの注意 | エージェントごとに書くと、同じルールが食い違う。`.github/copilot-instructions.md` は、Copilot が `AGENTS.md` を読まないと分かったときだけ作る |
| 仕組みで守る範囲 | Claude Code の権限設定（`.claude/settings.json` の deny）と、テスト・CI で守る | 勉強会の手順（各自がコンテナの中で `npm run setup`・`npm run deploy` を実行する）は変えないので、Cloudflare のトークンはコンテナに残る。**deny は事故を減らす補助**で、Claude Code 以外には効かず、`sh -c` で包んだコマンドにも効かない |
| 型の生成 | `worker-configuration.d.ts` は追跡し、CI で `wrangler types --check` をかける。型チェックでは作り直さない | 以前は `npm run typecheck` が毎回作り直し、手元の `.dev.vars` の中身で生成結果が変わっていた。`wrangler.jsonc` の `"secrets": { "required": [] }` で、`.dev.vars` の影響をなくした |
| Lint／Format | Biome だけを続ける。コミット前のフックは入れず、Claude Code の編集後のフックと CI で守る | コミット前のフックは、`node_modules` のないホスト側で動かない。SQL・Markdown の整形ツールは入れない |
| DB へのアクセス | 素の SQL ＋手書きの型。ORM（Drizzle・Prisma）は入れない。次点は Kysely（クエリだけ） | 型は `src/repo/schema.ts` の 1 か所に書き、DB と合っていることをテストで確かめる（`test/db/schema.test.ts`）。repo の関数は、テスト用の D1 で実際に動かしてテストする。`docs/db/queries.md` に SQL がそろっている。このスキーマ（`COLLATE NOCASE`、式を使う CHECK、降順の部分インデックス）は、ORM のマイグレーション生成では表しきれず、生成物を手で直すことになる |
| マイグレーション | 適用は `wrangler d1 migrations apply` のまま。書き換えと番号の重なりを CI で見つける | 決まりは `docs/migrations.md`。リモートに当てたものは書き換えない。どこまで当てたかは `migrations/APPLIED`（いまは `0001`）。`0002` は、当てる前に DB アクセスの試作でスキーマを固める |
| フロントのビルド | Tailwind ＋ daisyUI だけを CLI でビルドする（`npm run css:build`。wrangler の `build` から呼ぶので、開発サーバーでもデプロイでも先に動く）。JS はバンドルしない。クライアントの動きは Alpine.js（予定） | `@tailwindcss/browser`（ブラウザ上で CSS を作る方式）は本番向けではない。hono/jsx/dom はクライアント用のバンドルが要るので使わない |
| E2E | Playwright で主要な流れを数本。htmx・Alpine を使う最初の画面のあとに入れる（予定） | いまのテストは HTML の文字列までしか見られない。認証は、すでにあるローカル用の分岐（`ENVIRONMENT=local` かつ localhost）を使う |
| 画面の確認（Playwright MCP） | E2E とは別のもの。開発用コンテナの Claude Code が開発サーバー（`localhost`）の画面を開いて操作し、受け入れ条件を確かめる。テストとしては残さず、CI でも動かさない。`@playwright/mcp` の版は `package.json` で固定し、Chromium はその Playwright に合う版をコンテナを作るときに入れる | ブラウザで押してみないと確かめられない受け入れ条件を、作者の手作業にしないため（#47）。E2E と Playwright の版をそろえるかは、E2E を入れるときに決める（`@playwright/mcp` 0.0.87 は Playwright の alpha 版に依存している）。Edge での確認は手作業のまま |
| 開発の運用 | イシューから始める（`docs/operation-rules.md`）。手順は `.claude/commands/` のコマンド、テンプレートは `.github/` | 2026-12-07 に土台を入れた。GitHub Actions による自動化（PR #14）と、手元のフック（人間だけが行う gh の操作を止める）を足した |
| 並行開発（worktree） | `scripts/worktree-new.sh` で `.claude/worktrees/` に作る。開発用コンテナの中だけで作る・使う・消す | `claude -w` はブランチ名を指定できず、`feat/<親>-<サブ>` の決まりを守れない。git は worktree の場所を絶対パスで記録するので、ホストとコンテナで混ぜると壊れる（コンテナの git 2.39 には相対パスで記録する設定がない）。依存パッケージは worktree ごとに `npm ci`、`.worktreeinclude` は `.dev.vars` だけ（`.env` はコンテナの環境変数として読み込み済み） |
| モック | 捨てる。Worker 名は変えず、本実装のデプロイでモックを上書きする | モック（`mock/step1`）の共通のルール・domain・テストは、必要なものだけ本実装に移す |

## 2. 仕組みで守っているもの

| 守ること | 仕組み | 置き場所 |
|---|---|---|
| Lint・型・テストが通ること | `npm run check`、PR の CI | `package.json`、`.github/workflows/ci.yml` |
| 生成した型が `wrangler.jsonc` と合っていること | `npm run types:check`（CI と `npm run check` で実行） | 同上 |
| リモートに当てたマイグレーションを書き換えないこと、番号が重ならないこと | `npm run migrations:check`（CI と `npm run check` で実行） | `scripts/check-migrations.ts`、`scripts/migrations-rules.ts` |
| `migrations/APPLIED` を人間だけが更新すること | Claude Code の deny（`Edit`）。ほかは `AGENTS.md` のルールと、PR のレビュー | `.claude/settings.json` |
| メインの作業ディレクトリの検査に worktree を含めないこと | `.gitignore`（Biome が読む）、`biome.json`、`vitest.config.ts` の exclude、`.vscode/settings.json`（検索と監視）。型チェックは tsconfig の include の外 | 同左 |
| 承認の無効化・人間のみのラベル・サブイシューの後片付け | GitHub Actions（`GITHUB_TOKEN` だけ。権限はワークフローごとに最小。本文は信頼できない入力として TypeScript で読み、シェルに埋め込まない）。判定の処理は単体テストで確かめる | `.github/workflows/`、`scripts/automation/`、`test/scripts/automation/` |
| 人間だけが行う gh の操作をしない（人間のみのラベル、「/claude」・「vN 承認」のコメント、マージ、ドラフトを外す） | Claude Code の実行前のフック（コマンドを調べて止める。判定は単体テストで確かめる）と、gh の deny。歯止めであって、守りの境界ではない（`curl` で API を直接呼ぶ書き方などは見ない） | `.claude/settings.json`、`scripts/guard-gh.ts`、`scripts/gh-guard-rules.ts`、`test/scripts/gh-guard-rules.test.ts` |
| Playwright MCP で、`localhost` 以外を開く・コードを実行する・ファイルを渡す操作を、確認なしでしない | Claude Code の実行前のフック（操作の名前と URL・ファイル名を見て、許可・確認・拒否を決める。判定は単体テストで確かめる）と、MCP の deny・ask。挙げていない操作では人に確認を出す。歯止めであって、守りの境界ではない（リンクのクリックやリダイレクトで外部に移る場合は止められない）。Chromium のサンドボックスは、コンテナで必要な機能が許可されていないので無効にしている | `.claude/settings.json`、`.mcp.json`、`scripts/guard-playwright.ts`、`scripts/playwright-guard-rules.ts`、`test/scripts/playwright-guard-rules.test.ts` |
| 行の型（`src/repo/schema.ts`）が DB と合っていること | 列の名前・順番・型・NULL を許すか・区分の値を、マイグレーションを当てた DB と突き合わせるテスト | `test/db/schema.test.ts` |
| DB の制約が、決まりに合わない値を弾くこと | 制約ごとのテスト（日時の形、文字数、電話番号、取次メモの決まり、外部キー） | `test/db/constraints.test.ts` |
| 設計が前提にしている D1 の動き | `batch` の取り消し、取次可否の UPSERT と「未設定」に戻す DELETE、一覧の実行計画（部分インデックスを使い、並べ替えをしない） | `test/db/d1.test.ts` |
| 整形と Lint の自動修正 | Claude Code の編集後のフック（コンテナの中で動かしているときだけ） | `.claude/settings.json`、`scripts/format-edited.ts` |
| デプロイ・リモートの操作をしない | Claude Code の deny。ほかのエージェントは `AGENTS.md` のルールだけ | `.claude/settings.json` |
| `.env`・`.dev.vars` を読まない | Claude Code の deny（`Read`）。シェルの `cat` などには効かない | 同上 |
| Access の認証を外さない | `test/access.test.ts`（署名・aud・iss・期限切れ・設定なしでの拒否 など）、`test/items.test.ts`（Worker 全体での拒否） | `test/` |

## 3. これからの予定

1 回に 1 つのテーマで PR を出す。

| PR | 中身 | 状態 |
|---|---|---|
| ① main の後始末 | `ACCESS_AUD` を、作り直した Access アプリの値に更新 | マージ済み |
| ② AI 設定と実行の入口 | `npm run check`、`scripts/in-container.sh`、型の生成の整理、`AGENTS.md`・`CLAUDE.md`・`.claude/settings.json`、Dev Container への Claude Code の追加、このファイル | PR #5 |
| ③ マイグレーションの検査 | 書き換え・番号の重なりを見つけるスクリプト、適用済みの境界（`migrations/APPLIED`）、`docs/migrations.md`（列を消す変更は 2 段階、シードの分け方） | PR #6 |
| ④ DB アクセスの試作 | 行の型（`src/repo/schema.ts`）、会社・担当者・利用者の repo、DB の列と型を突き合わせるテスト、制約と D1 の動きのテスト。`0002` は直さずに済んだ | PR #7（main に入っていなかったので、`0002` の変更（PR #33）に合わせて入れ直した） |
| ④′ 画面の土台 | CSS のビルド、共通レイアウト、入力欄・確認ダイアログなどの部品をモックから移す。htmx・Alpine は含まない | この PR |
| ⑤ 開発運用の土台 | ラベル作成スクリプト、イシュー・PR のテンプレート、運用のコマンド、worktree の整備 | PR #9 |
| ⑥ 開発運用の自動化 | GitHub Actions（サブイシューの自動クローズと依存の解消、人間のみのラベルの見張り、承認の無効化、状況報告、指標） | PR #14 |
| ⑥′ 実装プランの承認のラベル | 「vN 承認」の返信で、GitHub Actions が「作業:プラン確認中」を「作業:実装待ち」に付け替える | この PR |
| ⑦ 手元の守り | PreToolUse フック（人間のみのラベル、「/claude」のコメント）、gh の権限、`.claude/loop.md`、`/goal` の例（`docs/goal.md`） | PR #17 |
| ⑦′ `claude` コマンド | Dev Container に Claude Code の CLI を入れる（拡張機能と同じ版に固定、自動更新しない。ログインは拡張機能と共有） | PR #18 |
| ⑧ 文章の推敲 | yomiyasu（`.claude/skills/yomiyasu`、`skills-lock.json`）を Claude Code 用に入れ、イシュー・PR・`docs/` の文章を推敲させる（`CLAUDE.md`）。チェックのスクリプト用に、Dev Container に python3 を入れる | この PR |
| ⑨ 画面の確認（Playwright MCP） | 開発用コンテナで Playwright MCP を使えるようにする（`.mcp.json`、Chromium とそのライブラリ、操作ごとの許可・確認・拒否のフック、`CLAUDE.md` の使い方） | PR #49 |

④ のあと、人間が `0002` をリモートに当てる。そのあとは画面の実装と一緒に進める：CSS のビルド → htmx・Alpine と最初の画面 → E2E → `src/domain/` のカバレッジ、依存の更新（Dependabot）。

## 4. 入れる前に確かめること

- [ ] `0001` がリモートに当たっているか（人間が `wrangler d1 migrations list --remote` で確かめる）
- [ ] Claude Code の deny のパターンが効くか（`/permissions` で確かめる）
- [ ] Dev Container の中で Claude Code の拡張機能が動き、作り直してもログインが残るか
- [ ] Copilot が `AGENTS.md` を読むか（`AGENTS.md` にだけ書いた決まりを質問して確かめる）
- [x] Claude Code（2.1.337）で `.worktreeinclude` と `worktree.baseRef: "head"` が効くか → 効く（2026-12-07 に `claude -w` で確認）。今のブランチから分かれ、`.dev.vars` もコピーされる。ただしブランチ名は `worktree-<名前>` になるので、運用では `scripts/worktree-new.sh` を使う
- [x] worktree の開発サーバーを同時に動かせるか → HTTP のポートだけでなく、デバッガのポート（既定 9229）も分けないと、2 つ目が起動しない（2026-12-07 に確認）。`npm run dev` は `PORT`・`INSPECTOR_PORT` で変えられる
- [x] `"secrets": { "required": [] }` を入れても、ローカルの認証のスキップと `DEV_USER_EMAIL` が動くか → `DEV_USER_EMAIL` を `vars` に宣言すれば動く（2026-11-24 に確認）
- [x] DB（`0002` を当てる前）：`batch` の 2 つ目の文が失敗したとき 1 つ目も戻るか、UPSERT で `created_at` が変わらないか、一覧が部分インデックスを使うか（`EXPLAIN QUERY PLAN`）、CHECK 違反のときのエラーの形 → すべて設計どおり。テストにして残した（`test/db/`。2026-11-24 に確認。ローカルの D1 での結果で、リモートでは確かめていない）
  - CHECK 違反のエラーは `CHECK constraint failed: …`、外部キーは `FOREIGN KEY constraint failed`、一意は `UNIQUE constraint failed: users.email` の形のメッセージで、例外として投げられる
- [ ] daisyUI をビルドに変えても、`app.css` の上書きが優先されるか → ビルドした CSS では、daisyUI と Tailwind の規則はすべて `@layer` の中、`app.css` の規則は外に出る（2026-12-16 に確認）。ブラウザでの見た目はまだ確かめていない
- [ ] htmx は 2 か 4 か：最初の画面で、GET・POST・入力エラーの表示・Alpine との併用を試す

## 5. 後回しにしたこと

- **テーブルの作り直しの手順と、その検査**：最初の作り直しが必要になったときに決める。SQLite は CHECK 制約を `ALTER` で変えられず、D1 では `PRAGMA foreign_keys = OFF` が効かない（`PRAGMA defer_foreign_keys = on` を使う）。本番に当てる前に、データを入れたローカルの D1 でリハーサルをする
- **`docs/design.md` の禁止クラスの機械チェック**：画面が数枚できてから
- **JWKS の取得の失敗と、鍵の入れ替えのテスト**
- **取次メモの二重登録の防止**（保存ボタンの連打）：htmx を入れる画面で決める
- **バックアップと復元の手順**（D1 の Time Travel）：仕様書でも未定。利用が始まる前に決める
- **Kysely**：動的な検索条件が増えたとき、または型の直し忘れがテストでたびたび見つかるときに検討する
