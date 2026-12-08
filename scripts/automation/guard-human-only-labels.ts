// 人間のみのラベルの見張り（docs/operation-rules.md の「自動化の第1段階」）。
// ワークフロー：.github/workflows/human-only-labels.yml（イシューにラベルが付いたとき）
//
// 承認:仕様・承認:分割・ステータス:受け入れ検証中 を、人以外（bot・アプリ）が付けたら外し、コメントで知らせる。
// 人以外かどうかは、ユーザー名ではなくイベントのユーザー種別（sender.type）で決める。
// Claude Code の操作は人の名義になるので、ここでは見分けられない（手元のフックで止める）。

import { GitHub, readEvent } from "./github.ts";
import { HUMAN_ONLY_LABELS } from "./parse.ts";

type Event = {
  issue: { number: number };
  label?: { name: string };
  sender: { login: string; type: string };
};

const event = readEvent<Event>();
const label = event.label?.name ?? "";
if (!HUMAN_ONLY_LABELS.includes(label) || event.sender.type === "User") {
  console.log(`「${label}」を ${event.sender.type} が付けた。何もしない`);
  process.exit(0);
}

const gh = new GitHub();
const n = event.issue.number;
await gh.removeLabel(n, label);
await gh.comment(
  n,
  [
    `「${label}」は人間だけが付けるラベルなので外しました(GitHub Actions)。`,
    `付けたのは \`${event.sender.login}\`(種別: ${event.sender.type})です。必要なら、承認する人が自分で付け直してください。`,
  ].join("\n"),
);
