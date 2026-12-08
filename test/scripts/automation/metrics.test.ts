import { describe, expect, it } from "vitest";
import {
  buildMetricsReport,
  computeMetrics,
  formatHours,
  type LabelEvent,
  labelIntervals,
} from "../../../scripts/automation/metrics.ts";

const NOW = new Date("2026-12-14T00:00:00.000Z");
const ev = (issue: number, label: string, action: "labeled" | "unlabeled", at: string): LabelEvent => ({
  issue,
  label,
  action,
  at,
});

describe("labelIntervals", () => {
  it("付いてから外れるまでの区間を作る。外れていないものは end が null", () => {
    const events = [
      ev(1, "要判断", "labeled", "2026-12-01T00:00:00Z"),
      ev(1, "要判断", "unlabeled", "2026-12-02T00:00:00Z"),
      ev(1, "要判断", "labeled", "2026-12-03T00:00:00Z"),
      ev(2, "要判断", "unlabeled", "2026-12-01T00:00:00Z"), // 付いた記録がない外し方は無視する
      ev(3, "承認:仕様", "labeled", "2026-12-01T00:00:00Z"), // ほかのラベルは対象外
    ];
    expect(labelIntervals(events, "要判断")).toEqual([
      { issue: 1, start: "2026-12-01T00:00:00Z", end: "2026-12-02T00:00:00Z" },
      { issue: 1, start: "2026-12-03T00:00:00Z", end: null },
    ]);
  });
});

describe("computeMetrics", () => {
  const m = computeMetrics({
    now: NOW,
    labelEvents: [
      // #10：レビュー待ち 12/1 → マージ 12/2（24 時間、直近7日の外）
      ev(10, "作業:レビュー待ち", "labeled", "2026-12-01T00:00:00Z"),
      // #11：レビュー待ちが 2 回付いた。最後に付いた 12/10 から数える（マージ 12/10 06:00 → 6 時間）
      ev(11, "作業:レビュー待ち", "labeled", "2026-12-08T00:00:00Z"),
      ev(11, "作業:レビュー待ち", "unlabeled", "2026-12-09T00:00:00Z"),
      ev(11, "作業:レビュー待ち", "labeled", "2026-12-10T00:00:00Z"),
      // 要判断：#20 は 12/12 に外れた（48 時間）、#21 は継続中
      ev(20, "要判断", "labeled", "2026-12-10T00:00:00Z"),
      ev(20, "要判断", "unlabeled", "2026-12-12T00:00:00Z"),
      ev(21, "要判断", "labeled", "2026-12-13T00:00:00Z"),
    ],
    merged: [
      { number: 100, mergedAt: "2026-12-02T00:00:00Z", closes: [10] },
      { number: 101, mergedAt: "2026-12-10T06:00:00Z", closes: [11] },
      { number: 102, mergedAt: "2026-12-11T00:00:00Z", closes: [12] }, // レビュー待ちの記録がないものは数えない
    ],
    plans: [
      { issue: 30, version: 1, at: "2026-11-01T00:00:00Z" },
      { issue: 30, version: 2, at: "2026-11-02T00:00:00Z" },
      { issue: 31, version: 1, at: "2026-12-12T00:00:00Z" },
    ],
    acceptance: [
      { issue: 1, at: "2026-11-20T00:00:00Z", failed: ["AC-2", "AC-3"], passed: ["AC-1"] },
      { issue: 1, at: "2026-12-12T00:00:00Z", failed: [], passed: ["AC-1", "AC-2", "AC-3"] },
    ],
  });

  it("レビューにかかる時間：最後にレビュー待ちが付いてからマージまで", () => {
    expect(m.review.total).toEqual({ count: 2, medianHours: 15, maxHours: 24 });
    expect(m.review.recent).toEqual({ count: 1, medianHours: 6, maxHours: 6 });
  });

  it("判断待ちの時間：外れたものの時間と、継続中の数", () => {
    expect(m.decision.total).toEqual({ count: 1, medianHours: 48, maxHours: 48 });
    expect(m.decision.ongoing).toBe(1);
  });

  it("受け入れ検証の不合格数：直近7日と累計、親イシューごとの回ごとの数", () => {
    expect(m.acceptance.recent).toEqual({ results: 1, failed: 0 });
    expect(m.acceptance.total).toEqual({ results: 2, failed: 2 });
    expect(m.acceptance.byIssue).toEqual([{ issue: 1, failed: [2, 0] }]);
  });

  it("実装プランの差し戻し率：v2 以降が出たサブイシューの割合", () => {
    expect(m.replan.total).toEqual({ planned: 2, replanned: 1 });
    expect(m.replan.recent).toEqual({ planned: 1, replanned: 0 });
  });

  it("表にまとめる", () => {
    const text = buildMetricsReport(m, NOW);
    expect(text).toContain("中央値 6時間、最大 6時間(1件)");
    expect(text).toContain("継続中 1件");
    expect(text).toContain("| 受け入れ検証の不合格数 | 0条件(結果 1回) | 2条件(結果 2回) |");
    expect(text).toContain("50%(1/2)");
    expect(text).toContain("- #1: 2条件 → 0条件");
  });
});

describe("formatHours", () => {
  it("48 時間未満は時間、それ以上は日で表す", () => {
    expect(formatHours(6)).toBe("6時間");
    expect(formatHours(47.94)).toBe("47.9時間");
    expect(formatHours(48)).toBe("2日");
    expect(formatHours(null)).toBe("—");
  });
});
