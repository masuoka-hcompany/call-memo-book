import { describe, expect, it } from "vitest";
import { formatJst } from "../../src/domain/datetime.ts";

describe("formatJst", () => {
  it("UTC の日時を、日本時間の「2026/11/05 14:30」の形にする", () => {
    expect(formatJst("2026-11-05T05:30:00.000Z")).toBe("2026/11/05 14:30");
    expect(formatJst(new Date("2026-11-05T05:30:59.999Z"))).toBe("2026/11/05 14:30");
  });

  it("日本時間で日付・月・年が変わる時刻と、ゼロ埋め", () => {
    expect(formatJst("2026-12-31T15:00:00.000Z")).toBe("2027/01/01 00:00");
    expect(formatJst("2026-01-01T00:05:00.000Z")).toBe("2026/01/01 09:05");
  });
});
