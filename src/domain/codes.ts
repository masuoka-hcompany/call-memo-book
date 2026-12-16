// 区分の値（DB に入れるコード値）。画面の表記との対応は docs/db/README.md 1.1。
// DB の CHECK と合っていることは test/db/schema.test.ts が確かめる。

// 取次可否：つなぐ／つながない。「未設定」は行を持たないので、ここには入れない（読み出したあとの値は setting.ts の SETTING_VALUES）
export const STORED_SETTING_VALUES = ["connect", "decline"] as const;

// 取次メモの用件：折り返し希望／連絡があったことをお伝え希望／伝言希望
export const MEMO_PURPOSES = ["callback", "notify", "message"] as const;
export type MemoPurpose = (typeof MEMO_PURPOSES)[number];
