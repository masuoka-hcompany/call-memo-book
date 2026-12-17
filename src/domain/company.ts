// 会社の入力チェック（仕様書 F-06、S-07 会社登録・編集）。DB に触らない。

import { normalizeNewlines } from "./text.ts";
import {
  collectErrors,
  type FieldErrors,
  LONG_TEXT_MAX_LENGTH,
  NAME_MAX_LENGTH,
  validatePhone,
  validateText,
} from "./validation.ts";

// 入力欄の項目名（エラーメッセージの {項目名} と同じ）
export const COMPANY_FIELD_LABELS = {
  name: "会社名",
  kana: "会社名のよみがな",
  phone: "電話番号",
  memo: "メモ",
} as const;

export type CompanyField = keyof typeof COMPANY_FIELD_LABELS;
// 入力画面から送られてきた値（入力どおり）
export type CompanyInput = Record<CompanyField, string>;

export type CompanyValidation =
  // values：保存する値（前後の空白を削り、改行をそろえたもの）
  { ok: true; values: CompanyInput } | { ok: false; errors: FieldErrors<CompanyField> };

// 4 つの欄を確かめる。エラーがなければ、保存する値を返す。
// 1 行の欄（会社名・よみがな・電話番号）は前後の空白を削ってから確かめる。メモは削らず、改行だけを LF にそろえる（Q-M11・Q-M06）
export function validateCompanyInput(input: CompanyInput): CompanyValidation {
  const values: CompanyInput = {
    name: input.name.trim(),
    kana: input.kana.trim(),
    phone: input.phone.trim(),
    memo: normalizeNewlines(input.memo),
  };
  const L = COMPANY_FIELD_LABELS;
  const errors = collectErrors<CompanyField>({
    name: validateText(values.name, { label: L.name, max: NAME_MAX_LENGTH }),
    kana: validateText(values.kana, { label: L.kana, required: true, max: NAME_MAX_LENGTH, kana: true }),
    phone: validatePhone(values.phone, null),
    memo: validateText(values.memo, { label: L.memo, max: LONG_TEXT_MAX_LENGTH }),
  });
  return Object.keys(errors).length === 0 ? { ok: true, values } : { ok: false, errors };
}
