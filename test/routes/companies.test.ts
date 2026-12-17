// S-05 会社一覧（AC-57・AC-58・AC-75・AC-76）

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../../src/index.tsx";
import { createCompany, deleteCompany } from "../../src/repo/companies.ts";
import { createContact, deleteContact } from "../../src/repo/contacts.ts";
import { createUser, db, NOW } from "../fixtures.ts";

const BASE = "http://localhost:8787";
const localEnv = { ...env, ENVIRONMENT: "local", DEV_USER_EMAIL: "tester@example.com" };
const CONTACT = { name: "原田", kana: "はらだ", phone: "0312345678", memo: "" };
const NOT_FOUND = "該当する会社が見つかりません";

let userId: number;

beforeEach(async () => {
  // 一覧はすべての会社を出すので、ほかのテストで作った会社と担当者を消してから始める
  await db.batch([
    db.prepare("DELETE FROM memos"),
    db.prepare("DELETE FROM contact_settings"),
    db.prepare("DELETE FROM company_settings"),
    db.prepare("DELETE FROM contacts"),
    db.prepare("DELETE FROM companies"),
  ]);
  userId = await createUser("菊地");
});

function company(name: string, kana: string) {
  return createCompany(db, { name, kana, phone: "", memo: "" }, userId, NOW);
}

async function openList(query?: string) {
  const url = query === undefined ? `${BASE}/companies` : `${BASE}/companies?q=${encodeURIComponent(query)}`;
  const res = await app.request(url, {}, localEnv);
  expect(res.status).toBe(200);
  return res.text();
}

// 一覧の行（会社名・よみがな・担当者数）を、表示の順に取り出す
function rows(html: string): string[][] {
  const tbody = html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? "";
  return [...tbody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, tr]) =>
    [...(tr ?? "").matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, td]) => td ?? ""),
  );
}

describe("AC-58: 会社一覧の並び順と担当者数", () => {
  it("正常系: ミイダス、マイナビの順に登録しても、マイナビ、ミイダスの順に並び、担当者数は 2 と 0", async () => {
    await company("ミイダス", "みいだす");
    const mynavi = await company("マイナビ", "まいなび");
    await createContact(db, mynavi, CONTACT, userId, NOW);
    await createContact(db, mynavi, CONTACT, userId, NOW);

    const html = await openList();
    expect(html).toContain("<title>会社一覧</title>");
    expect(html).toContain('aria-current="page">会社一覧</a>');
    expect(rows(html)).toEqual([
      ["マイナビ", "まいなび", "2"],
      ["ミイダス", "みいだす", "0"],
    ]);
  });

  it("よみがなが同じなら登録順に並ぶ", async () => {
    await company("原田電気 本社", "はらだでんき");
    await company("原田電気 支社", "はらだでんき");
    expect(rows(await openList()).map(([name]) => name)).toEqual(["原田電気 本社", "原田電気 支社"]);
  });

  it("削除済みの会社は出ず、削除済みの担当者は数えない", async () => {
    const kept = await company("マイナビ", "まいなび");
    await createContact(db, kept, CONTACT, userId, NOW);
    const removedContact = await createContact(db, kept, CONTACT, userId, NOW);
    expect(removedContact).not.toBeNull();
    await deleteContact(db, removedContact as number, userId, NOW);
    const removed = await company("ミイダス", "みいだす");
    await deleteCompany(db, removed, userId, NOW);

    expect(rows(await openList())).toEqual([["マイナビ", "まいなび", "1"]]);
  });

  it("会社名が空の会社は、会社名の列によみがなを出す", async () => {
    await company("", "みいだす");
    expect(rows(await openList())).toEqual([["みいだす", "みいだす", "0"]]);
  });
});

describe("AC-57: 会社一覧で検索する", () => {
  it("正常系: 「まい」で、会社名かよみがなに「まい」を含む会社だけが出る", async () => {
    await company("マイナビ", "まいなび");
    await company("ミイダス", "みいだす");
    await company("まいにち商事", "しょうじ");

    expect(rows(await openList("まい")).map(([name]) => name)).toEqual(["まいにち商事", "マイナビ"]);
  });

  it("異常系: カタカナの「マイ」では、よみがなだけに「まい」を含む会社は出ない", async () => {
    await company("株式会社まいど", "まいど");
    await company("マイナビ", "まいなび");
    expect(rows(await openList("マイ")).map(([name]) => name)).toEqual(["マイナビ"]);
  });

  it("検索した語が検索欄に残り、HTML としてエスケープされる", async () => {
    const html = await openList('<b>"まい"');
    expect(html).toContain('value="&lt;b&gt;&quot;まい&quot;"');
    expect(html).not.toContain('<b>"まい"');
  });
});

describe("AC-75: 会社一覧で表示する会社が 0 件", () => {
  it("境界値: 会社が 1 件もないときは「該当する会社が見つかりません」を出し、表を出さない", async () => {
    const html = await openList();
    expect(html).toContain(NOT_FOUND);
    expect(html).not.toContain("<table");
  });

  it("境界値: 検索に一致する会社がないときは「該当する会社が見つかりません」を出す", async () => {
    await company("マイナビ", "まいなび");
    const html = await openList("みいだす");
    expect(html).toContain(NOT_FOUND);
    expect(html).not.toContain("<table");
  });
});

describe("AC-76: 会社一覧で検索欄が空のときはすべて表示する", () => {
  it("正常系: 「まい」で絞り込んだあと、空で検索すると 2 行とも出る", async () => {
    await company("マイナビ", "まいなび");
    await company("ミイダス", "みいだす");
    expect(rows(await openList("まい"))).toHaveLength(1);
    expect(rows(await openList(""))).toHaveLength(2);
  });

  it.each([
    ["半角スペース", "  "],
    ["全角スペース", "　"],
  ])("境界値: %s だけでも、すべて出る", async (_case, query) => {
    await company("マイナビ", "まいなび");
    await company("ミイダス", "みいだす");
    expect(rows(await openList(query))).toHaveLength(2);
  });
});
