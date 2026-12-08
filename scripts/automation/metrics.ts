// 運用を測る指標を計算する（docs/operation-rules.md の「運用を測る指標」）。
// 集めたデータを受け取って計算と整形だけをする（GitHub には触らない）。テストは test/scripts/automation/metrics.test.ts。

import { LABEL } from "./parse.ts";
import { formatJst } from "./report.ts";

const HOUR_MS = 60 * 60 * 1000;
const WINDOW_DAYS = 7;

// ラベルの付け外し（イシューのイベント）
export type LabelEvent = { issue: number; label: string; action: "labeled" | "unlabeled"; at: string };

// マージされた PR と、それが閉じるサブイシュー
export type MergedPull = { number: number; mergedAt: string; closes: number[] };

// 実装プランのコメント
export type PlanComment = { issue: number; version: number; at: string };

// 受け入れ検証の結果のコメント
export type AcceptanceComment = { issue: number; at: string; failed: string[]; passed: string[] };

export type Interval = { issue: number; start: string; end: string | null };

/** ある label が付いてから外れるまでの区間を、イシューごとに並べる（外れていないものは end が null）。 */
export function labelIntervals(events: readonly LabelEvent[], label: string): Interval[] {
  const sorted = events.filter((e) => e.label === label).sort((a, b) => a.at.localeCompare(b.at));
  const open = new Map<number, string>();
  const result: Interval[] = [];
  for (const e of sorted) {
    if (e.action === "labeled") {
      if (!open.has(e.issue)) open.set(e.issue, e.at);
    } else {
      const start = open.get(e.issue);
      if (start !== undefined) {
        result.push({ issue: e.issue, start, end: e.at });
        open.delete(e.issue);
      }
    }
  }
  for (const [issue, start] of open) result.push({ issue, start, end: null });
  return result;
}

export type Durations = { count: number; medianHours: number | null; maxHours: number | null };

function durations(hours: number[]): Durations {
  if (hours.length === 0) return { count: 0, medianHours: null, maxHours: null };
  const sorted = [...hours].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0 ? ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2 : (sorted[mid] as number);
  return { count: sorted.length, medianHours: median, maxHours: sorted[sorted.length - 1] as number };
}

function hoursBetween(start: string, end: string): number {
  return (new Date(end).getTime() - new Date(start).getTime()) / HOUR_MS;
}

function inWindow(iso: string, now: Date): boolean {
  const t = new Date(iso).getTime();
  return t <= now.getTime() && t > now.getTime() - WINDOW_DAYS * 24 * HOUR_MS;
}

export type Metrics = {
  review: { recent: Durations; total: Durations };
  decision: { recent: Durations; total: Durations; ongoing: number };
  acceptance: {
    recent: { results: number; failed: number };
    total: { results: number; failed: number };
    byIssue: { issue: number; failed: number[] }[];
  };
  replan: { recent: { replanned: number; planned: number }; total: { replanned: number; planned: number } };
};

export function computeMetrics(input: {
  labelEvents: readonly LabelEvent[];
  merged: readonly MergedPull[];
  plans: readonly PlanComment[];
  acceptance: readonly AcceptanceComment[];
  now: Date;
}): Metrics {
  const { now } = input;

  // レビューにかかる時間：作業:レビュー待ち が（最後に）付いてから、PR がマージされるまで
  const reviewSamples: { hours: number; at: string }[] = [];
  for (const pr of input.merged) {
    for (const issue of pr.closes) {
      const start = input.labelEvents
        .filter((e) => e.issue === issue && e.label === LABEL.REVIEW && e.action === "labeled" && e.at <= pr.mergedAt)
        .map((e) => e.at)
        .sort()
        .pop();
      if (start) reviewSamples.push({ hours: hoursBetween(start, pr.mergedAt), at: pr.mergedAt });
    }
  }

  // 判断待ちの時間：要判断 が付いてから外れるまで（外れていないものは「継続中」として数だけ出す）
  const decisionIntervals = labelIntervals(input.labelEvents, LABEL.NEEDS_DECISION);
  const ended = decisionIntervals.filter((i): i is Interval & { end: string } => i.end !== null);

  // 受け入れ検証の不合格数
  const byIssue = new Map<number, number[]>();
  for (const c of [...input.acceptance].sort((a, b) => a.at.localeCompare(b.at))) {
    byIssue.set(c.issue, [...(byIssue.get(c.issue) ?? []), c.failed.length]);
  }
  const sumFailed = (list: readonly AcceptanceComment[]) => list.reduce((n, c) => n + c.failed.length, 0);
  const recentAcceptance = input.acceptance.filter((c) => inWindow(c.at, now));

  // 実装プランの差し戻し率：v2 以降のプランが出たサブイシューの割合
  const replan = (plans: readonly PlanComment[]) => {
    const maxVersion = new Map<number, number>();
    for (const p of plans) maxVersion.set(p.issue, Math.max(maxVersion.get(p.issue) ?? 0, p.version));
    return { planned: maxVersion.size, replanned: [...maxVersion.values()].filter((v) => v >= 2).length };
  };
  const recentPlanIssues = new Set(input.plans.filter((p) => inWindow(p.at, now)).map((p) => p.issue));

  return {
    review: {
      recent: durations(reviewSamples.filter((s) => inWindow(s.at, now)).map((s) => s.hours)),
      total: durations(reviewSamples.map((s) => s.hours)),
    },
    decision: {
      recent: durations(ended.filter((i) => inWindow(i.end, now)).map((i) => hoursBetween(i.start, i.end))),
      total: durations(ended.map((i) => hoursBetween(i.start, i.end))),
      ongoing: decisionIntervals.length - ended.length,
    },
    acceptance: {
      recent: { results: recentAcceptance.length, failed: sumFailed(recentAcceptance) },
      total: { results: input.acceptance.length, failed: sumFailed(input.acceptance) },
      byIssue: [...byIssue].map(([issue, failed]) => ({ issue, failed })).sort((a, b) => a.issue - b.issue),
    },
    replan: {
      recent: replan(input.plans.filter((p) => recentPlanIssues.has(p.issue))),
      total: replan(input.plans),
    },
  };
}

export function formatHours(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 48) return `${Math.round(hours * 10) / 10}時間`;
  return `${Math.round((hours / 24) * 10) / 10}日`;
}

function formatDurations(d: Durations): string {
  return d.count === 0
    ? "対象なし"
    : `中央値 ${formatHours(d.medianHours)}、最大 ${formatHours(d.maxHours)}(${d.count}件)`;
}

function formatRate(r: { replanned: number; planned: number }): string {
  return r.planned === 0 ? "対象なし" : `${Math.round((r.replanned / r.planned) * 100)}%(${r.replanned}/${r.planned})`;
}

export function buildMetricsReport(m: Metrics, now: Date): string {
  const lines = [
    "## 運用の指標(自動・週1回)",
    `集計: ${formatJst(now)}(日本時間)。直近7日と、これまでの累計。判断の材料で、良し悪しは振り返りで決めます。`,
    "",
    "| 指標 | 直近7日 | 累計 | 判断に使うこと |",
    "|---|---|---|---|",
    `| レビューにかかる時間(作業:レビュー待ち → マージ) | ${formatDurations(m.review.recent)} | ${formatDurations(m.review.total)} | 並行の本数を増やすか、減らすか |`,
    `| 判断待ちの時間(要判断が付いてから外れるまで) | ${formatDurations(m.decision.recent)} | ${formatDurations(m.decision.total)}。継続中 ${m.decision.ongoing}件 | 人間がボトルネックになっていないか |`,
    `| 受け入れ検証の不合格数 | ${m.acceptance.recent.failed}条件(結果 ${m.acceptance.recent.results}回) | ${m.acceptance.total.failed}条件(結果 ${m.acceptance.total.results}回) | 仕様と分割の質に問題がないか |`,
    `| 実装プランの差し戻し率(v2以降が出た割合) | ${formatRate(m.replan.recent)} | ${formatRate(m.replan.total)} | Claudeに任せる範囲を広げるか |`,
    "",
  ];
  if (m.acceptance.byIssue.length > 0) {
    lines.push("<details><summary>受け入れ検証の不合格数(親イシューごと、検証の回ごと)</summary>", "");
    for (const { issue, failed } of m.acceptance.byIssue)
      lines.push(`- #${issue}: ${failed.map((n) => `${n}条件`).join(" → ")}`);
    lines.push("", "</details>", "");
  }
  return lines.join("\n");
}
