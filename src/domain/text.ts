// 文字列の扱い（仕様書 6章「入力の共通の決まり」、AGENTS.md「仕様から来る決まり」）。DB に触らない。

// 空白（スペース・タブ・改行。全角スペースを含む）だけの文字列は、空とみなす
export function isEmpty(value: string): boolean {
  return value.trim() === "";
}

// 先頭から max 文字（全角・半角を区別せず 1 文字。コードポイント数で数える）までにする。サロゲートペアの途中では切らない
export function truncateChars(value: string, max: number): string {
  const chars = [...value];
  return chars.length <= max ? value : chars.slice(0, max).join("");
}

// 会社・担当者の表示名：名前が空なら、代わりによみがなを表示する（仕様書 F-06・F-07）
export function displayName({ name, kana }: { name: string; kana: string }): string {
  return name === "" ? kana : name;
}

// 文字数：全角・半角を区別せず 1 文字（コードポイント数）。改行も 1 文字（Q-M06）
export function countChars(value: string): number {
  return [...value].length;
}

// 改行を LF にそろえる。ブラウザはフォームの改行を CRLF で送るため、そのままだと改行を 2 文字と数えてしまう
export function normalizeNewlines(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}
