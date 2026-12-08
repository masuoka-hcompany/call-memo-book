// 自動化で「何をするか」を決める（GitHub には触らない）。実際の操作は各ワークフローのスクリプトが行う。
// テストは test/scripts/automation/decide.test.ts。

import { changedSections, isWorkLabel, LABEL, parseApprovalVersion, parseDependencies, SECTION } from "./parse.ts";

export type InvalidationPlan = {
  // 変わった節（見出しの文字）
  changed: string[];
  // 外す承認のラベル
  removeLabels: string[];
};

/**
 * 承認の無効化（docs/operation-rules.md の「変更が起きたときのルール」）。
 * - 承認:仕様 か 承認:分割 が付いている親イシューだけが対象
 * - 「受け入れ条件」か「対象外」が変わったら 承認:仕様 を外す
 * - 「受け入れ条件」が変わったときは 承認:分割 も外す（対象外だけの変更では外さない）
 * 何もしないときは null。
 */
export function planInvalidation(input: {
  before: string | null | undefined;
  after: string | null | undefined;
  labels: readonly string[];
}): InvalidationPlan | null {
  const hasSpec = input.labels.includes(LABEL.APPROVED_SPEC);
  const hasSplit = input.labels.includes(LABEL.APPROVED_SPLIT);
  if (!hasSpec && !hasSplit) return null;

  const changed = changedSections(input.before, input.after, [SECTION.ACCEPTANCE_CRITERIA, SECTION.OUT_OF_SCOPE]);
  if (changed.length === 0) return null;

  const removeLabels: string[] = [];
  if (hasSpec) removeLabels.push(LABEL.APPROVED_SPEC);
  if (hasSplit && changed.includes(SECTION.ACCEPTANCE_CRITERIA)) removeLabels.push(LABEL.APPROVED_SPLIT);
  if (removeLabels.length === 0) return null;
  return { changed, removeLabels };
}

export type IssueSummary = {
  number: number;
  state: "open" | "closed";
  labels: string[];
  body: string | null;
};

export type DependencyDecision =
  | { number: number; action: "ready"; dependencies: number[] }
  | { number: number; action: "wait"; waitingFor: number[] }
  | { number: number; action: "invalid" };

/**
 * 依存の解消。「作業:依存待ち」の開いているサブイシューについて、「依存:」のイシューがすべて閉じているかを見る。
 * isClosed は、イシューが閉じているか（わからないときは false を返す）。
 */
export function decideDependencies(
  waiting: readonly IssueSummary[],
  isClosed: (n: number) => boolean,
): DependencyDecision[] {
  return waiting
    .filter((issue) => issue.state === "open" && issue.labels.includes(LABEL.WAITING_DEPS))
    .map((issue): DependencyDecision => {
      const deps = parseDependencies(issue.body);
      if (deps === null) return { number: issue.number, action: "invalid" };
      const waitingFor = deps.filter((n) => !isClosed(n));
      return waitingFor.length === 0
        ? { number: issue.number, action: "ready", dependencies: deps }
        : { number: issue.number, action: "wait", waitingFor };
    });
}

// サブイシューを閉じるときに外すラベル（作業:レビュー待ち をはじめ、作業: のラベルは閉じたら要らない）
export function workLabelsToRemove(labels: readonly string[]): string[] {
  return labels.filter(isWorkLabel);
}

// 実装プランを承認できる人（コメントの author_association）。依頼者・承認者はリポジトリのメンバー
const APPROVERS: readonly string[] = ["OWNER", "MEMBER", "COLLABORATOR"];

export type PlanApprovalDecision =
  | { action: "approve"; version: number }
  | { action: "stale"; version: number; latest: number | null }
  | { action: "ignore"; reason: string };

/**
 * 実装プランの承認（docs/operation-rules.md の「実装プラン」）。
 * サブイシューに「vN 承認」の返信が付いたとき、vN が最新の「## 実装プラン(vN)」と合っていれば、
 * 「作業:プラン確認中」を「作業:実装待ち」に付け替える。版が合わなければラベルは変えず、知らせるだけにする。
 */
export function decidePlanApproval(input: {
  commentBody: string | null | undefined;
  authorAssociation: string;
  labels: readonly string[];
  latestPlanVersion: number | null;
}): PlanApprovalDecision {
  const version = parseApprovalVersion(input.commentBody);
  if (version === null) return { action: "ignore", reason: "「vN 承認」の返信ではない" };
  if (!APPROVERS.includes(input.authorAssociation)) {
    return { action: "ignore", reason: `書いた人がリポジトリのメンバーではない（${input.authorAssociation}）` };
  }
  if (!input.labels.includes(LABEL.PLAN_REVIEW)) {
    return { action: "ignore", reason: `「${LABEL.PLAN_REVIEW}」が付いていない` };
  }
  if (input.latestPlanVersion !== version) return { action: "stale", version, latest: input.latestPlanVersion };
  return { action: "approve", version };
}
