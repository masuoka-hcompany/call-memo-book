import { describe, expect, it } from "vitest";
import { decideDependencies, planInvalidation, workLabelsToRemove } from "../../../scripts/automation/decide.ts";

const BODY = "### 背景\nx\n\n### 受け入れ条件\n- AC-1: a\n\n### 対象外\nなし\n\n### 参考情報\nなし";
const AC_CHANGED = BODY.replace("- AC-1: a", "- AC-1: b");
const OUT_CHANGED = BODY.replace("### 対象外\nなし", "### 対象外\n- c");
const OTHER_CHANGED = BODY.replace("### 参考情報\nなし", "### 参考情報\n- #12");
const BOTH = ["承認:仕様", "承認:分割"];

describe("planInvalidation", () => {
  it("受け入れ条件が変わったら、承認:仕様 と 承認:分割 の両方を外す", () => {
    expect(planInvalidation({ before: BODY, after: AC_CHANGED, labels: BOTH })).toEqual({
      changed: ["受け入れ条件"],
      removeLabels: ["承認:仕様", "承認:分割"],
    });
  });

  it("対象外だけが変わったら、承認:仕様 だけを外す", () => {
    expect(planInvalidation({ before: BODY, after: OUT_CHANGED, labels: BOTH })).toEqual({
      changed: ["対象外"],
      removeLabels: ["承認:仕様"],
    });
  });

  it("ほかの節の変更では何もしない", () => {
    expect(planInvalidation({ before: BODY, after: OTHER_CHANGED, labels: BOTH })).toBeNull();
  });

  it("承認のラベルがなければ何もしない", () => {
    expect(planInvalidation({ before: BODY, after: AC_CHANGED, labels: ["ステータス:要件整理中"] })).toBeNull();
  });

  it("承認:分割 だけが付いているときは、受け入れ条件が変わったら 承認:分割 を外し、対象外だけなら何もしない", () => {
    expect(planInvalidation({ before: BODY, after: AC_CHANGED, labels: ["承認:分割"] })?.removeLabels).toEqual([
      "承認:分割",
    ]);
    expect(planInvalidation({ before: BODY, after: OUT_CHANGED, labels: ["承認:分割"] })).toBeNull();
  });

  it("見出しを消したら「変更あり」として扱う", () => {
    const after = BODY.replace("### 受け入れ条件", "受け入れ条件");
    expect(planInvalidation({ before: BODY, after, labels: BOTH })?.changed).toEqual(["受け入れ条件"]);
  });
});

describe("decideDependencies", () => {
  const waiting = (number: number, body: string, labels = ["作業:依存待ち"]) => ({
    number,
    state: "open" as const,
    labels,
    body: `親: #1\n${body}`,
  });

  it("依存がすべて閉じたら着手可、残っていれば待ち", () => {
    const closed = new Set([10, 11]);
    const result = decideDependencies([waiting(20, "依存: #10, #11"), waiting(21, "依存: #10, #12")], (n) =>
      closed.has(n),
    );
    expect(result).toEqual([
      { number: 20, action: "ready", dependencies: [10, 11] },
      { number: 21, action: "wait", waitingFor: [12] },
    ]);
  });

  it("「依存: なし」で依存待ちになっているものは着手可にする", () => {
    expect(decideDependencies([waiting(22, "依存: なし")], () => false)).toEqual([
      { number: 22, action: "ready", dependencies: [] },
    ]);
  });

  it("「依存:」の行が読めないものは invalid", () => {
    expect(decideDependencies([waiting(23, "")], () => true)).toEqual([{ number: 23, action: "invalid" }]);
  });

  it("依存待ちでないもの・閉じているものは対象にしない", () => {
    const notWaiting = waiting(24, "依存: #10", ["作業:着手可"]);
    const closedIssue = { ...waiting(25, "依存: #10"), state: "closed" as const };
    expect(decideDependencies([notWaiting, closedIssue], () => true)).toEqual([]);
  });
});

describe("workLabelsToRemove", () => {
  it("作業: のラベルだけを外す（目印のラベルは残す）", () => {
    expect(workLabelsToRemove(["作業:レビュー待ち", "引き継ぎ", "要判断"])).toEqual(["作業:レビュー待ち"]);
  });
});
