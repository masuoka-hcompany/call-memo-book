// 利用者の自動登録（F-10。AC-31・AC-32）

import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey, SignJWT } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/index.tsx";
import { ACCESS_JWT_HEADER, accessAuth } from "../src/middleware/access.ts";
import { currentUser, type FetchDisplayName, userNameFrom } from "../src/middleware/current-user.ts";
import { findUserByEmail } from "../src/repo/users.ts";
import { placeholders } from "../src/routes/placeholders.tsx";
import type { AppEnv } from "../src/types.ts";
import { db, uniqueEmail } from "./fixtures.ts";

const TEAM_DOMAIN = "example-team.cloudflareaccess.com";
const AUD = "test-aud-tag";
const KID = "test-key";
const deployedEnv = { ...env, ENVIRONMENT: "production", ACCESS_TEAM_DOMAIN: TEAM_DOMAIN, ACCESS_AUD: AUD };

let signingKey: CryptoKey;
let getKey: (teamDomain: string) => JWTVerifyGetKey;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  signingKey = pair.privateKey;
  const jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: KID, alg: "RS256" }] });
  getKey = () => jwks;
});

function sign(email: string, key = signingKey) {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "RS256", kid: KID })
    .setIssuer(`https://${TEAM_DOMAIN}`)
    .setAudience(AUD)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}

// デプロイ先と同じ並び（accessAuth → currentUser → 画面）。表示名の取り方だけを差し替える
function deployedApp(fetchDisplayName: FetchDisplayName) {
  const testApp = new Hono<AppEnv>();
  testApp.use(accessAuth({ getKey }));
  testApp.use(currentUser({ fetchDisplayName }));
  testApp.route("/", placeholders);
  return testApp;
}

async function open(fetchDisplayName: FetchDisplayName, token: string | null, path = "/") {
  const headers = token === null ? undefined : { [ACCESS_JWT_HEADER]: token };
  return deployedApp(fetchDisplayName).request(`https://app.example.workers.dev${path}`, { headers }, deployedEnv);
}

function userCount() {
  return db.prepare("SELECT count(*) AS n FROM users").first<number>("n");
}

describe("AC-31: 初回ログイン時に利用者として登録される", () => {
  it("正常系: 未登録の人が相手検索を開くと、見出し・名前・メニュー 4 つが出て、メールアドレスと名前が登録される", async () => {
    const email = uniqueEmail("kikuchi");
    const token = await sign(email);
    const fetchName = vi.fn<FetchDisplayName>(async () => "菊地 太郎");

    const res = await open(fetchName, token);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<h1 class="mb-6 text-2xl font-bold">相手検索</h1>');
    expect(html).toContain("菊地 太郎");
    for (const label of ["相手検索", "取次メモ一覧", "会社一覧", "宛先一覧"]) {
      expect(html).toContain(`>${label}</a>`);
    }
    expect(fetchName).toHaveBeenCalledWith(TEAM_DOMAIN, token);
    expect(await findUserByEmail(db, email)).toMatchObject({ email, name: "菊地 太郎" });
  });

  it.each([
    ["/memos", "取次メモ一覧"],
    ["/recipients", "宛先一覧"],
  ])("正常系: %s は見出しだけの画面（%s）を表示する", async (path, title) => {
    const res = await open(async () => "菊地", await sign(uniqueEmail()), path);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(`<title>${title}</title>`);
    expect(html).toContain(`<h1 class="mb-6 text-2xl font-bold">${title}</h1>`);
  });

  it("2 回目以降: 利用者は増えず、名前も取り直さない", async () => {
    const email = uniqueEmail();
    await open(async () => "菊地", await sign(email));
    const before = await userCount();

    const fetchName = vi.fn<FetchDisplayName>(async () => "別の名前");
    const res = await open(fetchName, await sign(email));
    expect(await res.text()).toContain("菊地");
    expect(fetchName).not.toHaveBeenCalled();
    expect(await userCount()).toBe(before);
    expect(await findUserByEmail(db, email)).toMatchObject({ name: "菊地" });
  });

  it.each<[string, FetchDisplayName]>([
    ["名前が空", async () => ""],
    ["名前が空白だけ", async () => " 　"],
    ["名前が取れない", async () => null],
    ["エラー", async () => Promise.reject(new Error("network"))],
    ["時間切れ", async () => Promise.reject(new DOMException("timeout", "TimeoutError"))],
  ])("異常系: %s のときは、メールアドレスを名前にする", async (_case, fetchName) => {
    const email = uniqueEmail();
    const res = await open(fetchName, await sign(email));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(email);
    expect(await findUserByEmail(db, email)).toMatchObject({ name: email });
  });

  it("境界値: 255 文字の名前はそのまま、256 文字なら 255 文字に切り詰めて登録する", async () => {
    const at255 = "あ".repeat(255);
    const first = uniqueEmail();
    await open(async () => at255, await sign(first));
    expect(await findUserByEmail(db, first)).toMatchObject({ name: at255 });

    const second = uniqueEmail();
    await open(async () => `${at255}い`, await sign(second));
    expect(await findUserByEmail(db, second)).toMatchObject({ name: at255 });
  });

  it("ローカル（ENVIRONMENT=local）では、DEV_USER_EMAIL の利用者を、メールアドレスを名前にして登録する", async () => {
    const email = uniqueEmail("dev");
    const res = await app.request(
      "http://localhost:8787/",
      {},
      { ...env, ENVIRONMENT: "local", DEV_USER_EMAIL: email },
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(email);
    expect(await findUserByEmail(db, email)).toMatchObject({ name: email });
  });
});

describe("AC-32: Access の認証を通っていないリクエストには、画面を返さない", () => {
  it.each([
    ["JWT がない", null],
    ["JWT が正しくない", "not-a-jwt"],
  ])("権限: %s なら 403 になり、利用者も登録されない", async (_case, token) => {
    const before = await userCount();
    const res = await open(async () => "菊地", token);
    expect(res.status).toBe(403);
    expect(await userCount()).toBe(before);
  });

  it("権限: 別の鍵で署名された JWT なら 403 になり、利用者も登録されない", async () => {
    const other = (await generateKeyPair("RS256")).privateKey;
    const email = uniqueEmail();
    const res = await open(async () => "菊地", await sign(email, other));
    expect(res.status).toBe(403);
    expect(await findUserByEmail(db, email)).toBeNull();
  });
});

describe("userNameFrom", () => {
  it("表示名の前後の空白を削る", () => {
    expect(userNameFrom(" 菊地 ", "a@example.com")).toBe("菊地");
  });
});
