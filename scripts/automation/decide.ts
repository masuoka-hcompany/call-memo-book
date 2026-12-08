// 自動化で「何をするか」を決める（GitHub には触らない）。実際の操作は各ワークフローのスクリプトが行う。
// テストは test/scripts/automation/decide.test.ts。

import { changedSections, isWorkLabel, LABEL, parseDependencies, SECTION } from "./parse.ts";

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
