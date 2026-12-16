// npm run db:seed:common:local
// 勉強会の共通ダミーデータ（seed/common/ の CSV）を変換し、ローカルの D1 に入れる。
// 7 テーブル（TABLES）の行をすべて消してから入れるので、何度実行しても同じ中身になる。items には触らない。
//
// 入れる先はローカルだけ（--local を固定し、ほかの引数は受け付けない）。
// 別の保存先で試すときは -- --persist-to <フォルダ>（wrangler の --persist-to と同じ）。
// 変換の決まりは scripts/common-seed-rules.ts。

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CSV_NAMES, type CsvName, convert, TABLES, toStatements } from "./common-seed-rules.ts";
import { DB_BINDING, fail, wranglerOutput } from "./lib.ts";

const CSV_DIR = "seed/common";

const args = process.argv.slice(2);
if (args.length > 0 && !(args.length === 2 && args[0] === "--persist-to" && args[1] && !args[1].startsWith("-"))) {
  fail("使える引数は --persist-to <フォルダ> だけです。入れる先はローカルの D1 に固定しています。");
}
const target = [DB_BINDING, "--local", ...args];

const names = readdirSync(CSV_DIR).filter((name) => name.endsWith(".csv"));
const missing = CSV_NAMES.filter((name) => !names.includes(name));
const unknown = names.filter((name) => !(CSV_NAMES as string[]).includes(name));
if (missing.length > 0) fail(`${CSV_DIR} に CSV がありません：${missing.join("、")}`);
if (unknown.length > 0) fail(`${CSV_DIR} に、変換の決まりがない CSV があります：${unknown.join("、")}`);

const csv = Object.fromEntries(
  CSV_NAMES.map((name) => [name, readFileSync(path.join(CSV_DIR, name), "utf8")]),
) as Record<CsvName, string>;
const { tables, errors, filled } = convert(csv);

if (errors.length > 0) {
  for (const e of errors) console.error(`  - ${CSV_DIR}/${e.file}:${e.line} ${e.message}`);
  fail("テーブルの制約に合わない行があるので、何も入れずに止めました。どう扱うかを人間が決めてください。");
}

console.log("CSV が空なので補った値：");
for (const f of filled) console.log(`  - ${f.file}:${f.line} ${f.column} =「${f.value}」（${f.reason}）`);
console.log(`\n注意：ローカルの D1 の次のテーブルの行をすべて消してから入れます：${TABLES.join("、")}`);

const tempDir = mkdtempSync(path.join(tmpdir(), "common-seed-"));
// fail は process.exit で終わり finally を通らないので、exit のときに消す
process.on("exit", () => rmSync(tempDir, { recursive: true, force: true }));
const sqlFile = path.join(tempDir, "seed.sql");
writeFileSync(sqlFile, `${toStatements(tables).join(";\n")};\n`);
try {
  // 1 文ごとの結果が長く、上の注意が流れてしまうので、標準出力は表示しない（エラーは標準エラーに出る）
  wranglerOutput(["d1", "execute", ...target, "--yes", `--file=${sqlFile}`]);
} catch {
  fail(
    "D1 に入れられませんでした（途中まで入ることはありません）。先に npm run db:migrate:local を実行したか確認してください。",
  );
}

const countSql = `SELECT ${TABLES.map((table) => `(SELECT COUNT(*) FROM ${table}) AS ${table}`).join(", ")}`;
const [result] = JSON.parse(wranglerOutput(["d1", "execute", ...target, "--json", "--command", countSql])) as {
  results: Record<string, number>[];
}[];
const counts = result?.results[0] ?? {};
console.log("\n件数（CSV から計算した件数 / D1 の件数）：");
for (const table of TABLES) console.log(`  ${table}: ${tables[table].length} / ${counts[table]}`);
if (TABLES.some((table) => counts[table] !== tables[table].length)) fail("件数が一致しません。");
console.log("\n共通ダミーデータを入れました。");
