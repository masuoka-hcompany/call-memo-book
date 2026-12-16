import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { CSV_COLUMNS, type CsvName, convert, parseCsv, TABLES, toStatements } from "../../scripts/common-seed-rules.ts";
import users from "../../seed/common/ログインユーザー.csv?raw";
import companies from "../../seed/common/会社.csv?raw";
import memos from "../../seed/common/取次メモ.csv?raw";
import recipients from "../../seed/common/取次先.csv?raw";
import companySettings from "../../seed/common/取次設定_会社単位.csv?raw";
import contactSettings from "../../seed/common/取次設定_担当者単位.csv?raw";
import contacts from "../../seed/common/担当者.csv?raw";

const COMMON: Record<CsvName, string> = {
  "ログインユーザー.csv": users,
  "取次先.csv": recipients,
  "会社.csv": companies,
  "担当者.csv": contacts,
  "取次設定_会社単位.csv": companySettings,
  "取次設定_担当者単位.csv": contactSettings,
  "取次メモ.csv": memos,
};

// 制約に合う最小のデータ。行だけを差し替えて使う
const SMALL: Record<CsvName, string[]> = {
  "ログインユーザー.csv": ["kikuchi@example.test,1,", "uketsuke@example.test,,"],
  "取次先.csv": ["1,菊地,kikuchi@example.test,1,"],
  "会社.csv": ["1,会社A,かいしゃえー,0300000001,,", "2,会社B,かいしゃびー,,,2026-11-15T03:00:00Z"],
  "担当者.csv": ["1,1,佐藤,さとう,09000000001,,", "2,2,村上,むらかみ,09000000002,,2026-11-15T03:00:00Z"],
  "取次設定_会社単位.csv": ["1,1,connect"],
  "取次設定_担当者単位.csv": ["1,1,block"],
  "取次メモ.csv": ["1,会社A,佐藤,09000000001,2026-11-02T00:15:00Z,callback,,,1,1,,,,uketsuke@example.test,"],
};

function small(changes: Partial<Record<CsvName, string[]>> = {}) {
  const rows = { ...SMALL, ...changes };
  const csv = Object.fromEntries(
    (Object.keys(rows) as CsvName[]).map((name) => [
      name,
      [CSV_COLUMNS[name].join(","), ...rows[name], ""].join("\r\n"),
    ]),
  ) as Record<CsvName, string>;
  return convert(csv, []);
}

describe("parseCsv", () => {
  it("引用符の中のカンマ・改行・引用符を読み、行が始まる行番号を返す", () => {
    expect(parseCsv('a,b\r\n"1,2","x\ny ""z"""\r\n3,\r\n')).toEqual([
      { line: 1, values: ["a", "b"] },
      { line: 2, values: ["1,2", 'x\ny "z"'] },
      { line: 4, values: ["3", ""] },
    ]);
  });

  it("改行が LF でも、最後の改行がなくても読める", () => {
    expect(parseCsv("a,b\n1,2").map((r) => r.values)).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("引用符が閉じていなければエラー", () => {
    expect(() => parseCsv('a\n"b')).toThrow("閉じていない");
  });
});

describe("convert：値の変換", () => {
  it("最小のデータはエラーなし", () => {
    expect(small().errors).toEqual([]);
  });

  it("取次可否：connect はそのまま、block は decline、unset は行を作らない", () => {
    const { tables, errors } = small({
      "取次設定_会社単位.csv": ["1,1,block", "2,1,unset"],
      "取次設定_担当者単位.csv": ["1,1,connect"],
    });
    expect(errors).toEqual([]);
    expect(tables.company_settings).toEqual([expect.objectContaining({ company_id: 1, value: "decline" })]);
    expect(tables.contact_settings).toEqual([expect.objectContaining({ contact_id: 1, value: "connect" })]);
  });

  it("利用者の名前は、対応する宛先の表示名。なければメールアドレス", () => {
    expect(small().tables.users.map((u) => u.name)).toEqual(["菊地", "uketsuke@example.test"]);
  });

  it("日時はミリ秒まで付け、空なら NULL。文字の空欄は空文字", () => {
    const { tables } = small();
    expect(tables.memos[0]).toMatchObject({
      received_at: "2026-11-02T00:15:00.000Z",
      created_at: "2026-11-02T00:15:00.000Z",
      message: "",
      note: "",
      company_id: null,
      done_by: null,
      done_at: null,
      deleted_at: null,
    });
  });

  it("削除済みの行は、更新日時が削除日時になる", () => {
    expect(small().tables.companies[1]).toMatchObject({
      updated_at: "2026-11-15T03:00:00.000Z",
      deleted_at: "2026-11-15T03:00:00.000Z",
    });
  });
});

describe("convert：合わない行は、ファイル名・行番号・理由を返す", () => {
  const memo = (values: string) => ({ "取次メモ.csv": [values] });
  const company = (values: string) => ({ "会社.csv": [...SMALL["会社.csv"], values] });

  it.each<[string, Partial<Record<CsvName, string[]>>, CsvName, number, string]>([
    ["ハイフン入りの電話番号", company("3,C,しー,03-0000-0001,,"), "会社.csv", 4, "phone"],
    ["16 桁の電話番号", company("3,C,しー,0123456789012345,,"), "会社.csv", 4, "phone"],
    ["カタカナのよみがな", company("3,C,シー,,,"), "会社.csv", 4, "name_kana"],
    ["256 文字の会社名", company(`3,${"あ".repeat(256)},しー,,,`), "会社.csv", 4, "256 文字"],
    ["1,001 文字のメモ", company(`3,C,しー,,${"𠮟".repeat(1001)},`), "会社.csv", 4, "1001 文字"],
    ["前後の空白", company("3, C,しー,,,"), "会社.csv", 4, "前後に空白"],
    ["ID の重なり", company("1,C,しー,,,"), "会社.csv", 4, "重なっている"],
    ["実在しない日時", company("3,C,しー,,,2026-02-30T00:00:00Z"), "会社.csv", 4, "deleted_at"],
    ["時差付きの日時", company("3,C,しー,,,2026-11-05T14:30:00+09:00"), "会社.csv", 4, "deleted_at"],
    ["列の数の違い", company("3,C"), "会社.csv", 4, "列の数"],
    [
      "削除された会社の、削除されていない担当者",
      { "担当者.csv": ["1,1,佐藤,さとう,0900,,", "2,2,村上,むらかみ,0900,,"] },
      "担当者.csv",
      3,
      "会社が削除済み",
    ],
    ["知らない取次可否の値", { "取次設定_会社単位.csv": ["1,1,decline"] }, "取次設定_会社単位.csv", 2, "status"],
    [
      "会社名が空の取次メモ",
      memo("1,,,,2026-11-02T00:15:00Z,notify,,,1,,,,,uketsuke@example.test,"),
      "取次メモ.csv",
      2,
      "caller_company_name",
    ],
    [
      "担当者と会社の両方の紐づけ",
      memo("1,A,,,2026-11-02T00:15:00Z,notify,,,1,1,1,,,uketsuke@example.test,"),
      "取次メモ.csv",
      2,
      "両方ある",
    ],
    [
      "対処した人だけがある",
      memo("1,A,,,2026-11-02T00:15:00Z,notify,,,1,,,,kikuchi@example.test,uketsuke@example.test,"),
      "取次メモ.csv",
      2,
      "片方だけ",
    ],
    [
      "折り返し希望で電話番号が空",
      memo("1,A,,,2026-11-02T00:15:00Z,callback,,,1,,,,,uketsuke@example.test,"),
      "取次メモ.csv",
      2,
      "caller_phone が空",
    ],
    [
      "秒のある受電日時",
      memo("1,A,,,2026-11-02T00:15:30Z,notify,,,1,,,,,uketsuke@example.test,"),
      "取次メモ.csv",
      2,
      "分単位",
    ],
    [
      "いない利用者",
      memo("1,A,,,2026-11-02T00:15:00Z,notify,,,1,,,,,nobody@example.test,"),
      "取次メモ.csv",
      2,
      "nobody@example.test",
    ],
    [
      "いない宛先",
      memo("1,A,,,2026-11-02T00:15:00Z,notify,,,9,,,,,uketsuke@example.test,"),
      "取次メモ.csv",
      2,
      "addressee_id",
    ],
  ])("%s", (_, changes, file, line, message) => {
    expect(small(changes).errors).toEqual([{ file, line, message: expect.stringContaining(message) }]);
  });

  it("上限ちょうど（255 文字・1,000 文字・15 桁）は通る", () => {
    const row = `3,${"𠮟".repeat(255)},しー,012345678901234,${"あ".repeat(1000)},`;
    expect(small(company(row)).errors).toEqual([]);
  });
});

describe("convert：補い", () => {
  it("補う行が CSV で空でなくなっていたら、エラーにする", () => {
    const csv = { ...COMMON, "取次先.csv": recipients.replace("社長,,", "社長,boss@example.test,") };
    expect(convert(csv).errors).toEqual([
      { file: "取次先.csv", line: 2, message: expect.stringContaining("CSV に値がある") },
    ]);
  });
});

describe("共通ダミーデータ（seed/common/）", () => {
  const { tables, errors, filled } = convert(COMMON);

  it("決めた 7 か所だけを補い、エラーがない", () => {
    expect(errors).toEqual([]);
    expect(filled.map((f) => `${f.file}:${f.line}:${f.column}`)).toEqual([
      "取次先.csv:2:email",
      "取次メモ.csv:5:caller_company_name",
      "取次メモ.csv:8:caller_company_name",
      "取次メモ.csv:13:caller_company_name",
      "取次メモ.csv:22:caller_company_name",
      "取次メモ.csv:23:caller_company_name",
      "取次メモ.csv:22:caller_name",
    ]);
  });

  it("テーブルの制約を通り、2 回入れても、変換した行と同じ中身になる", async () => {
    for (let i = 0; i < 2; i++) {
      await env.DB.batch(toStatements(tables).map((sql) => env.DB.prepare(sql)));
      for (const table of TABLES) {
        const { results } = await env.DB.prepare(`SELECT * FROM ${table}`).all();
        expect(results).toHaveLength(tables[table].length);
        expect(results).toEqual(expect.arrayContaining(tables[table]));
      }
    }
  });
});
