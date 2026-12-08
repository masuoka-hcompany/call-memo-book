import { describe, expect, it } from "vitest";
import {
  buildStatusReport,
  buildStatusSummary,
  formatJst,
  type ParentIssue,
  STATUS_REPORT_MARKER,
  type SubIssue,
  summarizeParent,
} from "../../../scripts/automation/report.ts";

const NOW = new Date("2026-12-08T23:00:00.000Z"); // 日本時間 2026/12/09 08:00

function sub(number: number, labels: string[], extra: Partial<SubIssue> = {}): SubIssue {
  return {
    number,
    title: `サブ${number}`,
    state: "open",
    labels,
    body: "親: #1\n依存: なし",
    updatedAt: "2026-12-08T00:00:00.000Z",
    labeledAt: {},
    ...extra,
  };
}

const PARENT: ParentIssue = { number: 1, title: "お気に入り", labels: ["ステータス:開発中"], labeledAt: {} };

describe("formatJst", () => {
  it("日本時間の「YYYY/MM/DD HH:mm」にする（ゼロ埋め）", () => {
    expect(formatJst(NOW)).toBe("2026/12/09 08:00");
    expect(formatJst(new Date("2026-01-01T15:05:00.000Z"))).toBe("2026/01/02 00:05");
  });
});

describe("summarizeParent", () => {
  const subs = [
    sub(2, [], { state: "closed" }),
    sub(3, ["作業:プラン確認中"], { labeledAt: { "作業:プラン確認中": "2026-12-05T23:00:00.000Z" } }),
    sub(4, ["作業:レビュー待ち", "要判断"], {
      labeledAt: { "作業:レビュー待ち": "2026-12-07T23:00:00.000Z", 要判断: "2026-12-08T22:00:00.000Z" },
    }),
    sub(5, ["作業:着手可"]),
    sub(6, ["作業:実装中"], { updatedAt: "2026-12-03T23:00:00.000Z" }),
    sub(7, ["作業:依存待ち"], { body: "親: #1\n依存: #2, #6" }),
  ];

  it("進み具合・人の対応が必要なもの（経過日数つき）・着手できるもの・進行中と待ち・止まっていそうなものを分ける", () => {
    const s = summarizeParent(PARENT, subs, NOW);
    expect(s.done).toBe(1);
    expect(s.total).toBe(6);
    expect(s.needsHuman).toEqual([
      "#3 サブ3 — 作業:プラン確認中(3日)",
      "#4 サブ4 — 要判断(0日)、作業:レビュー待ち(1日)",
    ]);
    expect(s.ready).toEqual(["#5 サブ5"]);
    expect(s.inProgress).toEqual(["#6 サブ6"]);
    // #2 は閉じているので、待っているのは #6 だけ
    expect(s.waiting).toEqual(["#7 サブ7(#6 待ち)"]);
    // 5日以上更新がないもの
    expect(s.stale).toEqual(["#6 サブ6(最終更新 5日前)"]);
  });

  it("親イシューに要判断が付いていれば、人の対応が必要なものに入れる", () => {
    const parent = { ...PARENT, labels: ["要判断"], labeledAt: { 要判断: "2026-12-06T23:00:00.000Z" } };
    expect(summarizeParent(parent, [], NOW).needsHuman).toEqual(["#1 お気に入り(親) — 要判断(2日)"]);
  });

  it("タイトルの @ はメンションにならないようにする", () => {
    const s = summarizeParent(PARENT, [sub(8, ["作業:着手可"], { title: "@team への連絡" })], NOW);
    expect(s.ready).toEqual(["#8 @​team への連絡"]);
  });
});

describe("作業:実装待ち", () => {
  it("進行中・待ちの欄に「作業:実装待ち」として出す。人の対応が必要なものには入れない", () => {
    const subs = [sub(9, ["作業:実装待ち"])];
    const s = summarizeParent(PARENT, subs, NOW);
    expect(s.waitingImpl).toEqual(["#9 サブ9"]);
    expect(s.needsHuman).toEqual([]);
    expect(buildStatusReport(PARENT, subs, NOW)).toContain("### 進行中・待ち\n- #9 サブ9 — 作業:実装待ち");
  });
});

describe("buildStatusReport", () => {
  it("書き換えるための印と、各項目の見出しを入れる。空の項目は「なし」", () => {
    const text = buildStatusReport(PARENT, [], NOW);
    expect(text.startsWith(STATUS_REPORT_MARKER)).toBe(true);
    expect(text).toContain("更新: 2026/12/09 08:00(日本時間)");
    expect(text).toContain("- 進み具合: 0/0 完了");
    for (const h of [
      "### 人の対応が必要",
      "### 着手できる",
      "### 進行中・待ち",
      "### 止まっているかもしれないもの(5日以上更新なし)",
    ]) {
      expect(text).toContain(`${h}\n- なし`);
    }
  });
});

describe("buildStatusSummary", () => {
  it("親イシューごとに 1 行。タイトルの | は表が崩れないようにする", () => {
    const parent = { ...PARENT, title: "A | B" };
    const text = buildStatusSummary([{ parent, status: summarizeParent(parent, [sub(2, ["作業:着手可"])], NOW) }], NOW);
    expect(text).toContain("| #1 A \\| B | 0/1 | 0 | 1 | 0 |");
  });
  it("開発中の親イシューがなければ、そう書く", () => {
    expect(buildStatusSummary([], NOW)).toContain("「ステータス:開発中」の親イシューはありません。");
  });
});
