// ログイン中の利用者を決めるミドルウェア（仕様書 F-10）。accessAuth のあとに置く。
//
// - Access で認証されたメールアドレスで利用者を探し、c.var.currentUser に入れる。
// - まだ登録されていなければ（初回ログイン）、名前を取ってから登録する。名前はあとから取り直さない。
// - 名前は Google アカウントの表示名。JWT の標準の項目にはないので、Access の get-identity から取る。
//   取れなければメールアドレスを名前にする。ENVIRONMENT=local では get-identity を呼ばない。

import type { Context, MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";
import { isEmpty, truncateChars } from "../domain/text.ts";
import { findOrCreateUser, findUserByEmail } from "../repo/users.ts";
import type { AppEnv } from "../types.ts";
import { ACCESS_JWT_HEADER, normalizeTeamDomain } from "./access.ts";

// users.name の上限（DB の CHECK と同じ）
export const USER_NAME_MAX_LENGTH = 255;

// get-identity の時間切れ（ミリ秒）
const IDENTITY_TIMEOUT_MS = 3000;

// 表示名を取る関数。取れなければ null を返す（例外を投げてもよい。どちらもメールアドレスを名前にする）
export type FetchDisplayName = (teamDomain: string, token: string) => Promise<string | null>;

export type CurrentUserOptions = {
  // テスト用: 表示名の取り方を差し替える（省略時は get-identity から取る）
  fetchDisplayName?: FetchDisplayName;
};

// https://<チームドメイン>/cdn-cgi/access/get-identity に、検証済みの JWT を Cookie で送る
export const fetchIdentityName: FetchDisplayName = async (teamDomain, token) => {
  const res = await fetch(`https://${teamDomain}/cdn-cgi/access/get-identity`, {
    headers: { Cookie: `CF_Authorization=${token}` },
    signal: AbortSignal.timeout(IDENTITY_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const identity: unknown = await res.json();
  if (typeof identity !== "object" || identity === null || !("name" in identity)) return null;
  return typeof identity.name === "string" ? identity.name : null;
};

// 登録する名前：表示名の前後の空白を削り、空ならメールアドレスにする。255 文字を超える分は切り詰める
export function userNameFrom(displayName: string | null, email: string): string {
  const name = displayName === null || isEmpty(displayName) ? email : displayName.trim();
  return truncateChars(name, USER_NAME_MAX_LENGTH);
}

async function displayNameOf(c: Context<AppEnv>, fetchDisplayName: FetchDisplayName): Promise<string | null> {
  if (c.env.ENVIRONMENT === "local") return null;
  const token = c.req.header(ACCESS_JWT_HEADER);
  if (!token) return null;
  try {
    return await fetchDisplayName(normalizeTeamDomain(c.env.ACCESS_TEAM_DOMAIN), token);
  } catch (err) {
    console.warn("Access get-identity failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

export function currentUser(options: CurrentUserOptions = {}): MiddlewareHandler<AppEnv> {
  const fetchDisplayName = options.fetchDisplayName ?? fetchIdentityName;

  return createMiddleware<AppEnv>(async (c, next) => {
    const email = c.var.userEmail;
    // 登録済みなら、DB を 1 回読むだけで済ませる（get-identity を呼ばない）
    const user =
      (await findUserByEmail(c.env.DB, email)) ??
      (await findOrCreateUser(c.env.DB, email, userNameFrom(await displayNameOf(c, fetchDisplayName), email)));
    c.set("currentUser", user);
    return next();
  });
}
