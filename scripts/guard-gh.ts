// Claude Code のフック（.claude/settings.json の PreToolUse、Bash のとき）から呼ばれる。
// 実行する前のコマンドを調べ、人間だけが行う gh の操作なら止める。判定は scripts/gh-guard-rules.ts
//
// 標準入力には、フックの情報が JSON で渡される（コマンドは tool_input.command、作業フォルダは cwd）。
// 止めるときは終了コード 2 で終わり、理由を標準エラーに書く（Claude Code はコマンドを実行せず、理由を Claude に返す）。
// 入力を読めないときも止める（歯止めが黙って外れないように）。

import { readFileSync } from "node:fs";
import path from "node:path";
import { checkCommand } from "./gh-guard-rules.ts";

function block(reason: string, fixable = false): never {
  const next = fixable
    ? "本文を直してから、もう一度実行してください。"
    : "別の書き方で通そうとせず、必要なら人間に頼んでください。";
  process.stderr.write(`このコマンドは手元のフック（scripts/guard-gh.ts）で止めました：${reason}\n${next}\n`);
  process.exit(2);
}

let input: { tool_input?: { command?: unknown }; cwd?: unknown };
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  block("フックの入力を読めませんでした");
}

const command = input.tool_input?.command;
if (typeof command !== "string") process.exit(0);
const cwd = typeof input.cwd === "string" ? input.cwd : process.cwd();

const verdict = checkCommand(command, (file) => {
  try {
    return readFileSync(path.resolve(cwd, file), "utf8");
  } catch {
    return undefined;
  }
});

if (verdict.block) block(verdict.reason, verdict.fixable === true);
