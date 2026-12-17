// 会社（仕様書 F-06）。S-05 会社一覧

import { Hono } from "hono";
import { isEmpty } from "../domain/text.ts";
import { listCompanies } from "../repo/companies.ts";
import type { AppEnv } from "../types.ts";
import { CompanyListPage } from "../views/CompanyListPage.tsx";
import { renderPage } from "./page.tsx";

export const companies = new Hono<AppEnv>();

// GET /companies?q=：会社名・よみがなに部分一致する会社。空（空白だけを含む）ならすべて（Q-M12）
companies.get("/companies", async (c) => {
  const keyword = c.req.query("q") ?? "";
  // 空白だけなら空とみなす。それ以外は入力どおりに比べる（AGENTS.md「検索の部分一致」）
  const rows = await listCompanies(c.env.DB, isEmpty(keyword) ? "" : keyword);
  return renderPage(c, { title: "会社一覧", nav: "companies" }, <CompanyListPage keyword={keyword} companies={rows} />);
});
