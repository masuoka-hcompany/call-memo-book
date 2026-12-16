// メニュー（仕様書 7.1。全画面の上部に、全員に表示する）。URL は仕様書に定めがなく、モックと同じにしている

export type NavKey = "search" | "memos" | "companies" | "recipients";

export const MENU: { key: NavKey; label: string; href: string }[] = [
  { key: "search", label: "相手検索", href: "/" },
  { key: "memos", label: "取次メモ一覧", href: "/memos" },
  { key: "companies", label: "会社一覧", href: "/companies" },
  { key: "recipients", label: "宛先一覧", href: "/recipients" },
];
