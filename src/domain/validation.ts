// 入力チェック（仕様書 6章「入力の共通の決まり」）。サーバー側で行う。DB に触らない。
//
// 1 つの欄に当てはまるエラーは、形式、文字数の順にすべて返す（Q-M09）。ただし、
// - 空（空白だけを含む）のときは、必須のエラーだけ。任意の欄なら、文字数のエラーだけ
//   （伝言・メモは空白を削らずに保存するので、空白だけでも上限を確かめる。Q-M43）
// - 電話番号に半角数字以外が含まれるときは、「電話番号は半角数字のみで入力してください」だけ

import { countChars, isEmpty } from "./text.ts";

// 文字数の上限（仕様書 F-02・F-06・F-07・F-09。DB の CHECK と同じ）
export const NAME_MAX_LENGTH = 255;
export const LONG_TEXT_MAX_LENGTH = 1000;
export const PHONE_MAX_DIGITS = 15;

// よみがなに使える文字（Q-M08）：ひらがな（U+3041〜U+3096。小書き文字・「ゔ」を含む）、長音「ー」、全角・半角スペース。
// 踊り字「ゝ」「ゞ」と、濁点・半濁点の記号「゛」「゜」は含めない
const KANA_PATTERN = /^[ぁ-ゖー　 ]+$/u;
const PHONE_PATTERN = /^[0-9]+$/;

// ---------- エラーメッセージ（仕様書の文言のとおり。{項目名} は入力欄の項目名と同じ語） ----------

export const PHONE_DIGITS_MESSAGE = "電話番号は半角数字のみで入力してください";
export const PHONE_LENGTH_MESSAGE = `電話番号は${PHONE_MAX_DIGITS}桁以内で入力してください`;

export function requiredMessage(label: string): string {
  return `${label}は必須です`;
}

export function kanaMessage(label: string): string {
  return `${label}はひらがなで入力してください`;
}

// 上限はカンマ区切りで表示する（例：1,000）
export function maxLengthMessage(label: string, max: number): string {
  return `${label}は${max.toLocaleString("en-US")}文字以内で入力してください`;
}

// ---------- 欄ごとの入力チェック ----------

export type TextRule = {
  // 項目名（エラーメッセージの {項目名}）
  label: string;
  required?: boolean;
  max: number;
  kana?: boolean;
};

// 文字の欄を確かめる。前後の空白を削るかどうかは呼ぶ側で決める。エラーがなければ空の配列
export function validateText(value: string, rule: TextRule): string[] {
  if (isEmpty(value)) {
    if (rule.required) return [requiredMessage(rule.label)];
    return countChars(value) > rule.max ? [maxLengthMessage(rule.label, rule.max)] : [];
  }
  const errors: string[] = [];
  if (rule.kana && !KANA_PATTERN.test(value)) errors.push(kanaMessage(rule.label));
  if (countChars(value) > rule.max) errors.push(maxLengthMessage(rule.label, rule.max));
  return errors;
}

// 電話番号を確かめる。emptyMessage は空のときのメッセージ（任意の欄なら null）。
// 全角数字やハイフンは自動で変換しない。エラーがなければ空の配列
export function validatePhone(value: string, emptyMessage: string | null): string[] {
  if (isEmpty(value)) return emptyMessage === null ? [] : [emptyMessage];
  if (!PHONE_PATTERN.test(value)) return [PHONE_DIGITS_MESSAGE];
  if (value.length > PHONE_MAX_DIGITS) return [PHONE_LENGTH_MESSAGE];
  return [];
}

// 欄ごとのエラー。エラーのない欄は持たない
export type FieldErrors<F extends string> = Partial<Record<F, string[]>>;

// エラーのない欄を除く
export function collectErrors<F extends string>(all: Record<F, string[]>): FieldErrors<F> {
  return Object.fromEntries(
    Object.entries<string[]>(all).filter(([, messages]) => messages.length > 0),
  ) as FieldErrors<F>;
}
