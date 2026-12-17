// S-06 会社詳細の本文（見出し・完了メッセージは AppLayout が出す）。文言は docs/screens/S-06.md
// 担当者一覧と宛先ごとの取次可否、「編集」「削除」は、それぞれのイシューで足す

import { COMPANY_FIELD_LABELS } from "../domain/company.ts";
import { formatJst } from "../domain/datetime.ts";
import { displayName } from "../domain/text.ts";
import type { CompanyDetail } from "../repo/companies.ts";

// 会社の情報の項目名（F-06・8.1）
const DETAIL_LABELS = {
  ...COMPANY_FIELD_LABELS,
  updatedBy: "更新者",
  updatedAt: "更新日時",
} as const;

export function CompanyDetailPage({ company }: { company: CompanyDetail }) {
  return (
    <dl class="grid max-w-3xl grid-cols-[10rem_1fr] gap-x-6 gap-y-3">
      <dt class="text-sm text-secondary">{DETAIL_LABELS.name}</dt>
      <dd>{displayName(company)}</dd>
      <dt class="text-sm text-secondary">{DETAIL_LABELS.kana}</dt>
      <dd>{company.kana}</dd>
      <dt class="text-sm text-secondary">{DETAIL_LABELS.phone}</dt>
      <dd class="tabular">{company.phone}</dd>
      <dt class="text-sm text-secondary">{DETAIL_LABELS.memo}</dt>
      <dd class="whitespace-pre-wrap">{company.memo}</dd>
      <dt class="text-sm text-secondary">{DETAIL_LABELS.updatedBy}</dt>
      <dd>{company.updated_by_name}</dd>
      <dt class="text-sm text-secondary">{DETAIL_LABELS.updatedAt}</dt>
      <dd class="tabular">{formatJst(company.updated_at)}</dd>
    </dl>
  );
}
