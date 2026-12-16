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
export const DELETE_LABEL = "削除";
export const DELETE_CONFIRM_LABEL = "削除する";
export const DELETE_CANCEL_LABEL = "キャンセル"; // docs/questions.md Q-M03
