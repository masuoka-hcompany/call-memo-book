// 実装プランの承認のラベル（docs/operation-rules.md の「自動化の第1段階」）。
// ワークフロー：.github/workflows/plan-approval.yml（イシューにコメントが付いたとき）
//
// サブイシューに「vN 承認」の返信が付き、vN が最新の「## 実装プラン(vN)」と合っていれば、
// 「作業:プラン確認中」を外して「作業:実装待ち」を付け、コメントで知らせる。判定は decide.ts の decidePlanApproval。
// 承認できるのはリポジトリのメンバー（author_association）だけ。
// Claude Code の操作は人の名義になるので、ここでは見分けられない（「vN 承認」を書くことは手元のフックで止める）。

import { decidePlanApproval } from "./decide.ts";
import { GitHub, type IssueComment, labelNames, readEvent } from "./github.ts";
import { LABEL, parsePlanVersion } from "./parse.ts";

type Event = {
  issue: { number: number; labels: { name: string }[]; pull_request?: unknown };
  comment: { id: number; body: string | null; author_association: string };
};

const event = readEvent<Event>();
const n = event.issue.number;
if (event.issue.pull_request) {
  console.log(`#${n} は PR なので、何もしない`);
  process.exit(0);
}

const gh = new GitHub();
// 最新の実装プランの版は、このコメントより前のコメントから探す
const comments = await gh.list<IssueComment>(`/issues/${n}/comments`);
const versions = comments
  .filter((c) => c.id !== event.comment.id)
  .map((c) => parsePlanVersion(c.body))
  .filter((v): v is number => v !== null);
const latestPlanVersion = versions.length > 0 ? Math.max(...versions) : null;

const decision = decidePlanApproval({
  commentBody: event.comment.body,
  authorAssociation: event.comment.author_association,
  labels: labelNames(event.issue),
  latestPlanVersion,
});

if (decision.action === "ignore") {
  console.log(`#${n}: 何もしない（${decision.reason}）`);
} else if (decision.action === "stale") {
  const latest = decision.latest === null ? "実装プランのコメントが見つかりません" : `最新は v${decision.latest} です`;
  await gh.comment(
    n,
    `「v${decision.version} 承認」は、最新の実装プランと版が合わないので、ラベルは変えていません(GitHub Actions)。${latest}。`,
  );
} else {
  await gh.removeLabel(n, LABEL.PLAN_REVIEW);
  await gh.addLabels(n, [LABEL.WAITING_IMPL]);
  await gh.comment(
    n,
    `実装プラン(v${decision.version})の承認を受けて、「${LABEL.PLAN_REVIEW}」を外し、「${LABEL.WAITING_IMPL}」を付けました(GitHub Actions)。`,
  );
}
