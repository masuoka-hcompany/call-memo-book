import { describe, expect, it } from "vitest";
import { userNameFrom } from "../../src/domain/user.ts";

const EMAIL = "kikuchi@example.com";

describe("userNameFrom（AC-31）", () => {
  it("表示名の前後の空白を削る", () => {
    expect(userNameFrom(" 菊地 ", EMAIL)).toBe("菊地");
  });

  it.each([
    ["取れない", null],
    ["空", ""],
    ["空白だけ", " 　\t"],
  ])("表示名が%sなら、メールアドレスにする", (_case, displayName) => {
    expect(userNameFrom(displayName, EMAIL)).toBe(EMAIL);
  });

  it("境界値: 255 文字はそのまま、256 文字なら 255 文字に切り詰める", () => {
    const at255 = "あ".repeat(255);
    expect(userNameFrom(at255, EMAIL)).toBe(at255);
    expect(userNameFrom(`${at255}い`, EMAIL)).toBe(at255);
  });
});
