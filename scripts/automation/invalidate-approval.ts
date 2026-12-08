// 承認の無効化（docs/operation-rules.md の「変更が起きたときのルール」）。
// ワークフロー：.github/workflows/approval-invalidation.yml（承認のラベルが付いたイシューの本文が編集されたとき）
//
// 「受け入れ条件」か「対象外」の節が変わったら、承認:仕様 を外す（受け入れ条件が変わったときは 承認:分割 も外す）。
// 親イシューと、開いているサブイシューに 要判断 を付け、変わった節を親イシューにコメントする。
// ほかの節の編集では何もしない。

import { planInvalidation } from "./decide.ts";
import { GitHub, type Issue, labelNames, readEvent } from "./github.ts";
import { LABEL, parseParent } from "./parse.ts";

type Event = {
  issue: { number: number; body: string | null; labels: { name: string }[]; pull_request?: unknown };
  changes?: { body?: { from: string | null } };
};

const event = readEvent<Event>();
if (event.issue.pull_request || !event.changes?.body) {
  console.log("本文の編集ではないので、何もしない");
  process.exit(0);
}

const plan = planInvalidation({
  before: event.changes.body.from,
  after: event.issue.body,
  labels: labelNames(event.issue),
});
if (!plan) {
  console.log("承認に関わる節は変わっていないので、何もしない");
  process.exit(0);
}

const gh = new GitHub();
const parent = event.issue.number;

// 編集のあいだにラベルが変わっていることがあるので、今のラベルで確かめ直す
const current = await gh.getIssue(parent);
const currentLabels = current ? labelNames(current) : [];
for (const label of plan.removeLabels) {
  if (currentLabels.includes(label)) await gh.removeLabel(parent, label);
}
await gh.addLabels(parent, [LABEL.NEEDS_DECISION]);

const subs = (await gh.list<Issue>("/issues?state=open"))
  .filter((i) => !i.pull_request && parseParent(i.body) === parent)
  .map((i) => i.number)
  .sort((x, y) => x - y);
for (const n of subs) await gh.addLabels(n, [LABEL.NEEDS_DECISION]);

const lines = [
  "## 承認を外しました(GitHub Actions)",
  `- 変わった節: ${plan.changed.map((s) => `「${s}」`).join("、")}`,
  `- 外したラベル: ${plan.removeLabels.join("、")}`,
  `- 「${LABEL.NEEDS_DECISION}」を付けたイシュー: #${parent}(この親イシュー)${subs.map((n) => `、#${n}`).join("")}`,
  "",
  "見出しが見つからないときも「変わった」として扱います。",
  "再承認したら、承認者が親イシューとサブイシューの「要判断」を外してください。",
];
if (plan.removeLabels.includes(LABEL.APPROVED_SPLIT)) {
  lines.push(
    "受け入れ条件が変わったので「承認:分割」も外しました。分割に影響がなければ、第三者がそうコメントして付け直してください。",
  );
}
await gh.comment(parent, lines.join("\n"));
