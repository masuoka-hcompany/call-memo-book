// 運用を測る指標の集計（docs/operation-rules.md の「運用を測る指標」）。
// ワークフロー：.github/workflows/metrics.yml（週 1 回と、手動実行）
//
// リポジトリの変数 METRICS_ISSUE にイシュー番号があれば、そのイシュー（振り返り用）にコメントする。
// なければ、ワークフローの実行結果のまとめ（Job summary）にだけ書く。

import { appendFileSync } from "node:fs";
import { GitHub, type IssueComment, type IssueEvent, issueNumberFromUrl, type Pull } from "./github.ts";
import {
  type AcceptanceComment,
  buildMetricsReport,
  computeMetrics,
  type LabelEvent,
  type PlanComment,
} from "./metrics.ts";
import { parseAcceptanceResult, parseClosingIssues, parsePlanVersion } from "./parse.ts";

const gh = new GitHub();
const now = new Date();

const labelEvents: LabelEvent[] = (await gh.list<IssueEvent>("/issues/events"))
  .filter((e) => (e.event === "labeled" || e.event === "unlabeled") && e.label && e.issue)
  .map((e) => ({
    issue: e.issue?.number ?? 0,
    label: e.label?.name ?? "",
    action: e.event as "labeled" | "unlabeled",
    at: e.created_at,
  }));

const merged = (await gh.list<Pull>("/pulls?state=closed&sort=updated&direction=desc"))
  .filter((p): p is Pull & { merged_at: string } => p.merged_at !== null)
  .map((p) => ({ number: p.number, mergedAt: p.merged_at, closes: parseClosingIssues(p.body) }));

const plans: PlanComment[] = [];
const acceptance: AcceptanceComment[] = [];
for (const c of await gh.list<IssueComment>("/issues/comments")) {
  const issue = issueNumberFromUrl(c.issue_url);
  if (issue === null) continue;
  const version = parsePlanVersion(c.body);
  if (version !== null) plans.push({ issue, version, at: c.created_at });
  const result = parseAcceptanceResult(c.body);
  if (result) acceptance.push({ issue, at: c.created_at, ...result });
}

const report = buildMetricsReport(computeMetrics({ labelEvents, merged, plans, acceptance, now }), now);

const metricsIssue = Number(process.env.METRICS_ISSUE ?? "");
if (Number.isInteger(metricsIssue) && metricsIssue > 0) {
  await gh.comment(metricsIssue, report);
} else {
  console.log("METRICS_ISSUE が設定されていないので、イシューには書かない");
  console.log(report);
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
