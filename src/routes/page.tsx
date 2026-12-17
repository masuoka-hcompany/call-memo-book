// 画面を返す共通処理：AppLayout で包み、ヘッダーにログイン中の利用者の名前を出す（仕様書 7.1）。
// 完了メッセージは、保存などのあとに移る先の画面で 1 回だけ出す（setFlash で Cookie に入れ、renderPage で取り出して消す）

import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Child } from "hono/jsx";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "../types.ts";
import { AppLayout } from "../views/AppLayout.tsx";
import type { NavKey } from "../views/menu.ts";
import { FLASH_MESSAGES, type FlashKey } from "../views/messages.ts";

const FLASH_COOKIE = "flash";
// 次の画面を開くまでの間だけ持てばよいので、短くする（秒）
const FLASH_MAX_AGE = 60;

type PageProps = {
  // <title> と画面の見出し（画面名）
  title: string;
  // 現在地として強調するメニュー
  nav: NavKey | null;
  // 既定は 200
  status?: ContentfulStatusCode;
};

function isFlashKey(value: string): value is FlashKey {
  return Object.hasOwn(FLASH_MESSAGES, value);
}

function cookieOptions(c: Context<AppEnv>) {
  return { path: "/", secure: new URL(c.req.url).protocol === "https:" };
}

// 次に開く画面で出す完了メッセージを決める。Cookie には文言ではなく種類のキーだけを入れる
export function setFlash(c: Context<AppEnv>, key: FlashKey): void {
  setCookie(c, FLASH_COOKIE, key, { ...cookieOptions(c), httpOnly: true, sameSite: "Lax", maxAge: FLASH_MAX_AGE });
}

// 完了メッセージを取り出して消す（再読み込みでは出さない）
function takeFlash(c: Context<AppEnv>): string | null {
  const key = getCookie(c, FLASH_COOKIE);
  if (key === undefined) return null;
  deleteCookie(c, FLASH_COOKIE, cookieOptions(c));
  return isFlashKey(key) ? FLASH_MESSAGES[key] : null;
}

export function renderPage(c: Context<AppEnv>, { title, nav, status = 200 }: PageProps, children?: Child) {
  return c.html(
    <AppLayout title={title} nav={nav} userName={c.var.currentUser.name} flash={takeFlash(c)}>
      {children}
    </AppLayout>,
    status,
  );
}
