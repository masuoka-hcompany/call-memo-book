// 状況報告の本文を作る（docs/operation-rules.md の「状況報告」）。載せるのは事実だけ。
// GitHub には触らない。テストは test/scripts/automation/report.test.ts。

import { LABEL, neutralizeMentions, parseDependencies } from "./parse.ts";

export const STATUS_REPORT_MARKER = "<!-- status-report -->";
export const STATUS_SUMMARY_MARKER = "<!-- status-summary -->";

const DAY_MS = 24 * 60 * 60 * 1000;
// 止まっているかもしれないとみなす日数
export const STALE_DAYS = 5;

export type SubIssue = {
  number: number;
  title: string;
  state: "open" | "closed";
  labels: string[];
  body: string | null;
  updatedAt: string;
  // ラベルが（最後に）付いた日時。人の対応が必要なものの経過日数に使う
  labeledAt: Record<string, string>;
};

export type ParentIssue = {
  number: number;
  title: string;
  labels: string[];
  labeledAt: Record<string, string>;
};

export function daysSince(iso: string | undefined, now: Date): number | null {
  if (!iso) return null;
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS));
}

// 日本時間の「2026/12/08 08:00」
export function formatJst(date: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
}

function title(issue: { number: number; title: string }): string {
  return `#${issue.number} ${neutralizeMentions(issue.title)}`;
}

function withDays(label: string, labeledAt: Record<string, string>, now: Date): string {
  const days = daysSince(labeledAt[label], now);
  return days === null ? label : `${label}(${days}日)`;
}

export type ParentStatus = {
  done: number;
  total: number;
  needsHuman: string[];
  ready: string[];
  inProgress: string[];
  // 実装プランが承認され、実装を始めるのを待っているもの（作業:実装待ち）
  waitingImpl: string[];
  waiting: string[];
  stale: string[];
};

export function summarizeParent(parent: ParentIssue, subs: readonly SubIssue[], now: Date): ParentStatus {
  const open = subs.filter((s) => s.state === "open");
  const closedNumbers = new Set(subs.filter((s) => s.state === "closed").map((s) => s.number));

  const needsHuman: string[] = [];
  if (parent.labels.includes(LABEL.NEEDS_DECISION)) {
    needsHuman.push(`${title(parent)}(親) — ${withDays(LABEL.NEEDS_DECISION, parent.labeledAt, now)}`);
  }
  for (const s of open) {
    const marks = [LABEL.NEEDS_DECISION, LABEL.PLAN_REVIEW, LABEL.REVIEW].filter((l) => s.labels.includes(l));
    if (marks.length > 0)
      needsHuman.push(`${title(s)} — ${marks.map((l) => withDays(l, s.labeledAt, now)).join("、")}`);
  }

  const waiting = open
    .filter((s) => s.labels.includes(LABEL.WAITING_DEPS))
    .map((s) => {
      const deps = parseDependencies(s.body);
      if (deps === null) return `${title(s)}(「依存:」の行が読めない)`;
      const rest = deps.filter((n) => !closedNumbers.has(n));
      return rest.length > 0 ? `${title(s)}(${rest.map((n) => `#${n}`).join(", ")} 待ち)` : title(s);
    });

  return {
    done: subs.length - open.length,
    total: subs.length,
    needsHuman,
    ready: open.filter((s) => s.labels.includes(LABEL.READY)).map(title),
    inProgress: open.filter((s) => s.labels.includes(LABEL.IMPLEMENTING)).map(title),
    waitingImpl: open.filter((s) => s.labels.includes(LABEL.WAITING_IMPL)).map(title),
    waiting,
    stale: open
      .filter((s) => (daysSince(s.updatedAt, now) ?? 0) >= STALE_DAYS)
      .map((s) => `${title(s)}(最終更新 ${daysSince(s.updatedAt, now)}日前)`),
  };
}

function list(items: readonly string[]): string {
  return items.length > 0 ? items.map((i) => `- ${i}`).join("\n") : "- なし";
}

export function buildStatusReport(parent: ParentIssue, subs: readonly SubIssue[], now: Date): string {
  const s = summarizeParent(parent, subs, now);
  return [
    STATUS_REPORT_MARKER,
    "## 状況報告(自動)",
    `更新: ${formatJst(now)}(日本時間)。平日の朝に GitHub Actions がこのコメントを書き換えます。次に何をするかは人が判断します。`,
    "",
    `- 進み具合: ${s.done}/${s.total} 完了`,
    "",
    "### 人の対応が必要",
    list(s.needsHuman),
    "",
    "### 着手できる",
    list(s.ready),
    "",
    "### 進行中・待ち",
    list([
      ...s.inProgress.map((x) => `${x} — 作業:実装中`),
      ...s.waitingImpl.map((x) => `${x} — 作業:実装待ち`),
      ...s.waiting.map((x) => `${x} — 作業:依存待ち`),
    ]),
    "",
    `### 止まっているかもしれないもの(${STALE_DAYS}日以上更新なし)`,
    list(s.stale),
    "",
  ].join("\n");
}

export function buildStatusSummary(rows: readonly { parent: ParentIssue; status: ParentStatus }[], now: Date): string {
  const lines = [
    STATUS_SUMMARY_MARKER,
    "## 全体の状況(自動)",
    `更新: ${formatJst(now)}(日本時間)。各親イシューの詳しい状況は、その親イシューの「状況報告(自動)」のコメントにあります。`,
    "",
  ];
  if (rows.length === 0) {
    lines.push("「ステータス:開発中」の親イシューはありません。", "");
    return lines.join("\n");
  }
  lines.push("| 親イシュー | 完了 | 人の対応が必要 | 着手できる | 止まっているかもしれない |", "|---|---|---|---|---|");
  for (const { parent, status } of rows) {
    lines.push(
      `| ${title(parent).replace(/\|/g, "\\|")} | ${status.done}/${status.total} | ${status.needsHuman.length} | ${status.ready.length} | ${status.stale.length} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}
