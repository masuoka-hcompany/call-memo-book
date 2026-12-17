// アプリ全体の守り（CSRF、Access の設定がないときの拒否）

import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import app from "../src/index.tsx";

const BASE = "http://localhost:8787";

describe("アプリ全体", () => {
  it("別オリジンからの POST は拒否する（CSRF 対策）", async () => {
    const res = await app.request(
      `${BASE}/companies`,
      { method: "POST", body: new URLSearchParams({ name: "x" }), headers: { Origin: "https://evil.example" } },
      { ...env, ENVIRONMENT: "local" },
    );
    expect(res.status).toBe(403);
  });

  it("Access 設定値が未設定のデプロイ環境では、Worker 全体がリクエストを拒否する", async () => {
    // vitest.config.ts で ENVIRONMENT=test・Access 設定値は空にしている
    const res = await exports.default.fetch("https://app.example.workers.dev/");
    expect(res.status).toBe(500);
  });
});
