// S-05 会社一覧の本文：検索欄と一覧（会社名・よみがな・担当者数）。文言は docs/screens/S-05.md

import { displayName } from "../domain/text.ts";
import type { CompanyListItem } from "../repo/companies.ts";
import { LABELS } from "./labels.ts";

// 0件のとき（仕様書 7.3・F-06）
export const NO_COMPANIES_MESSAGE = "該当する会社が見つかりません";

type Props = {
  // 検索欄に残す語（入力どおり）
  keyword: string;
  companies: CompanyListItem[];
};

export function CompanyListPage({ keyword, companies }: Props) {
  return (
    <>
      <form method="get" action="/companies" class="mb-6 flex max-w-2xl gap-2" novalidate>
        <input type="search" name="q" value={keyword} class="input w-full" aria-label={LABELS.search} />
        <button type="submit" class="btn btn-plain">
          {LABELS.search}
        </button>
      </form>
      {companies.length === 0 ? (
        <p>{NO_COMPANIES_MESSAGE}</p>
      ) : (
        <table class="w-full">
          <thead>
            <tr class="border-b border-base-300 text-left text-sm text-secondary">
              <th class="py-2 pr-4 font-normal">会社名</th>
              <th class="py-2 pr-4 font-normal">よみがな</th>
              <th class="py-2 font-normal">担当者数</th>
            </tr>
          </thead>
          <tbody>
            {companies.map((company) => (
              <tr class="border-b border-base-300">
                <td class="py-2 pr-4">{displayName(company)}</td>
                <td class="py-2 pr-4">{company.kana}</td>
                <td class="tabular py-2">{company.contact_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
