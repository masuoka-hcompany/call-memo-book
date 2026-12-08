import { describe, expect, it } from "vitest";
import { CLAUDE_MARKER, checkBody, checkCommand, findGhCalls, splitWords } from "../../scripts/gh-guard-rules";

/** Claude が書いた目印の行 */
const M = `\n\n${CLAUDE_MARKER}\n`;

const noFiles = () => undefined;
const files =
  (map: Record<string, string>) =>
  (path: string): string | undefined =>
    map[path];

function blocked(command: string, readFile: (path: string) => string | undefined = noFiles): boolean {
  return checkCommand(command, readFile).block;
}

describe("splitWords / findGhCalls", () => {
  it("引用符をまとめ、区切り記号で止まる", () => {
    expect(splitWords(`a "b c" 'd e' f\\ g; h`).words).toEqual(["a", "b c", "d e", "f g"]);
  });

  it("-R などのグローバルな指定を飛ばしてサブコマンドを読む", () => {
    const call = findGhCalls("gh -R owner/repo issue edit 3 --add-label x")[0];
    expect([call?.group, call?.sub]).toEqual(["issue", "edit"]);
  });

  it("&& でつないだ 2 つ目の gh も見つける", () => {
    expect(findGhCalls("cd /app && gh pr view 1 && /usr/bin/gh pr merge 1").map((c) => c.sub)).toEqual([
      "view",
      "merge",
    ]);
  });

  it("gh で始まる別の単語は gh として扱わない", () => {
    expect(findGhCalls("ghq list; echo high")).toEqual([]);
  });
});

describe("人間のみのラベル", () => {
  it.each([
    `gh issue edit 3 --add-label "承認:仕様"`,
    `gh issue edit 3 --add-label=承認:分割`,
    `gh issue edit 3 --add-label "作業:着手可,ステータス:受け入れ検証中"`,
    `gh pr edit 3 --add-label 承認:仕様`,
    `gh issue create --title t --label 承認:仕様 --body-file b.md`,
    `gh issue create -t t -l 承認:分割`,
    `gh -R o/r issue edit 3 --add-label 承認:仕様`,
    `gh api repos/o/r/issues/3/labels -f "labels[]=承認:仕様"`,
    `gh api -X POST repos/o/r/issues/3/labels --input labels.json -f x=承認:分割`,
    `gh api graphql -f query='mutation{addLabelsToLabelable(input:{labelableId:"x",labelIds:["y"]}){clientMutationId}}'`,
  ])("止める：%s", (command) => {
    expect(blocked(command, files({ "b.md": "本文" }))).toBe(true);
  });

  it.each([
    `gh issue edit 3 --remove-label 承認:仕様`,
    `gh issue edit 3 --remove-label 作業:実装中 --add-label 作業:レビュー待ち`,
    `gh issue list --label 承認:仕様`,
    `gh api -X DELETE repos/o/r/issues/3/labels/承認:仕様`,
    `gh api repos/o/r/issues/3/labels`,
    `gh issue view 3 --json labels -q '.labels[] | select(.name=="承認:仕様")'`,
  ])("止めない：%s", (command) => {
    expect(blocked(command)).toBe(false);
  });
});

describe("PR のマージとドラフトを外す操作", () => {
  it.each([
    "gh pr merge 3 --squash",
    "gh -R o/r pr merge 3",
    "git push && gh pr merge --auto 3",
    "gh pr ready 3",
    "gh api -X PUT repos/o/r/pulls/3/merge",
    `gh api graphql -f query='mutation{mergePullRequest(input:{pullRequestId:"x"}){clientMutationId}}'`,
    `gh api graphql -f query='mutation{markPullRequestReadyForReview(input:{pullRequestId:"x"}){clientMutationId}}'`,
  ])("止める：%s", (command) => {
    expect(blocked(command)).toBe(true);
  });

  it.each(["gh pr view 3", "gh pr checks 3 --watch", "gh pr create --draft --base main --body-file b.md"])(
    "止めない：%s",
    (command) => {
      expect(blocked(command, files({ "b.md": "本文" }))).toBe(false);
    },
  );
});

describe("コメントの本文", () => {
  it.each([
    ["/claude で始まる", "/claude 直して"],
    ["前に空白があっても /claude で始まる行", "  /claude 直して"],
    ["2 行目が /claude", "了解です。\n/claude 続けて"],
    ["vN 承認", "v2 承認"],
    ["空白なしの vN承認", "v1承認"],
  ])("止める：%s", (_, body) => {
    expect(checkBody(body).block).toBe(true);
  });

  it.each([
    ["文中の /claude", "コメントの目印は「/claude」です"],
    ["実装プランの見出し", "## 実装プラン(v2)\n- 承認をお願いします"],
    ["/claudeX のような別の語", "/claudes"],
  ])("止めない：%s", (_, body) => {
    expect(checkBody(body).block).toBe(false);
  });

  it.each([
    `gh issue comment 3 --body "/claude 直して"`,
    `gh pr comment 3 -b 'v1 承認'`,
    `gh pr review 3 --comment --body "v3 承認"`,
    `gh api repos/o/r/issues/3/comments -f body="/claude やって"`,
  ])("コマンドに書いた本文を止める：%s", (command) => {
    expect(blocked(command)).toBe(true);
  });

  it("--body-file のファイルの中身を調べる", () => {
    const read = files({ "/tmp/x/b.md": "/claude 直して", "ok.md": `引き継ぎメモ${M}` });
    expect(blocked("gh issue comment 3 --body-file /tmp/x/b.md", read)).toBe(true);
    expect(blocked("gh issue comment 3 -F ok.md", read)).toBe(false);
    expect(blocked("gh api repos/o/r/issues/3/comments -F body=@/tmp/x/b.md", read)).toBe(true);
  });

  it("ヒアドキュメントで書いた本文も調べる", () => {
    const command = "cat > b.md <<'EOF'\nv1 承認\nEOF\ngh issue comment 3 --body-file b.md";
    expect(blocked(command)).toBe(true);
  });

  it("同じコマンドで書き出すファイルは、まだなくても止めない", () => {
    const command = `cat > /tmp/s/b.md <<'EOF'\n## 引き継ぎメモ\n- 完了:AC-1${M}EOF\ngh issue comment 3 --body-file /tmp/s/b.md`;
    expect(blocked(command)).toBe(false);
  });

  it.each([
    [
      "printf で書き出した本文",
      "printf '/claude 直して\\n' > /tmp/s/c.md && gh issue comment 3 --body-file /tmp/s/c.md",
    ],
    ["printf の 2 行目", `printf '了解です。\\n/claude 続けて' > c.md && gh pr comment 3 --body-file c.md`],
    ["echo で書き出した本文", `echo "v1 承認" > c.md && gh issue comment 3 --body-file c.md`],
    ["引用符なしの echo", "echo /claude 直して > c.md && gh issue comment 3 --body-file c.md"],
    ["--body に渡したコマンド置換", `gh issue comment 3 --body "$(printf 'メモ\\n/claude やって')"`],
  ])("同じコマンドの中で書いた本文も止める：%s", (_, command) => {
    expect(blocked(command)).toBe(true);
  });

  it.each([
    [
      "一時フォルダのパス（/tmp/claude-1000/）",
      `cat > /tmp/claude-1000/s/b.md <<'EOF'\n## 引き継ぎメモ${M}EOF\ngh issue comment 3 --body-file /tmp/claude-1000/s/b.md`,
    ],
    ["文中の「/claude」", `cat > b.md <<'EOF'\n目印は「/claude」です${M}EOF\ngh issue comment 3 --body-file b.md`],
    [
      "文中の vN 承認",
      `cat > b.md <<'EOF'\n- 実装プランの v2 承認を待っている${M}EOF\ngh issue comment 3 --body-file b.md`,
    ],
  ])("同じコマンドの中で書いた本文でも止めない：%s", (_, command) => {
    expect(blocked(command)).toBe(false);
  });

  it.each([
    ["--body-file のファイル", "gh issue comment 3 --body-file memo.md"],
    ["--body の値", `gh pr comment 3 --body "直しました"`],
    ["ヒアドキュメント", "cat > b.md <<'EOF'\n直しました\nEOF\ngh issue comment 3 --body-file b.md"],
    ["本文つきのレビュー", "gh pr review 3 --comment --body-file memo.md"],
    ["最後のコメントの書き換え", "gh issue comment 3 --edit-last --body-file memo.md"],
    ["gh api でのコメント", "gh api repos/o/r/issues/3/comments -F body=@memo.md"],
    ["gh api でのコメントの書き換え", "gh api -X PATCH repos/o/r/issues/comments/9 -F body=@memo.md"],
  ])("目印のないコメントを止める：%s", (_, command) => {
    expect(blocked(command, files({ "memo.md": "直しました\n" }))).toBe(true);
  });

  it.each([
    ["--body-file のファイル", "gh issue comment 3 --body-file memo.md"],
    ["--body の値", `gh pr comment 3 --body "直しました${M}"`],
    ["ヒアドキュメント", `cat > b.md <<'EOF'\n直しました${M}EOF\ngh issue comment 3 --body-file b.md`],
    ["gh api でのコメント", "gh api repos/o/r/issues/3/comments -F body=@memo.md"],
  ])("目印のあるコメントは止めない：%s", (_, command) => {
    expect(blocked(command, files({ "memo.md": `直しました${M}` }))).toBe(false);
  });

  it.each([
    ["本文なしのレビューの承認", "gh pr review 3 --approve"],
    ["最後のコメントの削除", "gh issue comment 3 --delete-last --yes"],
  ])("本文のない操作には目印を求めない：%s", (_, command) => {
    expect(blocked(command)).toBe(false);
  });

  it("目印の付け忘れは、Claude が自分で直してよいもの（fixable）として止める。ほかの理由は fixable にしない", () => {
    expect(checkCommand("gh issue comment 3 --body-file memo.md", files({ "memo.md": "直しました" }))).toMatchObject({
      block: true,
      fixable: true,
    });
    expect(checkCommand(`gh issue comment 3 --body "/claude やって${M}"`, noFiles)).not.toHaveProperty("fixable");
  });

  it("コメントでない gh の呼び出しには目印を求めない", () => {
    expect(blocked("gh issue list")).toBe(false);
    expect(blocked("gh pr create --draft --base main --body-file pr.md", files({ "pr.md": "本文" }))).toBe(false);
  });

  it("読めない本文のファイルは、中身を確かめられないので止める", () => {
    expect(blocked("gh issue comment 3 --body-file missing.md")).toBe(true);
  });

  it("コメントでない gh の呼び出しでは本文を調べない", () => {
    expect(blocked(`gh issue list --search "/claude"`)).toBe(false);
  });
});
