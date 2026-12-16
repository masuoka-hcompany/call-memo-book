// 勉強会の共通ダミーデータ（seed/common/ の CSV）を、このリポジトリのテーブルの形に変換する。
// ファイルや DB には触らない（読み書きは scripts/seed-common.ts）。テストは test/scripts/common-seed-rules.test.ts。
//
// 制約に合わない行は、直したり飛ばしたりせずに errors に入れる。値を補うのは、人間と決めた FILLS の行だけ。

export const CSV_COLUMNS = {
  "ログインユーザー.csv": ["email", "transfer_target_id", "note"],
  "取次先.csv": ["id", "display_name", "email", "sort_order", "deleted_at"],
  "会社.csv": ["id", "name", "name_kana", "phone", "memo", "deleted_at"],
  "担当者.csv": ["id", "company_id", "name", "name_kana", "phone", "memo", "deleted_at"],
  "取次設定_会社単位.csv": ["company_id", "target_id", "status"],
  "取次設定_担当者単位.csv": ["contact_id", "target_id", "status"],
  "取次メモ.csv": [
    "id",
    "caller_company_name",
    "caller_name",
    "caller_phone",
    "received_at",
    "purpose",
    "message",
    "memo",
    "addressee_id",
    "linked_contact_id",
    "linked_company_id",
    "handled_at",
    "handled_by",
    "created_by",
    "deleted_at",
  ],
} as const;

export type CsvName = keyof typeof CSV_COLUMNS;
export const CSV_NAMES = Object.keys(CSV_COLUMNS) as CsvName[];

// CSV が空で、そのままではテーブルに入らない値の補い（2026-12-16 に決めた）
export type Fill = { file: CsvName; id: string; column: string; value: string; reason: string };

export const FILLS: Fill[] = [
  {
    file: "取次先.csv",
    id: "1",
    column: "email",
    value: "shacho@example.test",
    reason: "宛先のメールアドレスは必須",
  },
  ...["4", "7", "12"].map(
    (id): Fill => ({
      file: "取次メモ.csv",
      id,
      column: "caller_company_name",
      value: "不明",
      reason: "会社名は必須。紐づく会社もない",
    }),
  ),
  ...["21", "22"].map(
    (id): Fill => ({
      file: "取次メモ.csv",
      id,
      column: "caller_company_name",
      value: "やまだしょうてん",
      reason: "会社名は必須。会社の名前が空なので、よみがなを入れる（仕様書 F-02 の自動入力と同じ）",
    }),
  ),
  {
    file: "取次メモ.csv",
    id: "21",
    column: "caller_name",
    value: "やまだ はなこ",
    reason: "担当者の名前が空なので、よみがなを入れる（仕様書 F-02 の自動入力と同じ）",
  },
];

// 会社・担当者・取次可否・削除済みの宛先の更新者（CSV にないので、電話を受ける側の利用者にする）
export const DEFAULT_UPDATER = "uketsuke@example.test";
// 取次メモ以外の作成日時（CSV にない）。何度入れても同じ中身になるよう、固定の値にする
export const BASE_CREATED_AT = "2025-12-01T00:00:00.000Z";

export const TABLES = [
  "users",
  "recipients",
  "companies",
  "contacts",
  "company_settings",
  "contact_settings",
  "memos",
] as const;
export type TableName = (typeof TABLES)[number];

export type Value = string | number | null;
export type Row = Record<string, Value>;
export type SeedError = { file: string; line: number; message: string };
export type Converted = {
  tables: Record<TableName, Row[]>;
  errors: SeedError[];
  filled: (Fill & { line: number })[];
};

export type CsvRecord = { line: number; values: string[] };

// CSV を読む（RFC 4180。引用符の中のカンマ・改行・"" に対応）。line は、その行が始まるファイルの行番号
export function parseCsv(text: string): CsvRecord[] {
  const records: CsvRecord[] = [];
  let values: string[] = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRecord = () => {
    values.push(field);
    records.push({ line: start, values });
    values = [];
    field = "";
  };
  const source = text.replace(/^﻿/, "");
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === "\n") line++;
    if (quoted) {
      if (c !== '"') field += c;
      else if (source[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') {
      // 引用符は値の先頭にだけ書ける
      if (field !== "") throw new Error(`${line} 行目：値の途中に引用符がある`);
      quoted = true;
    } else if (c === ",") {
      values.push(field);
      field = "";
    } else if (c === "\n") {
      endRecord();
      start = line;
    } else if (c !== "\r" || source[i + 1] !== "\n") field += c;
  }
  if (quoted) throw new Error(`${start} 行目：引用符が閉じていない`);
  if (field !== "" || values.length > 0) endRecord();
  return records;
}

const KANA = /^[ぁ-ゖー 　]+$/; // 使える文字は docs/questions.md Q-M08
const CSV_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const PURPOSES = ["callback", "notify", "message"];
// 「未設定」（unset）は行を作らない（docs/questions.md Q-M35）
const SETTING_VALUES = new Map<string, "connect" | "decline" | null>([
  ["connect", "connect"],
  ["block", "decline"],
  ["unset", null],
]);

type TextRule = { required?: boolean; max?: number; kana?: boolean; phone?: boolean; multiline?: boolean };

// CSV の 1 行。値を取り出しながら確かめ、合わなければ errors に足す
class Reader {
  readonly file: CsvName;
  readonly line: number;
  private readonly values: Map<string, string>;
  private readonly errors: SeedError[];

  constructor(file: CsvName, line: number, values: Map<string, string>, errors: SeedError[]) {
    this.file = file;
    this.line = line;
    this.values = values;
    this.errors = errors;
  }

  raw(column: string): string {
    return this.values.get(column) ?? "";
  }

  fill(column: string, value: string): void {
    this.values.set(column, value);
  }

  error(message: string): void {
    this.errors.push({ file: this.file, line: this.line, message });
  }

  text(column: string, rule: TextRule = {}): string {
    const value = this.raw(column);
    if (value.includes("\r")) this.error(`${column} の改行が LF でない`);
    if (!rule.multiline && value !== value.trim()) this.error(`${column} の前後に空白がある`);
    if (value.trim() === "") {
      if (rule.required) this.error(`${column} が空（必須）`);
      return value;
    }
    const length = [...value].length;
    if (rule.max !== undefined && length > rule.max) {
      this.error(`${column} が ${rule.max} 文字を超えている（${length} 文字）`);
    }
    if (rule.kana && !KANA.test(value)) this.error(`${column} にひらがな以外がある：${value}`);
    if (rule.phone && !/^[0-9]{1,15}$/.test(value)) this.error(`${column} が半角数字 15 桁以内でない：${value}`);
    return value;
  }

  id(column: string): number {
    const value = this.raw(column);
    if (!/^[1-9][0-9]*$/.test(value)) this.error(`${column} が正の整数でない：「${value}」`);
    return Number(value);
  }

  // ほかの CSV の行を指す ID。空なら null
  ref(column: string, targets: ReadonlyMap<number, unknown>, required = false): number | null {
    if (this.raw(column) === "" && !required) return null;
    const id = this.id(column);
    if (Number.isInteger(id) && id > 0 && !targets.has(id)) this.error(`${column} の ${id} が見つからない`);
    return id;
  }

  // 利用者のメールアドレス → users.id。空なら null
  user(column: string, users: ReadonlyMap<string, number>, required = false): number | null {
    const email = this.raw(column);
    if (email === "") {
      if (required) this.error(`${column} が空（必須）`);
      return null;
    }
    const id = users.get(email.toLowerCase());
    if (id === undefined) this.error(`${column} の ${email} がログインユーザー.csv にない`);
    return id ?? null;
  }

  // UTC の「2026-11-05T05:30:00Z」→「2026-11-05T05:30:00.000Z」。空なら null
  date(column: string, required = false): string | null {
    const value = this.raw(column);
    if (value === "") {
      if (required) this.error(`${column} が空（必須）`);
      return null;
    }
    const iso = value.replace(/Z$/, ".000Z");
    const date = new Date(iso);
    // 計算し直した値と比べて、実在しない日時（2026-02-30 など）も弾く
    if (!CSV_DATE.test(value) || Number.isNaN(date.getTime()) || date.toISOString() !== iso) {
      this.error(`${column} が UTC の日時（2026-11-05T05:30:00Z の形）でない：${value}`);
      return null;
    }
    return iso;
  }
}

export function convert(csv: Record<CsvName, string>, fills: readonly Fill[] = FILLS): Converted {
  const errors: SeedError[] = [];
  const filled: Converted["filled"] = [];
  const tables: Converted["tables"] = {
    users: [],
    recipients: [],
    companies: [],
    contacts: [],
    company_settings: [],
    contact_settings: [],
    memos: [],
  };

  const read = (file: CsvName): Reader[] => {
    let records: CsvRecord[];
    try {
      records = parseCsv(csv[file]);
    } catch (e) {
      errors.push({ file, line: 1, message: `CSV として読めない：${e instanceof Error ? e.message : String(e)}` });
      return [];
    }
    const columns: readonly string[] = CSV_COLUMNS[file];
    const [header, ...body] = records;
    if (header?.values.join(",") !== columns.join(",")) {
      errors.push({ file, line: 1, message: `見出しが違う（想定：${columns.join(",")}）` });
      return [];
    }
    const readers: Reader[] = [];
    for (const { line, values } of body) {
      if (values.length !== columns.length) {
        errors.push({ file, line, message: `列の数が ${columns.length} でない（${values.length}）` });
        continue;
      }
      readers.push(new Reader(file, line, new Map(columns.map((c, i) => [c, values[i] ?? ""])), errors));
    }
    // 補いは、決めたときと同じく値が空の行にだけ当てる。CSV が変わっていたら、決め直すために止める
    for (const fill of fills.filter((f) => f.file === file)) {
      const target = readers.find((r) => r.raw("id") === fill.id);
      if (!target) {
        errors.push({ file, line: 1, message: `${fill.column} を補う行（id ${fill.id}）が見つからない` });
      } else if (target.raw(fill.column) !== "") {
        target.error(`${fill.column} を補うことになっているが、CSV に値がある`);
      } else {
        target.fill(fill.column, fill.value);
        filled.push({ ...fill, line: target.line });
      }
    }
    return readers;
  };

  const unique = <K>(seen: { has(key: K): boolean }, key: K, r: Reader, label: string) => {
    if (seen.has(key)) r.error(`${label} が重なっている：${key}`);
  };

  const userRows = read("ログインユーザー.csv");
  const recipientRows = read("取次先.csv");

  // CSV に利用者の ID はないので、行の順に 1 から振る
  const userIds = new Map<string, number>();
  userRows.forEach((r, i) => {
    const email = r.raw("email").toLowerCase();
    unique(userIds, email, r, "email");
    userIds.set(email, i + 1);
  });
  const defaultUpdater = userIds.get(DEFAULT_UPDATER) ?? null;
  if (defaultUpdater === null) {
    errors.push({ file: "ログインユーザー.csv", line: 1, message: `更新者にする ${DEFAULT_UPDATER} がない` });
  }

  const recipients = new Map<number, { name: string; email: string }>();
  const recipientEmails = new Set<string>();
  for (const r of recipientRows) {
    const id = r.id("id");
    const name = r.text("display_name", { required: true, max: 255 });
    const email = r.text("email", { required: true });
    const deletedAt = r.date("deleted_at");
    unique(recipients, id, r, "id");
    unique(recipientEmails, email.toLowerCase(), r, "email");
    recipients.set(id, { name, email });
    recipientEmails.add(email.toLowerCase());
    tables.recipients.push({
      id,
      display_name: name,
      email,
      created_at: BASE_CREATED_AT,
      // 直接登録した宛先の更新者は NULL（Q-M24 の仮の形）。削除は更新として記録する（docs/db/README.md 1.3）
      updated_by: deletedAt ? defaultUpdater : null,
      updated_at: deletedAt,
      deleted_at: deletedAt,
    });
  }

  userRows.forEach((r, i) => {
    const email = r.text("email", { required: true });
    const recipientId = r.ref("transfer_target_id", recipients);
    const recipient = recipientId === null ? undefined : recipients.get(recipientId);
    if (recipient && recipient.email.toLowerCase() !== email.toLowerCase()) {
      r.error(`email が transfer_target_id の宛先のメールアドレス（${recipient.email}）と違う`);
    }
    // 名前は CSV にないので、対応する宛先の表示名。なければメールアドレス（仕様書 F-10）
    tables.users.push({ id: i + 1, email, name: recipient?.name ?? email, created_at: BASE_CREATED_AT });
  });

  const updated = (deletedAt: string | null) => ({
    created_at: BASE_CREATED_AT,
    updated_by: defaultUpdater,
    updated_at: deletedAt ?? BASE_CREATED_AT,
  });

  const companies = new Map<number, string | null>(); // id → 削除日時
  for (const r of read("会社.csv")) {
    const id = r.id("id");
    const deletedAt = r.date("deleted_at");
    unique(companies, id, r, "id");
    companies.set(id, deletedAt);
    tables.companies.push({
      id,
      name: r.text("name", { max: 255 }),
      kana: r.text("name_kana", { required: true, max: 255, kana: true }),
      phone: r.text("phone", { phone: true }),
      memo: r.text("memo", { max: 1000, multiline: true }),
      ...updated(deletedAt),
      deleted_at: deletedAt,
    });
  }

  const contacts = new Map<number, string | null>();
  for (const r of read("担当者.csv")) {
    const id = r.id("id");
    const companyId = r.ref("company_id", companies, true);
    const deletedAt = r.date("deleted_at");
    const companyDeletedAt = companyId === null ? null : companies.get(companyId);
    // 会社と一緒に削除された担当者は会社と同じ日時、個別に削除された担当者はそれより前になる
    if (companyDeletedAt && (deletedAt === null || deletedAt > companyDeletedAt)) {
      r.error(`会社が削除済み（${companyDeletedAt}）なのに、deleted_at が空か、会社の削除より後`);
    }
    unique(contacts, id, r, "id");
    contacts.set(id, deletedAt);
    tables.contacts.push({
      id,
      company_id: companyId,
      name: r.text("name", { max: 255 }),
      kana: r.text("name_kana", { required: true, max: 255, kana: true }),
      phone: r.text("phone", { required: true, phone: true }),
      memo: r.text("memo", { max: 1000, multiline: true }),
      ...updated(deletedAt),
      deleted_at: deletedAt,
    });
  }

  const readSettings = (file: CsvName, column: "company_id" | "contact_id", owners: ReadonlyMap<number, unknown>) => {
    const rows: Row[] = [];
    const seen = new Set<string>();
    for (const r of read(file)) {
      const ownerId = r.ref(column, owners, true);
      const recipientId = r.ref("target_id", recipients, true);
      const key = `${ownerId} と ${recipientId}`;
      unique(seen, key, r, `${column} と target_id の組`);
      seen.add(key);
      const value = SETTING_VALUES.get(r.raw("status"));
      if (value === undefined) r.error(`status が connect・block・unset のどれでもない：「${r.raw("status")}」`);
      if (value) rows.push({ [column]: ownerId, recipient_id: recipientId, value, ...updated(null) });
    }
    return rows;
  };
  tables.company_settings = readSettings("取次設定_会社単位.csv", "company_id", companies);
  tables.contact_settings = readSettings("取次設定_担当者単位.csv", "contact_id", contacts);

  const memoIds = new Set<number>();
  for (const r of read("取次メモ.csv")) {
    const id = r.id("id");
    unique(memoIds, id, r, "id");
    memoIds.add(id);
    const receivedAt = r.date("received_at", true);
    if (receivedAt && !receivedAt.endsWith(":00.000Z")) r.error("received_at が分単位でない");
    const phone = r.text("caller_phone", { phone: true });
    const purpose = r.raw("purpose");
    if (!PURPOSES.includes(purpose)) r.error(`purpose が ${PURPOSES.join("・")} のどれでもない：「${purpose}」`);
    if (purpose === "callback" && phone === "") r.error("purpose が callback なのに caller_phone が空");
    const contactId = r.ref("linked_contact_id", contacts);
    const companyId = r.ref("linked_company_id", companies);
    if (contactId !== null && companyId !== null) r.error("linked_contact_id と linked_company_id が両方ある");
    if ((r.raw("handled_at") === "") !== (r.raw("handled_by") === "")) {
      r.error("handled_at と handled_by の片方だけがある");
    }
    const createdBy = r.user("created_by", userIds, true);
    const deletedAt = r.date("deleted_at");
    tables.memos.push({
      id,
      recipient_id: r.ref("addressee_id", recipients, true),
      received_at: receivedAt,
      company_name: r.text("caller_company_name", { required: true, max: 255 }),
      person_name: r.text("caller_name", { max: 255 }),
      phone,
      company_id: companyId,
      contact_id: contactId,
      purpose,
      message: r.text("message", { max: 1000, multiline: true }),
      note: r.text("memo", { max: 1000, multiline: true }),
      done_by: r.user("handled_by", userIds),
      done_at: r.date("handled_at"),
      created_by: createdBy,
      created_at: receivedAt,
      // 対処済みの切り替えは更新として記録しない（Q-M33 の仮の形）
      updated_by: createdBy,
      updated_at: deletedAt ?? receivedAt,
      deleted_at: deletedAt,
    });
  }

  return { tables, errors, filled };
}

function literal(value: Value): string {
  if (value === null) return "NULL";
  return typeof value === "number" ? String(value) : `'${value.replaceAll("'", "''")}'`;
}

// 7 テーブルの行をすべて消してから入れ直す SQL。外部キーに合わせて、参照する側から消し、参照される側から入れる
export function toStatements(tables: Converted["tables"]): string[] {
  return [
    ...TABLES.toReversed().map((table) => `DELETE FROM ${table}`),
    ...TABLES.flatMap((table) =>
      tables[table].map(
        (row) =>
          `INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(literal).join(", ")})`,
      ),
    ),
  ];
}
