import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { accessAuth } from "./middleware/access.ts";
import { currentUser } from "./middleware/current-user.ts";
import { assets } from "./routes/assets.ts";
import { companies } from "./routes/companies.tsx";
import { placeholders } from "./routes/placeholders.tsx";
import { styleguide } from "./routes/styleguide.tsx";
import type { AppEnv } from "./types.ts";

const app = new Hono<AppEnv>();

app.use(logger());
app.use(secureHeaders());
// すべてのルートで Access の JWT を検証する
app.use(accessAuth());
// フォーム POST を同一オリジンからのものに限定する
app.use(csrf());

// CSS と部品の見本は、利用者を決める前に返す（CSS の配信で DB を読まない）
app.route("/", assets);
app.route("/", styleguide);

// ここから下の画面は、ログイン中の利用者（c.var.currentUser）を使う。初回ログインなら利用者として登録する（F-10）
app.use(currentUser());
app.route("/", companies);
// 見出しだけの画面は、本物の画面より後に登録する
app.route("/", placeholders);

export default app;
