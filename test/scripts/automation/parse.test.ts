import { describe, expect, it } from "vitest";
import {
  changedSections,
  extractSection,
  neutralizeMentions,
  parseAcceptanceResult,
  parseApprovalVersion,
  parseClosingIssues,
  parseDependencies,
  parseParent,
  parsePlanVersion,
} from "../../../scripts/automation/parse.ts";

// Issue Forms で作った親イシュー（見出しは ###）
const FORM_BODY = [
  "### 背景",
  "",
  "電話の取次を記録したい",
  "",
  "### 受け入れ条件",
  "",
  "- AC-1: 保存ボタンを押すと一覧に出る",
  "- AC-2: 0件のとき「取次メモはありません」と出る",
  "",
  "### 対象外",
  "",
  "なし",
  "",
  "### 未決事項",
  "",
  "なし",
].join("\n");

describe("extractSection", () => {
  it("### の見出しの節を、次の見出しの手前まで取り出す", () => {
    expect(extractSection(FORM_BODY, "受け入れ条件")).toBe(
      "- AC-1: 保存ボタンを押すと一覧に出る\n- AC-2: 0件のとき「取次メモはありません」と出る",
    );
    expect(extractSection(FORM_BODY, "対象外")).toBe("なし");
  });

  it("## の見出しでも取り出せ、下のレベルの見出し（###）は節の中身に含める", () => {
    const body = "## 受け入れ条件\n- AC-1: a\n### 補足\n- b\n## 対象外\n- c";
    expect(extractSection(body, "受け入れ条件")).toBe("- AC-1: a\n### 補足\n- b");
    expect(extractSection(body, "対象外")).toBe("- c");
  });

  it("見出しの文字がその語で始まれば対象にする（「受け入れ条件（AC）」）", () => {
    expect(extractSection("## 受け入れ条件（AC）\n- AC-1: a", "受け入れ条件")).toBe("- AC-1: a");
  });

  it("見出しがなければ null", () => {
    expect(extractSection("受け入れ条件\n- AC-1: a", "受け入れ条件")).toBeNull();
    expect(extractSection(null, "受け入れ条件")).toBeNull();
  });

  it("# と #### の見出しは節として扱わない", () => {
    expect(extractSection("# 受け入れ条件\n- a", "受け入れ条件")).toBeNull();
    expect(extractSection("#### 受け入れ条件\n- a", "受け入れ条件")).toBeNull();
  });

  it("コードブロックの中の # は見出しとして扱わない", () => {
    const body = "## 受け入れ条件\n```\n## 対象外\n```\n- AC-1: a\n## 対象外\nなし";
    expect(extractSection(body, "受け入れ条件")).toBe("```\n## 対象外\n```\n- AC-1: a");
  });

  it("改行コード（CRLF）と行末の空白、前後の空行の違いは無視する", () => {
    const crlf = "## 受け入れ条件\r\n\r\n- AC-1: a   \r\n\r\n## 対象外\r\nなし";
    expect(extractSection(crlf, "受け入れ条件")).toBe("- AC-1: a");
  });
});

describe("changedSections", () => {
  const names = ["受け入れ条件", "対象外"];

  it("ほかの節（背景・未決事項）だけの変更では、何も変わっていない", () => {
    const after = FORM_BODY.replace("電話の取次を記録したい", "電話の取次を記録して共有したい").replace(
      /なし$/,
      "- Q-M30",
    );
    expect(changedSections(FORM_BODY, after, names)).toEqual([]);
  });

  it("受け入れ条件の変更を見つける", () => {
    const after = FORM_BODY.replace("一覧に出る", "一覧の先頭に出る");
    expect(changedSections(FORM_BODY, after, names)).toEqual(["受け入れ条件"]);
  });

  it("対象外の変更を見つける", () => {
    const after = FORM_BODY.replace("### 対象外\n\nなし", "### 対象外\n\n- 削除");
    expect(changedSections(FORM_BODY, after, names)).toEqual(["対象外"]);
  });

  it("見出しが見つからないときは「変更あり」として扱う（消したとき・元からないとき）", () => {
    // 「### 対象外」を消すと、その下の文は直前の「受け入れ条件」の節に入るので、受け入れ条件も変わる
    const after = FORM_BODY.replace("### 対象外", "対象外");
    expect(changedSections(FORM_BODY, after, names)).toEqual(["受け入れ条件", "対象外"]);
    expect(changedSections("本文だけ", "本文だけ", names)).toEqual(names);
  });

  it("改行コードだけの違いは変更として扱わない", () => {
    expect(changedSections(FORM_BODY, FORM_BODY.replace(/\n/g, "\r\n"), names)).toEqual([]);
  });
});

describe("parseParent", () => {
  it("「親: #123」を読む（全角の「：」も読む）", () => {
    expect(parseParent("親: #123\n担当する受け入れ条件: AC-1")).toBe(123);
    expect(parseParent("目的: x\n親：#45")).toBe(45);
  });
  it("行がなければ null", () => {
    expect(parseParent("親イシューは #123")).toBeNull();
    expect(parseParent(null)).toBeNull();
  });
});

describe("parseDependencies", () => {
  it("「依存: #124, #125」を読む", () => {
    expect(parseDependencies("親: #123\n依存: #124, #125")).toEqual([124, 125]);
  });
  it("「依存: なし」は空（後ろに説明があってもよい）", () => {
    expect(parseDependencies("依存: なし")).toEqual([]);
    expect(parseDependencies("依存: なし(最初に着手)")).toEqual([]);
  });
  it("行がない・番号もなしもないときは null（書き方の誤り）", () => {
    expect(parseDependencies("親: #123")).toBeNull();
    expect(parseDependencies("依存: ")).toBeNull();
  });
});

describe("parseClosingIssues", () => {
  it("PR テンプレートの 1 行目から、サブイシューの番号だけを読む", () => {
    expect(parseClosingIssues("Closes #125(親: #123)\n\n## 受け入れ条件との対応")).toEqual([125]);
  });
  it("GitHub と同じキーワード（fixes・resolves など）と、複数の番号を読む", () => {
    expect(parseClosingIssues("closes #1\nFixes #2, resolves: #3")).toEqual([1, 2, 3]);
  });
  it("ほかのリポジトリのイシューや、キーワードのない番号は読まない", () => {
    expect(parseClosingIssues("Closes other/repo#9\n関連 #10")).toEqual([]);
  });
});

describe("parsePlanVersion", () => {
  it("「## 実装プラン(v2)」の版を読む（全角のかっこも読む）", () => {
    expect(parsePlanVersion("## 実装プラン(v1)\n### 受け入れ条件との対応")).toBe(1);
    expect(parsePlanVersion("## 実装プラン（v12）")).toBe(12);
  });
  it("実装プランでなければ null", () => {
    expect(parsePlanVersion("v1 承認")).toBeNull();
    expect(parsePlanVersion("前回の ## 実装プラン(v1) について")).toBeNull();
  });
});

describe("parseAcceptanceResult", () => {
  it("「AC-n: 合格／不合格」を 1 行ずつ読む", () => {
    const body = "## 受け入れ検証の結果\n- AC-1: 合格\n- AC-2: 不合格(0件の表示がない)\nAC-3：合格";
    expect(parseAcceptanceResult(body)).toEqual({ passed: ["AC-1", "AC-3"], failed: ["AC-2"] });
  });
  it("「## 受け入れ検証の結果」で始まらなければ null", () => {
    expect(parseAcceptanceResult("- AC-1: 不合格")).toBeNull();
  });
});

describe("neutralizeMentions", () => {
  it("@ のあとに見えない文字を入れて、メンションにならないようにする", () => {
    expect(neutralizeMentions("@someone のテスト")).toBe("@​someone のテスト");
  });
});

describe("parseApprovalVersion", () => {
  it.each([
    ["v1 承認", 1],
    ["v12承認", 12],
    ["  v3 承認します", 3],
    ["> ## 実装プラン(v2)\n\nv2 承認", 2],
  ])("「%s」は v%s への承認", (body, version) => {
    expect(parseApprovalVersion(body)).toBe(version);
  });

  it.each([["承認します"], ["> v1 承認"], ["v1 は承認できません"], [""]])("「%s」は承認の返信ではない", (body) => {
    expect(parseApprovalVersion(body)).toBeNull();
  });
});
