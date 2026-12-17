// 手元のフック（scripts/guard-playwright.ts）の判定。ブラウザにもファイルにも触らない（単体テスト：test/scripts/playwright-guard-rules.test.ts）。
//
// Playwright MCP（.mcp.json の playwright）の操作ごとに、確認なしで実行するか（allow）、人に確認を出すか（ask）、
// 拒否するか（deny）を決める（親イシュー #47 の AC-6）。
// - 開発サーバー（http://localhost の任意のポート）を開く操作、開いた画面の中の操作、画面・コンソール・通信の読み取りは allow
// - localhost 以外を開く操作、ページの中でコードを実行する操作、ファイルを渡す操作、ここに挙げていない操作は ask
// - browser_run_code_unsafe は deny
// - ファイル名（filename）を渡す操作は、保存先が出力先（.playwright-mcp/）の外になりうるなら ask
//
// 歯止めであって、守りの境界ではない。迷うものは、確認を出す側に倒す。
// 設定（.claude/settings.json）の deny・ask にも同じものを書いてある（フックが動かなかったときのため）。

export type Decision = "allow" | "ask" | "deny";
export type Verdict = { decision: Decision; reason: string };

/** Claude Code での Playwright MCP の操作の名前の頭（サーバー名は .mcp.json の playwright） */
export const TOOL_PREFIX = "mcp__playwright__";

/** 開いた画面の中の操作（クリック、入力、キー入力、マウスを重ねる、プルダウンの選択、ダイアログの応答、待つ、戻る、画面の大きさの変更） */
const IN_PAGE_ACTIONS = new Set([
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
]);

/** 画面・コンソール・通信の読み取りと、スクリーンショット（filename を渡せる） */
const READ_ACTIONS = new Set([
  "browser_snapshot",
  "browser_take_screenshot",
  "browser_find",
  "browser_console_messages",
  "browser_network_requests",
  "browser_network_request",
]);

/** 実行のたびに人に確認を出す操作（コードの実行、ファイルを渡す操作） */
const ASK_ACTIONS = new Set(["browser_evaluate", "browser_file_upload", "browser_drop"]);

const DENY_ACTIONS = new Set(["browser_run_code_unsafe"]);

const allow = (reason: string): Verdict => ({ decision: "allow", reason });
const ask = (reason: string): Verdict => ({ decision: "ask", reason });

/** 開発サーバー（http://localhost。ポートは問わない）の URL か。127.0.0.1 やユーザー名付きの URL は含めない */
export function isDevServerUrl(url: unknown): boolean {
  if (typeof url !== "string") return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === "http:" && parsed.hostname === "localhost" && parsed.username === "" && parsed.password === ""
  );
}

/**
 * 保存先が出力先（.playwright-mcp/）の中に収まるファイル名か。
 * Playwright MCP は、filename を出力先を基準に解決する。相対パスで「..」を含まなければ、出力先の外に出ない
 */
export function isInsideOutputDir(filename: string): boolean {
  if (filename === "" || filename.startsWith("/") || filename.includes("\\")) return false;
  return filename.split("/").every((segment) => segment !== "..");
}

function checkUrl(url: unknown, action: string): Verdict {
  return isDevServerUrl(url)
    ? allow(`${action}：開発サーバー（localhost）を開く`)
    : ask(`${action}：localhost 以外の URL（${String(url)}）を開く`);
}

/** Playwright MCP の操作（ツール名と引数）を判定する */
export function checkTool(toolName: string, input: Record<string, unknown>): Verdict {
  if (!toolName.startsWith(TOOL_PREFIX)) return ask(`Playwright MCP の操作ではない（${toolName}）`);
  const action = toolName.slice(TOOL_PREFIX.length);

  if (DENY_ACTIONS.has(action)) return { decision: "deny", reason: `${action} は使わない（任意のコードを実行できる）` };
  if (ASK_ACTIONS.has(action)) return ask(`${action} は、実行のたびに確認する`);

  if (action === "browser_navigate") return checkUrl(input.url, action);
  if (action === "browser_tabs") {
    if (input.action === "list" || input.action === "select" || input.action === "close") {
      return allow(`${action}：タブの一覧・選択・終了`);
    }
    if (input.action === "new") {
      return input.url === undefined ? allow(`${action}：URL のない新しいタブ`) : checkUrl(input.url, action);
    }
    return ask(`${action}：知らない操作（${String(input.action)}）`);
  }

  if (IN_PAGE_ACTIONS.has(action)) return allow(`${action}：開いた画面の中の操作`);
  if (READ_ACTIONS.has(action)) {
    const filename = input.filename;
    if (filename === undefined) return allow(`${action}：画面などの読み取り`);
    if (typeof filename === "string" && isInsideOutputDir(filename)) {
      return allow(`${action}：画面などの読み取り（保存先は .playwright-mcp/ の中）`);
    }
    return ask(`${action}：保存先（${String(filename)}）が .playwright-mcp/ の外になりうる`);
  }

  return ask(`${action} は、確認なしで実行する操作に挙げていない`);
}
