// S-05 会社一覧（AC-57・AC-58・AC-75・AC-76・AC-86）、S-06 会社詳細・S-07 会社登録（AC-21〜AC-23・AC-55・AC-56・AC-68・AC-70〜AC-72・AC-79〜AC-82）

import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { formatJst } from "../../src/domain/datetime.ts";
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
  // ログイン中の利用者（ローカルでは DEV_USER_EMAIL）の名前を「菊地」にしておく
  await db
    .prepare("INSERT INTO users (email, name) VALUES (?1, '菊地') ON CONFLICT (email) DO UPDATE SET name = '菊地'")
    .bind(localEnv.DEV_USER_EMAIL)
    .run();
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

// 一覧の行（会社名・よみがな・担当者数）を、表示の順に取り出す（セルの中のタグは除く）
function rows(html: string): string[][] {
  const tbody = html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? "";
  return [...tbody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, tr]) =>
    [...(tr ?? "").matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, td]) => (td ?? "").replace(/<[^>]*>/g, "")),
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

// ---------- S-07 会社登録 → S-06 会社詳細 ----------

type Form = { name?: string; kana?: string; phone?: string; memo?: string };

// 会社登録の「保存」。cookie は、ブラウザが送り返す Cookie
function postNew(form: Form, origin = BASE) {
  return app.request(
    `${BASE}/companies/new`,
    {
      method: "POST",
      body: new URLSearchParams({ name: "", kana: "", phone: "", memo: "", ...form }),
      headers: { Origin: origin },
    },
    localEnv,
  );
}

// 「保存」して、移った先（会社詳細）を、ブラウザと同じく Cookie を付けて開く
async function saveAndFollow(form: Form) {
  const res = await postNew(form);
  expect(res.status).toBe(303);
  const location = res.headers.get("Location") ?? "";
  expect(location).toMatch(/^\/companies\/\d+$/);
  const cookie = (res.headers.get("Set-Cookie") ?? "").split(";")[0] ?? "";
  const detail = await app.request(`${BASE}${location}`, { headers: { Cookie: cookie } }, localEnv);
  return { location, cookie, detail };
}

async function countCompanies(): Promise<number> {
  const row = await db.prepare("SELECT count(*) AS n FROM companies").first<{ n: number }>();
  return row?.n ?? 0;
}

// 会社詳細の項目名と値の組
function details(html: string): Record<string, string> {
  const pairs = [...html.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)];
  return Object.fromEntries(pairs.map(([, dt, dd]) => [dt ?? "", dd ?? ""]));
}

// 入力欄の値（1 行の欄は value、メモは <textarea> の中身。先頭の改行 1 つは HTML が読み飛ばす）
function fieldValue(html: string, name: string): string | undefined {
  if (name === "memo") return html.match(/<textarea[^>]*name="memo"[^>]*>\n([\s\S]*?)<\/textarea>/)?.[1];
  return html.match(new RegExp(`<input[^>]*name="${name}"[^>]*value="([^"]*)"`))?.[1];
}

// 欄の下のエラー
function fieldErrors(html: string, name: string): string[] {
  const block = html.match(new RegExp(`<div id="field-${name}-error">([\\s\\S]*?)</div>`))?.[1] ?? "";
  return [...block.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map(([, m]) => m ?? "");
}

// エラーで保存しなかったことを確かめて、入力画面の HTML を返す
async function expectRejected(form: Form): Promise<string> {
  const res = await postNew(form);
  expect(res.status).toBe(200);
  expect(await countCompanies()).toBe(0);
  const html = await res.text();
  expect(html).toContain("<title>会社登録・編集</title>");
  return html;
}

describe("AC-21: 会社を登録する", () => {
  it("正常系: 「新規登録」から「マイナビ」「まいなび」で保存すると、会社詳細に移り、完了メッセージと会社の情報が出る", async () => {
    const list = await openList();
    expect(list).toMatch(/<a href="\/companies\/new" class="btn btn-primary">新規登録<\/a>/);

    const form = await app.request(`${BASE}/companies/new`, {}, localEnv);
    expect(form.status).toBe(200);
    const formHtml = await form.text();
    expect(formHtml).toContain("<title>会社登録・編集</title>");
    expect(formHtml).toContain('aria-current="page">会社一覧</a>');
    expect(formHtml).toMatch(/<form method="post" action="\/companies\/new" novalidate="">/);
    for (const name of ["name", "kana", "phone"]) expect(fieldValue(formHtml, name)).toBe("");
    expect(fieldValue(formHtml, "memo")).toBe("");
    expect(formHtml).not.toMatch(/required|maxlength|pattern=/);
    for (const label of ["会社名", "会社名のよみがな", "電話番号", "メモ"])
      expect(formHtml).toContain(`>${label}</label>`);

    const before = Date.now();
    const { detail } = await saveAndFollow({ name: "マイナビ", kana: "まいなび" });
    expect(detail.status).toBe(200);
    const html = await detail.text();
    expect(html).toContain("<title>会社詳細</title>");
    expect(html).toContain('role="status">会社を登録しました</p>');
    const d = details(html);
    expect(d).toMatchObject({
      会社名: "マイナビ",
      会社名のよみがな: "まいなび",
      電話番号: "",
      メモ: "",
      更新者: "菊地",
    });
    // 更新日時は保存した日時（日本時間、分単位）
    const minutes = [before, Date.now()].map((t) => formatJst(new Date(t)));
    expect(minutes).toContain(d.更新日時);
    // 完了メッセージの Cookie は消す
    expect(detail.headers.get("Set-Cookie")).toMatch(/^flash=;.*Max-Age=0/);
  });

  it("開き直すと、完了メッセージは出ない", async () => {
    const { location } = await saveAndFollow({ name: "マイナビ", kana: "まいなび" });
    const again = await app.request(`${BASE}${location}`, {}, localEnv);
    expect(await again.text()).not.toContain("会社を登録しました");
  });

  it("知らないキーの Cookie では、完了メッセージを出さない", async () => {
    const id = await company("マイナビ", "まいなび");
    const res = await app.request(`${BASE}/companies/${id}`, { headers: { Cookie: "flash=<b>x</b>" } }, localEnv);
    expect(await res.text()).not.toContain('role="status"');
  });

  it("会社名・よみがな・電話番号の前後の空白を削って保存し、メモは削らない", async () => {
    const { detail } = await saveAndFollow({
      name: " マイナビ　",
      kana: "　まいなび ",
      phone: " 0312345678 ",
      memo: " 採用媒体 ",
    });
    expect(details(await detail.text())).toMatchObject({
      会社名: "マイナビ",
      会社名のよみがな: "まいなび",
      電話番号: "0312345678",
      メモ: " 採用媒体 ",
    });
  });

  it("別オリジンからの送信は 403 で、登録しない", async () => {
    const res = await postNew({ name: "マイナビ", kana: "まいなび" }, "https://evil.example");
    expect(res.status).toBe(403);
    expect(await countCompanies()).toBe(0);
  });
});

describe("AC-22: 同じ会社名の会社を登録する", () => {
  it("正常系: 同じ会社名で登録でき、会社一覧に 2 行出る", async () => {
    await company("マイナビ", "まいなび");
    const { detail } = await saveAndFollow({ name: "マイナビ", kana: "まいなび" });
    expect(await detail.text()).toContain("会社を登録しました");
    expect(rows(await openList()).map(([name]) => name)).toEqual(["マイナビ", "マイナビ"]);
  });

  it("同じ電話番号でも登録できる", async () => {
    await saveAndFollow({ name: "マイナビ", kana: "まいなび", phone: "0312345678" });
    await saveAndFollow({ name: "ミイダス", kana: "みいだす", phone: "0312345678" });
    expect(await countCompanies()).toBe(2);
  });
});

describe("AC-68: 会社名を空にしてよみがなだけで登録できる", () => {
  it("正常系: よみがな「みいだす」だけで登録でき、会社詳細と会社一覧の会社名の欄に「みいだす」が出る", async () => {
    const { detail } = await saveAndFollow({ kana: "みいだす" });
    const html = await detail.text();
    expect(html).toContain("会社を登録しました");
    expect(details(html)).toMatchObject({ 会社名: "みいだす", 会社名のよみがな: "みいだす" });
    expect(rows(await openList())).toEqual([["みいだす", "みいだす", "0"]]);
  });
});

describe("AC-55: 会社の必須項目チェック", () => {
  it("異常系: 何も入力しないと、よみがなの欄にだけ必須のエラーが出て、保存しない", async () => {
    const html = await expectRejected({});
    expect(fieldErrors(html, "kana")).toEqual(["会社名のよみがなは必須です"]);
    for (const name of ["name", "phone", "memo"]) expect(fieldErrors(html, name)).toEqual([]);
    expect(html).toMatch(/id="field-kana"[^>]*class="input w-full max-w-xl input-error"[^>]*aria-invalid="true"/);
  });

  it("境界値: よみがなが半角・全角の空白だけでも、必須のエラーだけが出る", async () => {
    const html = await expectRejected({ kana: " 　 " });
    expect(fieldErrors(html, "kana")).toEqual(["会社名のよみがなは必須です"]);
  });
});

describe("AC-23: よみがなの形式チェック", () => {
  it("異常系: カタカナの「マイナビ」はエラーで、保存しない", async () => {
    const html = await expectRejected({ name: "マイナビ", kana: "マイナビ" });
    expect(fieldErrors(html, "kana")).toEqual(["会社名のよみがなはひらがなで入力してください"]);
  });

  it.each([
    ["踊り字「ゝ」", "さゝき"],
    ["濁点の記号「゛」", "か゛"],
  ])("異常系: %s もエラー", async (_case, kana) => {
    expect(fieldErrors(await expectRejected({ kana }), "kana")).toEqual([
      "会社名のよみがなはひらがなで入力してください",
    ]);
  });

  it("正常系: 長音「ー」、「ゔ」、小書き文字、間の半角・全角スペースは保存できる", async () => {
    const kana = "ゔぃーぁっ まい　なび";
    const { detail } = await saveAndFollow({ kana });
    expect(details(await detail.text()).会社名のよみがな).toBe(kana);
  });

  it("カタカナ 256 文字なら、ひらがなのエラー、文字数のエラーの順に両方出る", async () => {
    expect(fieldErrors(await expectRejected({ kana: "マ".repeat(256) }), "kana")).toEqual([
      "会社名のよみがなはひらがなで入力してください",
      "会社名のよみがなは255文字以内で入力してください",
    ]);
  });
});

describe("AC-56: 会社名が上限を超えると保存できない", () => {
  it("境界値: 255 文字は保存でき、256 文字はエラーで保存しない（「𠮷」も 1 文字と数える）", async () => {
    expect(fieldErrors(await expectRejected({ name: "𠮷".repeat(256), kana: "まいなび" }), "name")).toEqual([
      "会社名は255文字以内で入力してください",
    ]);
    const { detail } = await saveAndFollow({ name: "𠮷".repeat(255), kana: "まいなび" });
    expect(details(await detail.text()).会社名).toBe("𠮷".repeat(255));
  });
});

describe("AC-79: 会社名のよみがなが上限を超えると保存できない", () => {
  it("境界値: ひらがな 255 文字は保存でき、256 文字はエラーで保存しない", async () => {
    expect(fieldErrors(await expectRejected({ kana: "あ".repeat(256) }), "kana")).toEqual([
      "会社名のよみがなは255文字以内で入力してください",
    ]);
    const { detail } = await saveAndFollow({ kana: "あ".repeat(255) });
    expect(details(await detail.text()).会社名のよみがな).toBe("あ".repeat(255));
  });
});

describe("AC-80: 会社のメモが上限を超えると保存できない", () => {
  it("境界値: 1,000 文字は保存でき、1,001 文字はエラーで保存しない", async () => {
    expect(fieldErrors(await expectRejected({ kana: "まいなび", memo: "あ".repeat(1001) }), "memo")).toEqual([
      "メモは1,000文字以内で入力してください",
    ]);
    const { detail } = await saveAndFollow({ kana: "まいなび", memo: "あ".repeat(1000) });
    expect(details(await detail.text()).メモ).toBe("あ".repeat(1000));
  });

  it("境界値: 空白だけでも、1,001 文字ならエラーで保存しない（Q-M43）。1,000 文字は入力どおりに保存する", async () => {
    expect(fieldErrors(await expectRejected({ kana: "まいなび", memo: " ".repeat(1001) }), "memo")).toEqual([
      "メモは1,000文字以内で入力してください",
    ]);
    const { detail } = await saveAndFollow({ kana: "まいなび", memo: " ".repeat(1000) });
    expect(details(await detail.text()).メモ).toBe(" ".repeat(1000));
  });

  it("境界値: ブラウザが CRLF で送る改行を含む 1,000 文字も保存でき、改行が表示に残る", async () => {
    const { detail } = await saveAndFollow({ kana: "まいなび", memo: `${"あ".repeat(499)}\r\n${"い".repeat(500)}` });
    const html = await detail.text();
    expect(details(html).メモ).toBe(`${"あ".repeat(499)}\n${"い".repeat(500)}`);
    expect(html).toContain('<dd class="whitespace-pre-wrap">');
  });
});

describe("AC-70: 会社の電話番号の形式チェック", () => {
  it.each([
    ["ハイフン入り", "03-1234-5678"],
    ["全角数字", "０３１２３４５６７８"],
    ["ハイフン入りで 16 文字以上", "03-1234-5678-9012"],
  ])("異常系: %s は、半角数字のエラーだけが出て、保存しない", async (_case, phone) => {
    expect(fieldErrors(await expectRejected({ kana: "まいなび", phone }), "phone")).toEqual([
      "電話番号は半角数字のみで入力してください",
    ]);
  });
});

describe("AC-71: 会社の電話番号が15桁を超えると保存できない", () => {
  it("境界値: 16 桁はエラーで、保存しない", async () => {
    expect(fieldErrors(await expectRejected({ kana: "まいなび", phone: "1".repeat(16) }), "phone")).toEqual([
      "電話番号は15桁以内で入力してください",
    ]);
  });
});

describe("AC-72: 会社の電話番号が15桁なら保存できる", () => {
  it("境界値: 15 桁は保存でき、会社詳細に出る", async () => {
    const { detail } = await saveAndFollow({ kana: "まいなび", phone: "012345678901234" });
    const html = await detail.text();
    expect(html).toContain("会社を登録しました");
    expect(details(html).電話番号).toBe("012345678901234");
  });
});

describe("AC-81: 会社の入力エラーのときに入力した値が残る", () => {
  it("異常系: 電話番号だけが誤りのとき、4 つの欄とも入力した値が残る", async () => {
    const html = await expectRejected({ name: "マイナビ", kana: "まいなび", phone: "03-1234-5678", memo: "採用媒体" });
    expect(fieldErrors(html, "phone")).toEqual(["電話番号は半角数字のみで入力してください"]);
    expect(fieldValue(html, "name")).toBe("マイナビ");
    expect(fieldValue(html, "kana")).toBe("まいなび");
    expect(fieldValue(html, "phone")).toBe("03-1234-5678");
    expect(fieldValue(html, "memo")).toBe("採用媒体");
  });

  it("前後の空白も入力どおりに残り、HTML としてエスケープされる", async () => {
    const html = await expectRejected({ name: ' <b>"マイ"</b> ', kana: "まいなび", phone: "x", memo: "<script>\n" });
    expect(fieldValue(html, "name")).toBe(" &lt;b&gt;&quot;マイ&quot;&lt;/b&gt; ");
    expect(fieldValue(html, "memo")).toBe("&lt;script&gt;\n");
    expect(html).not.toContain("<b>");
  });
});

describe("AC-82: 削除済み・存在しない会社の画面を開く（会社詳細）", () => {
  async function expectNotFound(id: number | string) {
    const res = await app.request(`${BASE}/companies/${id}`, {}, localEnv);
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain("<title>会社詳細</title>");
    expect(html).toContain('aria-current="page">会社一覧</a>');
    expect(html).toContain(`<p>${NOT_FOUND}</p>`);
    expect(html).not.toContain("<dl");
    expect(html).not.toContain("マイナビ");
  }

  it("異常系: 削除された会社は、会社の情報を出さず「該当する会社が見つかりません」を出す", async () => {
    const id = await company("マイナビ", "まいなび");
    await deleteCompany(db, id, userId, NOW);
    await expectNotFound(id);
  });

  it("異常系: 登録されたことのない会社も同じ", async () => {
    const id = await company("マイナビ", "まいなび");
    await expectNotFound(id + 1000);
    await expectNotFound("99999999999999999999");
  });
});

describe("AC-86: 会社一覧の行から会社詳細を開く", () => {
  it("正常系: どの行にも、その会社の会社詳細へのリンクがあり、行全体を押せる。会社名が空の会社も同じ", async () => {
    const mynavi = await company("マイナビ", "まいなび");
    const noName = await company("", "みいだす");
    const html = await openList();
    for (const [id, label] of [
      [mynavi, "マイナビ"],
      [noName, "みいだす"],
    ] as const) {
      expect(html).toContain(`<a href="/companies/${id}" class="after:absolute after:inset-0">${label}</a>`);
    }
    expect(html).toMatch(/<tr class="relative cursor-pointer[^"]*hover:bg-base-200">/);
  });
});
