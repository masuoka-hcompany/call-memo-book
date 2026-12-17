// S-07 会社登録・編集の入力チェック（AC-23・AC-55・AC-56・AC-70・AC-71・AC-72・AC-79・AC-80）

import { describe, expect, it } from "vitest";
import { type CompanyInput, validateCompanyInput } from "../../src/domain/company.ts";

const EMPTY: CompanyInput = { name: "", kana: "", phone: "", memo: "" };

function errorsOf(input: Partial<CompanyInput>) {
  const result = validateCompanyInput({ ...EMPTY, kana: "まいなび", ...input });
  return result.ok ? {} : result.errors;
}

describe("AC-55: 会社の必須項目チェック", () => {
  it("異常系: 何も入力しないと、よみがなにだけ必須のエラーが出る", () => {
    expect(validateCompanyInput(EMPTY)).toEqual({ ok: false, errors: { kana: ["会社名のよみがなは必須です"] } });
  });

  it("境界値: よみがなが半角・全角の空白だけでも、必須のエラーだけが出る", () => {
    expect(errorsOf({ kana: " 　 " })).toEqual({ kana: ["会社名のよみがなは必須です"] });
  });
});

describe("AC-23: よみがなの形式チェック", () => {
  it("異常系: カタカナの「マイナビ」はエラー", () => {
    expect(errorsOf({ name: "マイナビ", kana: "マイナビ" })).toEqual({
      kana: ["会社名のよみがなはひらがなで入力してください"],
    });
  });

  it("カタカナ 256 文字なら、ひらがなのエラー、文字数のエラーの順に両方出る", () => {
    expect(errorsOf({ kana: "マ".repeat(256) })).toEqual({
      kana: ["会社名のよみがなはひらがなで入力してください", "会社名のよみがなは255文字以内で入力してください"],
    });
  });
});

describe("AC-56: 会社名が上限を超えると保存できない", () => {
  it("境界値: 255 文字はエラーなし、256 文字はエラー", () => {
    expect(errorsOf({ name: "あ".repeat(255) })).toEqual({});
    expect(errorsOf({ name: "あ".repeat(256) })).toEqual({ name: ["会社名は255文字以内で入力してください"] });
  });
});

describe("AC-79: 会社名のよみがなが上限を超えると保存できない", () => {
  it("境界値: ひらがな 255 文字はエラーなし、256 文字はエラー", () => {
    expect(errorsOf({ kana: "あ".repeat(255) })).toEqual({});
    expect(errorsOf({ kana: "あ".repeat(256) })).toEqual({ kana: ["会社名のよみがなは255文字以内で入力してください"] });
  });
});

describe("AC-80: 会社のメモが上限を超えると保存できない", () => {
  it("境界値: 1,000 文字はエラーなし、1,001 文字はエラー", () => {
    expect(errorsOf({ memo: "あ".repeat(1000) })).toEqual({});
    expect(errorsOf({ memo: "あ".repeat(1001) })).toEqual({ memo: ["メモは1,000文字以内で入力してください"] });
  });

  it("境界値: CRLF の改行を含む 1,000 文字は、改行を 1 文字と数えて保存できる", () => {
    const memo = `${"あ".repeat(499)}\r\n${"い".repeat(500)}`;
    expect(validateCompanyInput({ ...EMPTY, kana: "まいなび", memo })).toEqual({
      ok: true,
      values: { name: "", kana: "まいなび", phone: "", memo: `${"あ".repeat(499)}\n${"い".repeat(500)}` },
    });
  });
});

describe("AC-70: 会社の電話番号の形式チェック", () => {
  it.each([
    ["ハイフン", "03-1234-5678"],
    ["全角数字", "０３１２３４５６７８"],
    ["ハイフン入りで 16 文字以上", "03-1234-5678-9012"],
  ])("異常系: %s は、半角数字のエラーだけ", (_case, phone) => {
    expect(errorsOf({ phone })).toEqual({ phone: ["電話番号は半角数字のみで入力してください"] });
  });
});

describe("AC-71・AC-72: 会社の電話番号の桁数", () => {
  it("境界値: 15 桁はエラーなし、16 桁はエラー", () => {
    expect(errorsOf({ phone: "1".repeat(15) })).toEqual({});
    expect(errorsOf({ phone: "1".repeat(16) })).toEqual({ phone: ["電話番号は15桁以内で入力してください"] });
  });
});

describe("保存する値", () => {
  it("1 行の欄は前後の空白を削り、メモは削らない", () => {
    expect(
      validateCompanyInput({ name: " マイナビ　", kana: "　まいなび ", phone: " 0312345678 ", memo: " 採用媒体 " }),
    ).toEqual({ ok: true, values: { name: "マイナビ", kana: "まいなび", phone: "0312345678", memo: " 採用媒体 " } });
  });

  it("複数の欄のエラーをまとめて返す", () => {
    expect(validateCompanyInput({ name: "あ".repeat(256), kana: "", phone: "03-", memo: "" })).toEqual({
      ok: false,
      errors: {
        name: ["会社名は255文字以内で入力してください"],
        kana: ["会社名のよみがなは必須です"],
        phone: ["電話番号は半角数字のみで入力してください"],
      },
    });
  });
});
