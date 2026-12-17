// Claude Code のフック（.claude/settings.json の PreToolUse、Playwright MCP の操作のとき）から呼ばれる。
// 操作ごとに、確認なしで実行するか・人に確認を出すか・拒否するかを決める。判定は scripts/playwright-guard-rules.ts
//
// 標準入力には、フックの情報が JSON で渡される（操作の名前は tool_name、引数は tool_input）。
// 判定は標準出力に JSON で返す（hookSpecificOutput.permissionDecision）。
// 入力を読めないときは止める（終了コード 2。歯止めが黙って外れないように）。

import { readFileSync } from "node:fs";
import { checkTool, type Verdict } from "./playwright-guard-rules.ts";

function block(reason: string): never {
  process.stderr.write(`この操作は手元のフック（scripts/guard-playwright.ts）で止めました：${reason}\n`);
  process.exit(2);
}

let input: { tool_name?: unknown; tool_input?: unknown };
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  block("フックの入力を読めませんでした");
}

const toolName = input.tool_name;
const toolInput = input.tool_input;
if (typeof toolName !== "string" || typeof toolInput !== "object" || toolInput === null) {
  block("フックの入力に、操作の名前か引数がありません");
}

let verdict: Verdict;
try {
  verdict = checkTool(toolName, toolInput as Record<string, unknown>);
} catch (error) {
  verdict = { decision: "ask", reason: `判定の途中で失敗しました（${String(error)}）` };
}

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: verdict.decision,
      permissionDecisionReason: `scripts/guard-playwright.ts：${verdict.reason}`,
    },
  }),
);
