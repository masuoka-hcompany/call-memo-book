// イシュー・PR・コメントの本文を読み取る（GitHub Actions の自動化で使う）。
// 本文は信頼できない入力なので、ここでは文字列として読むだけにする（コマンドとして実行しない）。
// GitHub にもファイルにも触らない。テストは test/scripts/automation/parse.test.ts。

// ラベルの名前（scripts/create-labels.sh と同じ）
export const LABEL = {
  APPROVED_SPEC: "承認:仕様",
  APPROVED_SPLIT: "承認:分割",
  ACCEPTANCE: "ステータス:受け入れ検証中",
  DEVELOPING: "ステータス:開発中",
  NEEDS_DECISION: "要判断",
  WAITING_DEPS: "作業:依存待ち",
  READY: "作業:着手可",
  PLAN_REVIEW: "作業:プラン確認中",
  WAITING_IMPL: "作業:実装待ち",
  IMPLEMENTING: "作業:実装中",
  REVIEW: "作業:レビュー待ち",
} as const;

// 人間だけが付けるラベル（docs/operation-rules.md の「ステータスとラベル」）
export const HUMAN_ONLY_LABELS: readonly string[] = [LABEL.APPROVED_SPEC, LABEL.APPROVED_SPLIT, LABEL.ACCEPTANCE];

// 承認の無効化で見る節（見出しの文字）
export const SECTION = {
  ACCEPTANCE_CRITERIA: "受け入れ条件",
  OUT_OF_SCOPE: "対象外",
} as const;

export function isWorkLabel(name: string): boolean {
  return name.startsWith("作業:");
}

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/**
 * 本文から、見出しの文字が name で始まる節（## か ###）の中身を取り出す。
 * 節は、同じかそれより上のレベルの見出しの手前まで。コードブロックの中の「#」は見出しとして扱わない。
 * 比べやすいように、行末の空白と前後の空行を除く。同じ見出しが複数あるときは、つなげて返す。
 * 見つからないときは null。
 */
export function extractSection(body: string | null | undefined, name: string): string | null {
  const lines = normalizeNewlines(body ?? "").split("\n");
  const parts: string[] = [];
  let found = false;
  let current: { level: number; lines: string[] } | null = null;
  let inFence = false;

  const flush = () => {
    if (current) parts.push(current.lines.join("\n").trim());
    current = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const heading = inFence ? null : /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading?.[1] && heading[2] !== undefined) {
      const level = heading[1].length;
      if (current && level <= current.level) flush();
      if (!current && (level === 2 || level === 3) && heading[2].startsWith(name)) {
        found = true;
        current = { level, lines: [] };
        continue;
      }
    }
    if (current) current.lines.push(line);
  }
  flush();
  return found ? parts.join("\n\n") : null;
}

/**
 * 編集の前後で中身が変わった節の名前を返す。見出しが見つからないときは「変更あり」として扱う
 * （docs/operation-rules.md の「変更が起きたときのルール」）。
 */
export function changedSections(
  before: string | null | undefined,
  after: string | null | undefined,
  names: readonly string[],
): string[] {
  return names.filter((name) => {
    const b = extractSection(before, name);
    const a = extractSection(after, name);
    return b === null || a === null || b !== a;
  });
}

// サブイシューの「親: #123」。なければ null
export function parseParent(body: string | null | undefined): number | null {
  const m = /^[ \t]*親[ \t]*[:：][ \t]*#(\d+)/m.exec(normalizeNewlines(body ?? ""));
  return m?.[1] ? Number(m[1]) : null;
}

/**
 * サブイシューの「依存: #124, #125」「依存: なし」。
 * なしは []。行がない、または番号もなしも書かれていないときは null（書き方の誤り）。
 */
export function parseDependencies(body: string | null | undefined): number[] | null {
  const m = /^[ \t]*依存[ \t]*[:：][ \t]*(.*)$/m.exec(normalizeNewlines(body ?? ""));
  if (!m) return null;
  const value = (m[1] ?? "").trim();
  if (value.startsWith("なし")) return [];
  const numbers = [...value.matchAll(/#(\d+)/g)].map((x) => Number(x[1]));
  return numbers.length > 0 ? [...new Set(numbers)] : null;
}

// PR 本文の「Closes #125」など（GitHub がイシューを閉じるときと同じキーワード）
export function parseClosingIssues(body: string | null | undefined): number[] {
  const re = /(?:^|[^\w/])(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)[ \t]*:?[ \t]+#(\d+)\b/gi;
  return [...new Set([...normalizeNewlines(body ?? "").matchAll(re)].map((m) => Number(m[1])))];
}

// 実装プランのコメント「## 実装プラン(v2)」の版。実装プランでなければ null
export function parsePlanVersion(body: string | null | undefined): number | null {
  const m = /^\s*##[ \t]*実装プラン[ \t]*[(（][ \t]*v(\d+)[ \t]*[)）]/.exec(normalizeNewlines(body ?? ""));
  return m?.[1] ? Number(m[1]) : null;
}

/**
 * 実装プランへの承認の返信「v2 承認」の版。承認の返信でなければ null。
 * 引用（「>」で始まる行）の中は見ない（GitHub の「Quote reply」は、引用のあとに返信を書くため）。
 */
export function parseApprovalVersion(body: string | null | undefined): number | null {
  const m = /^[ \t]*v(\d+)[ \t]*承認/m.exec(normalizeNewlines(body ?? ""));
  return m?.[1] ? Number(m[1]) : null;
}

export type AcceptanceResult = { passed: string[]; failed: string[] };

/**
 * 受け入れ検証の結果のコメント（「## 受け入れ検証の結果」で始まり、「AC-n: 合格／不合格」を 1 行ずつ書く）。
 * 結果のコメントでなければ null。
 */
export function parseAcceptanceResult(body: string | null | undefined): AcceptanceResult | null {
  const text = normalizeNewlines(body ?? "");
  if (!/^\s*##[ \t]*受け入れ検証の結果/.test(text)) return null;
  const passed: string[] = [];
  const failed: string[] = [];
  for (const m of text.matchAll(/^[ \t]*(?:[-*][ \t]+)?(AC-\d+)[ \t]*[:：][ \t]*(不合格|合格)/gm)) {
    if (m[2] === "不合格") failed.push(m[1] as string);
    else passed.push(m[1] as string);
  }
  return { passed, failed };
}

// コメントに書く文字列のうち、メンションになる「@」を無効にする（イシューのタイトルなどをそのまま載せるため）
export function neutralizeMentions(text: string): string {
  return text.replace(/@/g, "@​");
}
