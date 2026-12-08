// 手元のフック（scripts/guard-gh.ts）の判定。GitHub にもファイルにも触らない（単体テスト：test/scripts/gh-guard-rules.test.ts）。
//
// Claude Code の操作は GitHub では人の名義になるので、GitHub Actions では見分けられない。
// そのため、Claude が実行する Bash のコマンドを、実行の前にここで調べて止める（docs/operation-rules.md「手元で強制するもの」）。
// 止めるもの：
// - 人間のみのラベル（承認:仕様・承認:分割・ステータス:受け入れ検証中）を付ける gh コマンド
// - 「/claude」で始まる行や、「vN 承認」の行を含むコメント・レビューの投稿
// - 末尾に Claude が書いた目印（CLAUDE_MARKER）のないコメント・レビューの投稿
// - PR のマージ（gh pr merge など）と、ドラフトを外すこと（gh pr ready）
//
// 歯止めであって、守りの境界ではない。迷う書き方は、止める側に倒す（止められたら人間に頼む）。

export const HUMAN_ONLY_LABELS = ["承認:仕様", "承認:分割", "ステータス:受け入れ検証中"] as const;

// fixable：Claude が自分で直してよいもの（目印の付け忘れなど）。止めたときの案内を変える
export type Verdict = { block: false } | { block: true; reason: string; fixable?: true };

/** コマンドに出てくる gh の呼び出し 1 つぶん（gh から、その行の区切り記号までの単語） */
export type GhCall = { group: string; sub: string; args: string[]; text: string };

const OK: Verdict = { block: false };

/** 1 行ぶんの文字列を、引用符を考えて単語に分ける。区切り記号（; | & と改行）で止まる */
export function splitWords(text: string): { words: string[]; rest: string } {
  const words: string[] = [];
  let current = "";
  let has = false;
  let quote: '"' | "'" | null = null;
  let i = 0;
  for (; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === "\\" && quote === '"' && i + 1 < text.length) current += text[++i];
      else current += c;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      has = true;
    } else if (c === "\\" && i + 1 < text.length) {
      current += text[++i];
      has = true;
    } else if (c === " " || c === "\t") {
      if (has) words.push(current);
      current = "";
      has = false;
    } else if (c === ";" || c === "|" || c === "&" || c === "\n") {
      break;
    } else {
      current += c;
      has = true;
    }
  }
  if (has) words.push(current);
  return { words, rest: text.slice(i) };
}

/** gh のグローバルな指定（-R owner/repo など）を飛ばしてから、サブコマンドを読む */
export function findGhCalls(command: string): GhCall[] {
  const calls: GhCall[] = [];
  const re = /(?:^|[\s;&|("'`/=])gh(?=\s)/g;
  for (const m of command.matchAll(re)) {
    const start = (m.index ?? 0) + m[0].length;
    const { words } = splitWords(command.slice(start));
    let i = 0;
    while (i < words.length && (words[i] ?? "").startsWith("-")) {
      i += (words[i] ?? "").includes("=") ? 1 : 2;
    }
    const group = words[i] ?? "";
    const sub = words[i + 1] ?? "";
    calls.push({ group, sub, args: words.slice(i + 1), text: command.slice(start) });
  }
  return calls;
}

/** 引数から、指定したフラグの値をすべて取る（--flag 値 と --flag=値 の両方） */
export function flagValues(args: string[], names: string[]): string[] {
  const values: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? "";
    for (const name of names) {
      if (a === name && i + 1 < args.length) values.push(args[i + 1] ?? "");
      else if (name.startsWith("--") && a.startsWith(`${name}=`)) values.push(a.slice(name.length + 1));
      else if (!name.startsWith("--") && a.startsWith(name) && a.length > name.length && a[name.length] !== "-")
        values.push(a.slice(name.length));
    }
  }
  return values;
}

function humanOnlyIn(text: string): string | undefined {
  return HUMAN_ONLY_LABELS.find((label) => text.includes(label));
}

/** gh api の呼び出しの、パス（最初のフラグでない引数）とメソッド */
function apiTarget(call: GhCall): { path: string; method: string } {
  const args = call.args;
  let path = "";
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? "";
    if (a.startsWith("-")) {
      if (!a.includes("=") && !/^--(paginate|silent|include|verbose|slurp)$/.test(a)) i++;
      continue;
    }
    path = a;
    break;
  }
  const method = (flagValues(args, ["-X", "--method"])[0] ?? "").toUpperCase();
  return { path, method };
}

/** 人間のみのラベルを付ける操作か */
export function checkLabels(call: GhCall): Verdict {
  if ((call.group === "issue" || call.group === "pr") && (call.sub === "edit" || call.sub === "create")) {
    const added = flagValues(call.args, ["--add-label", "--label", "-l"]).join(",");
    const label = humanOnlyIn(added);
    if (label) return { block: true, reason: `「${label}」は人間だけが付けるラベルです` };
  }
  if (call.group === "api") {
    const { path, method } = apiTarget(call);
    if (/addLabelsToLabelable/.test(call.text)) {
      return {
        block: true,
        reason: "GraphQL でラベルを付ける操作は止めています（人間のみのラベルを見分けられないため）",
      };
    }
    if (/\/labels\b/.test(path) && method !== "DELETE" && method !== "GET") {
      const label = humanOnlyIn(call.text);
      if (label) return { block: true, reason: `「${label}」は人間だけが付けるラベルです` };
    }
  }
  return OK;
}

/** PR のマージと、ドラフトを外す操作か */
export function checkMerge(call: GhCall): Verdict {
  if (call.group === "pr" && call.sub === "merge") return { block: true, reason: "PR のマージは人間が行います" };
  if (call.group === "pr" && call.sub === "ready") return { block: true, reason: "ドラフトを外すのは PR の作者です" };
  if (call.group === "api") {
    const { path } = apiTarget(call);
    if (/\/pulls\/[^/]+\/merge\b/.test(path)) return { block: true, reason: "PR のマージは人間が行います" };
    if (/mergePullRequest|enablePullRequestAutoMerge|markPullRequestReadyForReview/.test(call.text)) {
      return { block: true, reason: "PR のマージとドラフトを外す操作は人間が行います" };
    }
  }
  return OK;
}

/** コメント・レビューを投稿する gh の呼び出しか */
export function isCommentCall(call: GhCall): boolean {
  if ((call.group === "issue" || call.group === "pr") && call.sub === "comment") return true;
  if (call.group === "pr" && call.sub === "review") return true;
  if (call.group === "api") {
    const { path, method } = apiTarget(call);
    if (/\/(comments|reviews)\b/.test(path) && method !== "GET" && method !== "DELETE") return true;
    if (/add(Comment|PullRequestReview|PullRequestReviewComment|DiscussionComment)\b/.test(call.text)) return true;
  }
  return false;
}

/** コメントの本文として読むファイル（--body-file、-F body=@file、--input） */
export function bodyFiles(call: GhCall): string[] {
  const files = flagValues(call.args, ["--body-file", "-F", "--input"])
    .map((v) => (v.startsWith("body=@") ? v.slice("body=@".length) : v.startsWith("body=") ? "" : v))
    .filter((v) => v !== "" && v !== "-" && !/^[\w[\]]+=/.test(v));
  return files;
}

/** コマンドに直接書かれた本文（--body、-b、-f body=、-F body=） */
export function inlineBodies(call: GhCall): string[] {
  const values = flagValues(call.args, ["--body", "-b"]);
  for (const v of flagValues(call.args, ["-f", "--raw-field", "-F", "--field"])) {
    if (v.startsWith("body=") && !v.startsWith("body=@")) values.push(v.slice("body=".length));
  }
  return values;
}

/** コマンドの中で、リダイレクト（> file、>> file）で書き出しているファイルか */
export function writtenInCommand(command: string, file: string): boolean {
  for (const m of command.matchAll(/>>?\s*(["']?)([^\s"';|&]+)\1/g)) {
    if (m[2] === file) return true;
  }
  return false;
}

const CLAUDE_LINE = /^\s*\/claude\b/im;
const APPROVAL_LINE = /^\s*v\d+\s*承認/im;

// コマンドの文字列で、本文の行の頭になりうる所（行頭、空白・引用符の直後、\n・\t と書いた所の直後）。
// printf '...\n/claude ...' > f のように、同じコマンドで書き出す本文や、--body "$(printf ...)" の本文は、
// ファイルとしても --body の値としても読めないので、コマンドの文字列で調べる。
// /tmp/claude-1000/ のようなパスは「/claude」で始まる語ではないので、止めない。
const CLAUDE_IN_COMMAND = /(?:^|[\s'"]|\\[nt])\/claude(?=$|[\s'"]|\\[nt])/m;
const APPROVAL_IN_COMMAND = /(?:^|['"]|\\[nt])\s*v\d+\s*承認/m;

const CLAUDE_REASON = "「/claude」で始まるコメントは書きません（指示の目印なので、自分のコメントに反応してしまう）";
const APPROVAL_REASON = "「vN 承認」は実装プランの承認で、人間が書きます";

/** 本文に、止める行があるか */
export function checkBody(body: string): Verdict {
  if (CLAUDE_LINE.test(body)) return { block: true, reason: CLAUDE_REASON };
  if (APPROVAL_LINE.test(body)) return { block: true, reason: APPROVAL_REASON };
  return OK;
}

/** コメントを投稿するコマンドの文字列に、本文の行の頭として「/claude」や「vN 承認」を書いていないか */
export function checkCommandText(command: string): Verdict {
  if (CLAUDE_IN_COMMAND.test(command)) return { block: true, reason: CLAUDE_REASON };
  if (APPROVAL_IN_COMMAND.test(command)) return { block: true, reason: APPROVAL_REASON };
  return OK;
}

/** Claude が書いたコメントの目印。PR の本文の末尾に付けている行と同じ（AGENTS.md「記録」） */
export const CLAUDE_MARKER = "🤖 Generated with [Claude Code](https://claude.com/claude-code)";
// 絵文字は書き方が揺れることがあるので、見つけるときは絵文字を除いた部分で比べる
const MARKER_CORE = "Generated with [Claude Code](https://claude.com/claude-code)";
const MARKER_REASON = `コメントの末尾に、Claude が書いた目印の行「${CLAUDE_MARKER}」を付けてください（GitHub では人の名義になるので、人のコメントと見分けるため）`;

export function hasMarker(text: string): boolean {
  return text.includes(MARKER_CORE);
}

/** 目印が要る投稿か。本文のない操作（本文なしのレビューの承認、最後のコメントの削除）には要らない */
export function needsMarker(call: GhCall): boolean {
  if (call.group === "pr" && call.sub === "review") {
    return flagValues(call.args, ["--body", "-b", "--body-file", "-F"]).length > 0;
  }
  if (
    (call.group === "issue" || call.group === "pr") &&
    call.sub === "comment" &&
    call.args.includes("--delete-last")
  ) {
    return false;
  }
  return true;
}

/**
 * Bash のコマンド全体を調べる。readFile は、本文のファイルを読む関数（読めなければ undefined を返す）
 * 本文がヒアドキュメントや printf で同じコマンドの中で書かれることもあるので、コメントの投稿では、
 * コマンドの文字列そのものも調べる（checkCommandText と、本文としての checkBody）。
 */
export function checkCommand(command: string, readFile: (path: string) => string | undefined): Verdict {
  for (const call of findGhCalls(command)) {
    for (const verdict of [checkLabels(call), checkMerge(call)]) {
      if (verdict.block) return verdict;
    }
    if (!isCommentCall(call)) continue;
    const fromText = checkCommandText(command);
    if (fromText.block) return fromText;
    const bodies = [...inlineBodies(call), command];
    for (const file of bodyFiles(call)) {
      const content = readFile(file);
      if (content !== undefined) {
        bodies.push(content);
        continue;
      }
      // 同じコマンドの中で書き出すファイル（cat > file <<EOF ...）は、まだない。本文はコマンドの文字列として調べている
      if (writtenInCommand(command, file)) continue;
      return { block: true, reason: `本文のファイル（${file}）を読めないので、中身を確かめられません` };
    }
    for (const body of bodies) {
      const verdict = checkBody(body);
      if (verdict.block) return verdict;
    }
    // bodies にはコマンドの文字列も入っているので、同じコマンドの中で書き出す本文の目印もここで見つかる
    if (needsMarker(call) && !bodies.some(hasMarker)) return { block: true, reason: MARKER_REASON, fixable: true };
  }
  return OK;
}
