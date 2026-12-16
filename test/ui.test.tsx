// 画面の土台：CSS の配信、共通レイアウト、部品の見本

import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import app from "../src/index.tsx";
import { AppLayout } from "../src/views/AppLayout.tsx";
import { DeleteButton, TextAreaField, TextField } from "../src/views/components.tsx";

const BASE = "http://localhost:8787";
const localEnv = { ...env, ENVIRONMENT: "local" };

describe("/styles/app.css", () => {
  it("ビルドした CSS を返す（テーマ、daisyUI の部品、src/ で使っている Tailwind のクラス）", async () => {
    const res = await app.request(`${BASE}/styles/app.css`, {}, localEnv);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/css");
    const css = await res.text();
    expect(css).toContain("rams-a");
    expect(css).toContain(".modal-box");
    expect(css).toContain(".max-w-6xl");
  });

  it("認証されていないリクエストには返さない", async () => {
    const res = await app.request("https://example.com/styles/app.css", {}, { ...env, ENVIRONMENT: "production" });
    expect(res.status).not.toBe(200);
  });
});

describe("/__styleguide", () => {
  it("ローカルでは表示する", async () => {
    const res = await app.request(`${BASE}/__styleguide`, {}, localEnv);
    expect(res.status).toBe(200);
  });

  it("ローカル以外では表示しない", async () => {
    const res = await app.request(`${BASE}/__styleguide`, {}, { ...env, ENVIRONMENT: "production" });
    expect(res.status).not.toBe(200);
  });
});

describe("AppLayout", () => {
  it("メニュー 4 つ、現在地、利用者名、完了メッセージを出す", () => {
    const html = String(
      <AppLayout title="会社一覧" nav="companies" userName="菊地" flash="会社を登録しました">
        本文
      </AppLayout>,
    );
    for (const label of ["相手検索", "取次メモ一覧", "会社一覧", "宛先一覧"]) expect(html).toContain(`>${label}</a>`);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/href="\/companies"[^>]*aria-current="page"/);
    expect(html).toContain("菊地");
    expect(html).toMatch(/role="status"[^>]*>会社を登録しました/);
  });
});

describe("入力欄と確認ダイアログ", () => {
  it("エラーは複数でもすべて出し、入力欄と aria-describedby でつなぐ", () => {
    const html = String(<TextField name="kana" label="会社名のよみがな" value="" errors={["エラー1", "エラー2"]} />);
    expect(html).toContain("エラー1");
    expect(html).toContain("エラー2");
    expect(html).toContain('aria-describedby="field-kana-error"');
    expect(html).toContain('id="field-kana-error"');
    expect(html).not.toMatch(/required|maxlength|pattern/);
  });

  it("値はエスケープする。改行で始まるメモも残る", () => {
    const html = String(<TextAreaField name="memo" label="メモ" value={"\n<b>"} />);
    expect(html).toContain("\n\n&lt;b&gt;</textarea>");
  });

  it("「削除する」で action に POST する", () => {
    const html = String(<DeleteButton id="d" target="company" action="/companies/1/delete" />);
    expect(html).toContain("この会社を削除しますか？ 所属する担当者も削除されます");
    expect(html).toContain("キャンセル");
    expect(html).toMatch(/method="post" action="\/companies\/1\/delete"/);
  });
});
