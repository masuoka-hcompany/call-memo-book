// 画面を返す共通処理：AppLayout で包み、ヘッダーにログイン中の利用者の名前を出す（仕様書 7.1）

import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { AppEnv } from "../types.ts";
import { AppLayout } from "../views/AppLayout.tsx";
import type { NavKey } from "../views/menu.ts";

type PageProps = {
  // <title> と画面の見出し（画面名）
  title: string;
  // 現在地として強調するメニュー
  nav: NavKey | null;
  // 完了メッセージ
  flash?: string | null;
};

export function renderPage(c: Context<AppEnv>, { title, nav, flash }: PageProps, children?: Child) {
  return c.html(
    <AppLayout title={title} nav={nav} userName={c.var.currentUser.name} flash={flash ?? null}>
      {children}
    </AppLayout>,
  );
}
