import { describe, expect, it } from "vitest";
import {
  maxLengthMessage,
  PHONE_DIGITS_MESSAGE,
  PHONE_LENGTH_MESSAGE,
  validatePhone,
  validateText,
} from "../../src/domain/validation.ts";

const KANA_RULE = { label: "会社名のよみがな", required: true, max: 255, kana: true };

describe("エラーメッセージ", () => {
  it("上限はカンマ区切りで出す", () => {
    expect(maxLengthMessage("メモ", 1000)).toBe("メモは1,000文字以内で入力してください");
    expect(maxLengthMessage("会社名", 255)).toBe("会社名は255文字以内で入力してください");
  });

  it("電話番号のメッセージ", () => {
    expect(PHONE_DIGITS_MESSAGE).toBe("電話番号は半角数字のみで入力してください");
    expect(PHONE_LENGTH_MESSAGE).toBe("電話番号は15桁以内で入力してください");
  });
});

describe("validateText", () => {
  it("必須の欄が空なら、必須のエラーだけ", () => {
    expect(validateText("", KANA_RULE)).toEqual(["会社名のよみがなは必須です"]);
    expect(validateText(" 　", KANA_RULE)).toEqual(["会社名のよみがなは必須です"]);
  });

  it("任意の欄が空なら、エラーなし", () => {
    expect(validateText("", { label: "会社名", max: 255 })).toEqual([]);
  });

  it("任意の欄が空白だけでも、文字数の上限は確かめる（1,000／1,001 文字。Q-M43）", () => {
    const rule = { label: "メモ", max: 1000 };
    expect(validateText(" ".repeat(1000), rule)).toEqual([]);
    expect(validateText(" \n".repeat(500).concat(" "), rule)).toEqual(["メモは1,000文字以内で入力してください"]);
  });

  it.each([
    ["ひらがな", "まいなび"],
    ["長音", "えーびーしー"],
    ["ゔ", "ゔぃえっと"],
    ["小書き文字", "ぁぃぅぇぉっゃゅょゎゕゖ"],
    ["間の半角・全角スペース", "まい なび　しょうじ"],
  ])("よみがな: %s は使える", (_case, value) => {
    expect(validateText(value, KANA_RULE)).toEqual([]);
  });

  it.each([
    ["カタカナ", "マイナビ"],
    ["踊り字", "いすゞ"],
    ["踊り字（清音）", "さゝき"],
    ["濁点の記号", "か゛"],
    ["半濁点の記号", "は゜"],
    ["漢字", "毎日"],
    ["英字", "abc"],
  ])("よみがな: %s はエラー", (_case, value) => {
    expect(validateText(value, KANA_RULE)).toEqual(["会社名のよみがなはひらがなで入力してください"]);
  });

  it("形式と文字数の両方に当たれば、形式、文字数の順に両方出す", () => {
    expect(validateText("マ".repeat(256), KANA_RULE)).toEqual([
      "会社名のよみがなはひらがなで入力してください",
      "会社名のよみがなは255文字以内で入力してください",
    ]);
  });

  it("文字数の境界（255／256 文字。サロゲートペアも 1 文字）", () => {
    const rule = { label: "会社名", max: 255 };
    expect(validateText("𠮷".repeat(255), rule)).toEqual([]);
    expect(validateText("𠮷".repeat(256), rule)).toEqual(["会社名は255文字以内で入力してください"]);
  });
});

describe("validatePhone", () => {
  it("任意の欄が空なら、エラーなし。必須なら渡したメッセージ", () => {
    expect(validatePhone("", null)).toEqual([]);
    expect(validatePhone("", "電話番号は必須です")).toEqual(["電話番号は必須です"]);
  });

  it("桁数の境界（15／16 桁）", () => {
    expect(validatePhone("1".repeat(15), null)).toEqual([]);
    expect(validatePhone("1".repeat(16), null)).toEqual([PHONE_LENGTH_MESSAGE]);
  });

  it.each([
    ["ハイフン", "03-1234-5678"],
    ["全角数字", "０３１２３４５６７８"],
    ["ハイフン入りで 16 文字以上", "03-1234-5678-9012"],
  ])("%s は、半角数字のエラーだけ", (_case, value) => {
    expect(validatePhone(value, null)).toEqual([PHONE_DIGITS_MESSAGE]);
  });
});
