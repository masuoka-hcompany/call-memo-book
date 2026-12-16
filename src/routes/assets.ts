// ビルドした CSS を返す（Access の認証を通ったあとで返す）

import { Hono } from "hono";
import appCss from "../../dist/app.css";
import type { AppEnv } from "../types.ts";
import { APP_CSS_PATH } from "../views/Document.tsx";

export const assets = new Hono<AppEnv>();

assets.get(APP_CSS_PATH, (c) => {
  c.header("Content-Type", "text/css; charset=utf-8");
  // URL にハッシュを付けていないので、デプロイのあとに古い CSS が残らないようにする
  c.header("Cache-Control", "no-cache");
  return c.body(appCss);
});
