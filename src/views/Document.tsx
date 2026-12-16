// すべての画面で共通の HTML 文書（<head> と CSS の読み込み）。デザインのルールは docs/design.md。

import { raw } from "hono/html";
import type { Child } from "hono/jsx";

export const APP_CSS_PATH = "/styles/app.css";

// Noto Sans JP は 400 と 700 だけを使う（docs/design.md 3章）
const FONT_CSS_URL = "https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap";

type Props = {
  title: string;
  children?: Child;
};

export function Document({ title, children }: Props) {
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="ja" data-theme="rams-a">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{title}</title>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
          <link rel="stylesheet" href={FONT_CSS_URL} />
          <link rel="stylesheet" href={APP_CSS_PATH} />
        </head>
        <body class="min-h-screen bg-base-100 text-base-content">{children}</body>
      </html>
    </>
  );
}
