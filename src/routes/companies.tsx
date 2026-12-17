// 会社（仕様書 F-06）。S-05 会社一覧、S-06 会社詳細、S-07 会社登録・編集

import { Hono } from "hono";
import { type CompanyInput, validateCompanyInput } from "../domain/company.ts";
import { isEmpty } from "../domain/text.ts";
import { createCompany, findCompany, listCompanies } from "../repo/companies.ts";
import type { AppEnv } from "../types.ts";
import { CompanyDetailPage } from "../views/CompanyDetailPage.tsx";
import { CompanyFormPage } from "../views/CompanyFormPage.tsx";
import { CompanyListPage } from "../views/CompanyListPage.tsx";
import { COMPANY_NOT_FOUND_MESSAGE } from "../views/messages.ts";
import { renderPage, setFlash } from "./page.tsx";

export const companies = new Hono<AppEnv>();

const LIST_PAGE = { title: "会社一覧", nav: "companies" } as const;
const FORM_PAGE = { title: "会社登録・編集", nav: "companies" } as const;
const DETAIL_PAGE = { title: "会社詳細", nav: "companies" } as const;
const EMPTY_INPUT: CompanyInput = { name: "", kana: "", phone: "", memo: "" };

// フォームの値を文字列で受け取る（送られてこなかった欄・ファイルは空にする）
function formText(body: Record<string, string | File | (string | File)[]>, name: string): string {
  const value = body[name];
  return typeof value === "string" ? value : "";
}

// GET /companies?q=：会社名・よみがなに部分一致する会社。空（空白だけを含む）ならすべて（Q-M12）
companies.get("/companies", async (c) => {
  const keyword = c.req.query("q") ?? "";
  // 空白だけなら空とみなす。それ以外は入力どおりに比べる（AGENTS.md「検索の部分一致」）
  const rows = await listCompanies(c.env.DB, isEmpty(keyword) ? "" : keyword);
  return renderPage(c, LIST_PAGE, <CompanyListPage keyword={keyword} companies={rows} />);
});

// GET /companies/new：会社登録（すべて空欄）。/companies/:id より先に登録する
companies.get("/companies/new", (c) =>
  renderPage(c, FORM_PAGE, <CompanyFormPage action="/companies/new" values={EMPTY_INPUT} />),
);

// POST /companies/new：入力を確かめて登録し、会社詳細に移る。エラーなら保存せず、入力した値のまま入力画面に戻す
companies.post("/companies/new", async (c) => {
  const body = await c.req.parseBody();
  const input: CompanyInput = {
    name: formText(body, "name"),
    kana: formText(body, "kana"),
    phone: formText(body, "phone"),
    memo: formText(body, "memo"),
  };
  const result = validateCompanyInput(input);
  if (!result.ok) {
    return renderPage(c, FORM_PAGE, <CompanyFormPage action="/companies/new" values={input} errors={result.errors} />);
  }
  const id = await createCompany(c.env.DB, result.values, c.var.currentUser.id, new Date());
  setFlash(c, "companyCreated");
  return c.redirect(`/companies/${id}`, 303);
});

// GET /companies/:id：会社詳細。削除済み・存在しない会社なら「該当する会社が見つかりません」だけを出す（Q-M37）
companies.get("/companies/:id{[0-9]+}", async (c) => {
  const company = await findCompany(c.env.DB, Number(c.req.param("id")));
  if (!company) {
    return renderPage(c, { ...DETAIL_PAGE, status: 404 }, <p>{COMPANY_NOT_FOUND_MESSAGE}</p>);
  }
  return renderPage(c, DETAIL_PAGE, <CompanyDetailPage company={company} />);
});
