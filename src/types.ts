// Hono アプリ全体で使う型定義

import type { User } from "./repo/users.ts";

export type AppEnv = {
  // wrangler.jsonc から渡される値（型は `wrangler types` が生成する Env）
  Bindings: Env;
  Variables: {
    // Access で認証されたユーザーのメールアドレス
    userEmail: string;
    // ログイン中の利用者（middleware/current-user.ts が入れる。CSS などの配信では入らない）
    currentUser: User;
  };
};
