// S-05 会社一覧の本文：検索欄、「新規登録」、一覧（会社名・よみがな・担当者数）。文言は docs/screens/S-05.md
// 行のどこを押しても会社詳細を開く（Q-M40）。会社名のリンクの ::after を行全体に重ねる（JavaScript は使わない）

import { displayName } from "../domain/text.ts";
import type { CompanyListItem } from "../repo/companies.ts";
import { LABELS } from "./labels.ts";
import { COMPANY_NOT_FOUND_MESSAGE, NEW_LABEL } from "./messages.ts";

type Props = {
  // 検索欄に残す語（入力どおり）
  keyword: string;
  companies: CompanyListItem[];
};

export function CompanyListPage({ keyword, companies }: Props) {
  return (
    <>
      <div class="mb-6 flex items-center justify-between gap-6">
        <form method="get" action="/companies" class="flex w-full max-w-2xl gap-2" novalidate>
          <input type="search" name="q" value={keyword} class="input w-full" aria-label={LABELS.search} />
          <button type="submit" class="btn btn-plain">
            {LABELS.search}
          </button>
        </form>
        <a href="/companies/new" class="btn btn-primary">
          {NEW_LABEL}
        </a>
      </div>
      {companies.length === 0 ? (
        <p>{COMPANY_NOT_FOUND_MESSAGE}</p>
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
              <tr class="relative cursor-pointer border-b border-base-300 hover:bg-base-200">
                <td class="py-2 pr-4">
                  <a href={`/companies/${company.id}`} class="after:absolute after:inset-0">
                    {displayName(company)}
                  </a>
                </td>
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
