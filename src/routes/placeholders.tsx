// まだ作っていない画面（相手検索・取次メモ一覧・宛先一覧）。見出しだけを表示する。
// 中身はそれぞれの機能のイシューで作る。URL は src/views/menu.ts と同じ。
// 本物の画面のルートより後に登録する（同じ URL なら、先に登録した本物の画面が使われる）

import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { MENU } from "../views/menu.ts";
import { renderPage } from "./page.tsx";

export const placeholders = new Hono<AppEnv>();

for (const item of MENU) {
  placeholders.get(item.href, (c) => renderPage(c, { title: item.label, nav: item.key }));
}
