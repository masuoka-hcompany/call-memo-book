// 利用者の名前（仕様書 F-10）。DB に触らない。

import { truncateChars } from "./text.ts";

// users.name の上限（DB の CHECK と同じ）
export const USER_NAME_MAX_LENGTH = 255;

// 登録する名前：表示名の前後の空白を削り、空ならメールアドレスにする。255 文字を超える分は切り詰める
export function userNameFrom(displayName: string | null, email: string): string {
  const trimmed = displayName?.trim() ?? "";
  return truncateChars(trimmed === "" ? email : trimmed, USER_NAME_MAX_LENGTH);
}
