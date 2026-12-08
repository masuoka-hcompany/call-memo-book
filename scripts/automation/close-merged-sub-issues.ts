// サブイシューの自動クローズと、依存の解消（docs/operation-rules.md の「自動化の第1段階」）。
// ワークフロー：.github/workflows/sub-issue-merged.yml（PR がマージされたとき）
//
// 1. PR 本文の「Closes #番号」のうち、サブイシュー（本文に「親: #番号」がある）から 作業: のラベルを外し、開いていれば閉じる
// 2. そのあと、「作業:依存待ち」のサブイシューのうち、「依存:」のイシューがすべて閉じたものを「作業:着手可」に変える
// 統合ブランチへのマージでは GitHub がイシューを閉じないので、ここで閉じる（main へのマージでは GitHub も閉じる）。

import { decideDependencies, workLabelsToRemove } from "./decide.ts";
import { GitHub, type Issue, labelNames, readEvent } from "./github.ts";
import { LABEL, parseClosingIssues, parseDependencies, parseParent } from "./parse.ts";

type Event = {
  pull_request: { number: number; merged: boolean; body: string | null; base: { ref: string } };
};

const event = readEvent<Event>();
const pr = event.pull_request;
if (!pr.merged) {
  console.log(`PR #${pr.number} はマージされていないので、何もしない`);
  process.exit(0);
}

const gh = new GitHub();
const closed = new Set<number>();

// --- 1. サブイシューを閉じる ---
for (const n of parseClosingIssues(pr.body)) {
  const issue = await gh.getIssue(n);
  if (!issue || issue.pull_request) continue;
  if (parseParent(issue.body) === null) {
    console.log(`#${n} はサブイシューではない（「親:」の行がない）ので、何もしない`);
    continue;
  }
  for (const label of workLabelsToRemove(labelNames(issue))) await gh.removeLabel(n, label);
  if (issue.state === "open") {
    await gh.closeIssue(n);
    await gh.comment(n, `PR #${pr.number} が \`${pr.base.ref}\` にマージされたので閉じました(GitHub Actions)。`);
  }
  closed.add(n);
}

// --- 2. 依存の解消 ---
const waiting = (await gh.list<Issue>(`/issues?state=open&labels=${encodeURIComponent(LABEL.WAITING_DEPS)}`))
  .filter((i) => !i.pull_request)
  .map((i) => ({ number: i.number, state: i.state, labels: labelNames(i), body: i.body }));

// 判定は同期で行うので、「依存:」に書かれたイシューの状態を先に集める（今回閉じたものは閉じている扱い）
const states = new Map<number, boolean>();
for (const n of closed) states.set(n, true);
for (const w of waiting) {
  for (const n of parseDependencies(w.body) ?? []) {
    if (!states.has(n)) states.set(n, (await gh.getIssue(n))?.state === "closed");
  }
}

for (const d of decideDependencies(waiting, (n) => states.get(n) ?? false)) {
  if (d.action === "ready") {
    await gh.removeLabel(d.number, LABEL.WAITING_DEPS);
    await gh.addLabels(d.number, [LABEL.READY]);
    const deps = d.dependencies.map((n) => `#${n}`).join(", ");
    await gh.comment(
      d.number,
      `依存していたイシュー(${deps})がすべて閉じたので、「${LABEL.READY}」にしました(GitHub Actions)。`,
    );
  } else if (d.action === "invalid") {
    console.log(`::warning::#${d.number} の「依存:」の行が読めません（「依存: #124, #125」か「依存: なし」で書く）`);
  }
}
