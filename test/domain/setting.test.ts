import { describe, expect, test } from "vitest";
import { resolveSetting, type SettingSource, type SettingValue } from "../../src/domain/setting";

// 画面の表記（仕様書 3章）。テスト名を読みやすくするためだけに使う
const LABEL: Record<SettingValue, string> = { connect: "つなぐ", decline: "つながない", unset: "未設定" };
const SOURCE_LABEL: Record<SettingSource, string> = { contact: "担当者", company: "会社" };

describe("resolveSetting：担当者のいる行（AC-1〜AC-5）", () => {
  // 親イシュー #23 の表「担当者のいる行」の 9 行
  const rows: {
    ac: string;
    contact: SettingValue;
    company: SettingValue;
    value: SettingValue;
    source: SettingSource;
  }[] = [
    { ac: "AC-1", contact: "connect", company: "connect", value: "connect", source: "contact" },
    { ac: "AC-1", contact: "connect", company: "decline", value: "connect", source: "contact" },
    { ac: "AC-1", contact: "connect", company: "unset", value: "connect", source: "contact" },
    { ac: "AC-2", contact: "decline", company: "connect", value: "decline", source: "contact" },
    { ac: "AC-2", contact: "decline", company: "decline", value: "decline", source: "contact" },
    { ac: "AC-2", contact: "decline", company: "unset", value: "decline", source: "contact" },
    { ac: "AC-3", contact: "unset", company: "connect", value: "connect", source: "company" },
    { ac: "AC-3", contact: "unset", company: "decline", value: "decline", source: "company" },
    { ac: "AC-3・AC-4", contact: "unset", company: "unset", value: "unset", source: "company" },
  ];

  test.each(
    rows.map((r) => ({
      ...r,
      name: `${r.ac}・AC-5：担当者「${LABEL[r.contact]}」・会社「${LABEL[r.company]}」なら、判定「${LABEL[r.value]}」・採用したもの「${SOURCE_LABEL[r.source]}」`,
    })),
  )("$name", ({ contact, company, value, source }) => {
    expect(resolveSetting(contact, company)).toEqual({ value, source });
  });
});

describe("resolveSetting：担当者のいない会社の行（AC-6）", () => {
  // 親イシュー #23 の表「担当者のいない会社の行」の 3 行
  const rows: { company: SettingValue; value: SettingValue }[] = [
    { company: "connect", value: "connect" },
    { company: "decline", value: "decline" },
    { company: "unset", value: "unset" },
  ];

  test.each(
    rows.map((r) => ({
      ...r,
      name: `AC-6：会社「${LABEL[r.company]}」なら、判定「${LABEL[r.value]}」・採用したもの「なし」`,
    })),
  )("$name", ({ company, value }) => {
    expect(resolveSetting(null, company)).toEqual({ value, source: null });
  });
});
