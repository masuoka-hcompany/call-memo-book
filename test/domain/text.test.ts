import { describe, expect, it } from "vitest";
import { countChars, displayName, isEmpty, normalizeNewlines, truncateChars } from "../../src/domain/text.ts";

describe("isEmpty", () => {
  it.each([
    ["", true],
    [" ", true],
    ["　", true],
    [" \t\n　", true],
    ["まい", false],
    [" まい ", false],
  ])("%j は空とみなすか: %s", (value, expected) => {
    expect(isEmpty(value)).toBe(expected);
  });
});

describe("truncateChars", () => {
  it("上限以内ならそのまま、超えたら上限の文字数に切り詰める（255／256 文字）", () => {
    const at255 = "あ".repeat(255);
    expect(truncateChars(at255, 255)).toBe(at255);
    expect(truncateChars(`${at255}い`, 255)).toBe(at255);
  });

  it("サロゲートペアの途中では切らない", () => {
    expect(truncateChars("𠮷𠮷", 1)).toBe("𠮷");
  });
});

describe("displayName", () => {
  it("名前があれば名前、空ならよみがなを返す", () => {
    expect(displayName({ name: "マイナビ", kana: "まいなび" })).toBe("マイナビ");
    expect(displayName({ name: "", kana: "みいだす" })).toBe("みいだす");
  });
});

describe("countChars", () => {
  it("全角・半角を区別せず 1 文字、サロゲートペアも 1 文字、改行も 1 文字と数える", () => {
    expect(countChars("aあ𠮷\n")).toBe(4);
  });
});

describe("normalizeNewlines", () => {
  it("CRLF と CR を LF にそろえる", () => {
    expect(normalizeNewlines("a\r\nb\rc\nd")).toBe("a\nb\nc\nd");
  });
});
