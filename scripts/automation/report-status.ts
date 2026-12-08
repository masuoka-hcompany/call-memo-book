// 状況報告（docs/operation-rules.md の「状況報告」）。
// ワークフロー：.github/workflows/status-report.yml（平日の朝と、手動実行）
//
// 「ステータス:開発中」の親イシューごとに、サブイシュー（本文に「親: #番号」がある）のラベルを集計し、
// 親イシューの報告コメント 1 つを毎回書き換える。
// リポジトリの変数 STATUS_SUMMARY_ISSUE にイシュー番号があれば、全体のまとめをそのイシューのコメント 1 つに書く。

import { appendFileSync } from "node:fs";
import { GitHub, type Issue, type IssueEvent, labelNames } from "./github.ts";
import { LABEL, parseParent } from "./parse.ts";
import {
  buildStatusReport,
  buildStatusSummary,
  type ParentIssue,
  type ParentStatus,
  STATUS_REPORT_MARKER,
  STATUS_SUMMARY_MARKER,
  type SubIssue,
  summarizeParent,
} from "./report.ts";

const WATCHED = [LABEL.NEEDS_DECISION, LABEL.PLAN_REVIEW, LABEL.REVIEW] as const;

const gh = new GitHub();
const now = new Date();

// ラベルが（最後に）付いた日時
async function labeledAt(n: number): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const e of await gh.list<IssueEvent>(`/issues/${n}/events`)) {
    if (e.event === "labeled" && e.label) result[e.label.name] = e.created_at;
  }
  return result;
}

const issues = (await gh.list<Issue>("/issues?state=all")).filter((i) => !i.pull_request);
const parents = issues.filter((i) => i.state === "open" && labelNames(i).includes(LABEL.DEVELOPING));

const rows: { parent: ParentIssue; status: ParentStatus }[] = [];
for (const p of parents) {
  const parentLabels = labelNames(p);
  const parent: ParentIssue = {
    number: p.number,
    title: p.title,
    labels: parentLabels,
    labeledAt: parentLabels.includes(LABEL.NEEDS_DECISION) ? await labeledAt(p.number) : {},
  };
  const subs: SubIssue[] = [];
  for (const i of issues.filter((x) => parseParent(x.body) === p.number)) {
    const labels = labelNames(i);
    const needsDays = i.state === "open" && WATCHED.some((l) => labels.includes(l));
    subs.push({
      number: i.number,
      title: i.title,
      state: i.state,
      labels,
      body: i.body,
      updatedAt: i.updated_at,
      labeledAt: needsDays ? await labeledAt(i.number) : {},
    });
  }
  await gh.upsertComment(p.number, STATUS_REPORT_MARKER, buildStatusReport(parent, subs, now));
  rows.push({ parent, status: summarizeParent(parent, subs, now) });
}

const summary = buildStatusSummary(rows, now);
const summaryIssue = Number(process.env.STATUS_SUMMARY_ISSUE ?? "");
if (Number.isInteger(summaryIssue) && summaryIssue > 0) {
  await gh.upsertComment(summaryIssue, STATUS_SUMMARY_MARKER, summary);
} else {
  console.log("STATUS_SUMMARY_ISSUE が設定されていないので、全体のまとめはイシューに書かない");
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
console.log(`親イシュー ${rows.length} 件の状況を報告した`);
