// 取次可否と優先ルール（仕様書 3章・F-01・F-08・8.1）

import { STORED_SETTING_VALUES } from "./codes.ts";

// 取次可否の値。「つなぐ」「つながない」は DB 設計（docs/db/tables.md）と同じ値。「未設定」は DB に行を持たず、読み出すときに unset とする
export const SETTING_VALUES = [...STORED_SETTING_VALUES, "unset"] as const;
export type SettingValue = (typeof SETTING_VALUES)[number];

// 判定に採用したもの
export type SettingSource = "contact" | "company";

export type ResolvedSetting = {
  // 判定
  value: SettingValue;
  // 採用したもの。担当者のいない会社の行では null（採用したもの「なし」）
  source: SettingSource | null;
};

// 優先ルール：担当者の取次可否が「未設定」以外なら担当者の値を採用し、「未設定」なら会社の値を採用する。
// contact が null のときは、担当者のいない会社の行。判定は会社の値で、採用したものは「なし」（F-01・AC-46）。
export function resolveSetting(contact: SettingValue | null, company: SettingValue): ResolvedSetting {
  if (contact === null) {
    return { value: company, source: null };
  }
  if (contact !== "unset") {
    return { value: contact, source: "contact" };
  }
  return { value: company, source: "company" };
}
