// 仕様書の文言のうち、複数の画面で使うもの。言い換えない（docs/spec.md 6章・7.1）。

// 削除の確認ダイアログ
export const CONFIRM_DELETE_MESSAGES = {
  memo: "この取次メモを削除しますか？", // F-04
  company: "この会社を削除しますか？ 所属する担当者も削除されます", // F-06
  contact: "この担当者を削除しますか？", // F-07
  recipient: "この宛先を削除しますか？", // F-09
} as const;

// ボタン名
export const SAVE_LABEL = "保存";
export const NEW_LABEL = "新規登録"; // S-05
export const DELETE_LABEL = "削除";
export const DELETE_CONFIRM_LABEL = "削除する";
export const DELETE_CANCEL_LABEL = "キャンセル"; // docs/questions.md Q-M03

// 完了メッセージ（仕様書 6章の各機能の「出力・表示」）。setFlash（src/routes/page.tsx）にはキーを渡す
export const FLASH_MESSAGES = {
  companyCreated: "会社を登録しました", // F-06
} as const;
export type FlashKey = keyof typeof FLASH_MESSAGES;

// 会社が 0 件のとき、削除済み・存在しない会社を開いたとき（仕様書 7.3・F-06）
export const COMPANY_NOT_FOUND_MESSAGE = "該当する会社が見つかりません";
