// 日本時間（Asia/Tokyo）での日時の扱い。DB は UTC で持ち、Workers も UTC で動くので、表示のときに明示的に変換する。
// 日本には夏時間がないので、UTC+9 の固定で変換する。

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

// 画面の表示：「2026/11/05 14:30」（日本時間、分単位、ゼロ埋め。仕様書 7.1）
export function formatJst(value: Date | string): string {
  const time = typeof value === "string" ? new Date(value).getTime() : value.getTime();
  // 9 時間ずらした Date を UTC の getter で読む
  const d = new Date(time + JST_OFFSET_MS);
  return `${d.getUTCFullYear()}/${pad2(d.getUTCMonth() + 1)}/${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}
