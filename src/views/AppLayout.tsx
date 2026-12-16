// 全画面で共通のレイアウト：ヘッダー（ロゴ・メニュー・ログイン中の利用者名）、画面の見出し、完了メッセージ、本文
// 見た目のルールは docs/design.md 4.6。

import type { Child } from "hono/jsx";
import { FlashMessage } from "./components.tsx";
import { Document } from "./Document.tsx";
import { MENU, type NavKey } from "./menu.ts";

type HeaderProps = {
  // 現在地として強調するメニュー
  nav: NavKey | null;
  // ログイン中の利用者名（仕様書 7.1）
  userName: string;
};

export function AppHeader({ nav, userName }: HeaderProps) {
  return (
    <header class="border-b border-base-300 bg-base-100">
      {/* PC の幅（1,024px 程度）でも折り返さないようにする */}
      <div class="mx-auto flex max-w-6xl items-end justify-between gap-6 whitespace-nowrap px-6 pt-4">
        <div class="flex items-end gap-8">
          <span class="flex items-center gap-2 pb-3">
            <span class="inline-block size-2.5 bg-primary" aria-hidden="true" />
            call memo book（仮）
          </span>
          <nav aria-label="メニュー">
            <ul class="flex gap-5">
              {MENU.map((item) => (
                <li>
                  <a
                    href={item.href}
                    class="nav-item inline-block pb-3"
                    aria-current={item.key === nav ? "page" : undefined}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <span class="max-w-64 truncate pb-3">{userName}</span>
      </div>
    </header>
  );
}

type AppLayoutProps = HeaderProps & {
  // <title> と画面の見出し（画面名。仕様書 7.1）
  title: string;
  // 完了メッセージ
  flash?: string | null;
  children?: Child;
};

export function AppLayout({ title, nav, userName, flash, children }: AppLayoutProps) {
  return (
    <Document title={title}>
      <AppHeader nav={nav} userName={userName} />
      <main class="mx-auto max-w-6xl px-6 py-8">
        <h1 class="mb-6 text-2xl font-bold">{title}</h1>
        {flash && <FlashMessage message={flash} />}
        {children}
      </main>
    </Document>
  );
}
