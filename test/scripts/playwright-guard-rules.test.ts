import { describe, expect, it } from "vitest";
import { checkTool, type Decision } from "../../scripts/playwright-guard-rules";

function decide(action: string, input: Record<string, unknown> = {}): Decision {
  return checkTool(`mcp__playwright__${action}`, input).decision;
}

describe("AC-6: 確認なしで実行する操作", () => {
  it.each(["http://localhost:8787/", "http://localhost:8791/companies", "http://localhost:8787/__styleguide?x=1#top"])(
    "開発サーバーを開く：%s",
    (url) => {
      expect(decide("browser_navigate", { url })).toBe("allow");
      expect(decide("browser_tabs", { action: "new", url })).toBe("allow");
    },
  );

  it("URL のない新しいタブ", () => {
    expect(decide("browser_tabs", { action: "new" })).toBe("allow");
  });

  it.each(["list", "select", "close"])("タブの操作：%s", (action) => {
    expect(decide("browser_tabs", { action, index: 0 })).toBe("allow");
  });

  it.each([
    "browser_click",
    "browser_type",
    "browser_fill_form",
    "browser_press_key",
    "browser_hover",
    "browser_select_option",
    "browser_handle_dialog",
    "browser_wait_for",
    "browser_navigate_back",
    "browser_resize",
  ])("開いた画面の中の操作：%s", (action) => {
    expect(decide(action, { element: "会社の行", target: "e12" })).toBe("allow");
  });

  it.each([
    "browser_snapshot",
    "browser_take_screenshot",
    "browser_find",
    "browser_console_messages",
    "browser_network_requests",
    "browser_network_request",
  ])("名前を指定しない読み取り・スクリーンショット：%s", (action) => {
    expect(decide(action)).toBe("allow");
  });

  it.each(["styleguide.png", ".playwright-mcp/styleguide.png", "s-01/companies.png"])(
    "保存先が .playwright-mcp/ の中に収まるファイル名：%s",
    (filename) => {
      expect(decide("browser_take_screenshot", { filename })).toBe("allow");
      expect(decide("browser_snapshot", { filename })).toBe("allow");
    },
  );
});

describe("AC-6: 実行のたびに人に確認を出す操作", () => {
  it.each([
    "https://example.com/",
    "http://localhost.example.com/",
    "http://localhost@example.com/",
    "http://user:pass@localhost:8787/",
    "https://localhost:8787/",
    "http://127.0.0.1:8787/",
    "file:///app/.env",
    "localhost:8787",
    "URL ではない",
    "",
  ])("localhost 以外の URL を開く：%s", (url) => {
    expect(decide("browser_navigate", { url })).toBe("ask");
    expect(decide("browser_tabs", { action: "new", url })).toBe("ask");
  });

  it("URL のない browser_navigate", () => {
    expect(decide("browser_navigate")).toBe("ask");
  });

  it.each(["browser_evaluate", "browser_file_upload", "browser_drop"])(
    "コードの実行・ファイルを渡す操作：%s",
    (action) => {
      expect(decide(action, { function: "() => 1", paths: ["/app/.env"] })).toBe("ask");
    },
  );

  it.each(["browser_drag", "browser_close", "browser_emulate_media", "browser_install", "browser_new_tool"])(
    "ここに挙げていない操作：%s",
    (action) => {
      expect(decide(action)).toBe("ask");
    },
  );

  it("知らない browser_tabs の操作", () => {
    expect(decide("browser_tabs", { action: "duplicate" })).toBe("ask");
  });

  it.each([
    "/app/src/index.ts",
    "../src/index.ts",
    ".playwright-mcp/../package.json",
    "a/../../b.png",
    "..\\b.png",
    "",
  ])("保存先が .playwright-mcp/ の外になりうるファイル名：%s", (filename) => {
    expect(decide("browser_take_screenshot", { filename })).toBe("ask");
    expect(decide("browser_console_messages", { filename })).toBe("ask");
  });

  it("文字列でないファイル名", () => {
    expect(decide("browser_snapshot", { filename: ["a.png"] })).toBe("ask");
  });

  it("Playwright MCP 以外の操作の名前", () => {
    expect(checkTool("mcp__other__browser_click", {}).decision).toBe("ask");
  });
});

describe("AC-6: 拒否する操作", () => {
  it("browser_run_code_unsafe", () => {
    expect(decide("browser_run_code_unsafe", { code: "async (page) => {}" })).toBe("deny");
  });
});

describe("AC-6: 判定の理由", () => {
  it("理由に操作の名前と URL を入れる", () => {
    expect(checkTool("mcp__playwright__browser_navigate", { url: "https://example.com/" }).reason).toContain(
      "https://example.com/",
    );
  });
});
