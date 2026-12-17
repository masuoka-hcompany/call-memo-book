// S-07 会社登録・編集の本文（見出しは AppLayout が出す）。文言は docs/screens/S-07.md
// 登録と編集で同じ画面を使う（見出しも同じ「会社登録・編集」。Q-M16）。入力をやめるボタンは置かない（Q-M15）

import { COMPANY_FIELD_LABELS, type CompanyField, type CompanyInput } from "../domain/company.ts";
import type { FieldErrors } from "../domain/validation.ts";
import { TextAreaField, TextField } from "./components.tsx";
import { SAVE_LABEL } from "./messages.ts";

type Props = {
  // 送信先（登録：/companies/new）
  action: string;
  // 欄に入れる値（エラーのときは、送られてきた値をそのまま）
  values: CompanyInput;
  errors?: FieldErrors<CompanyField>;
};

export function CompanyFormPage({ action, values, errors = {} }: Props) {
  const L = COMPANY_FIELD_LABELS;
  return (
    // ブラウザの入力チェックは使わない（novalidate。required・maxlength・pattern を付けない）
    <form method="post" action={action} novalidate>
      <TextField name="name" label={L.name} value={values.name} errors={errors.name} />
      <TextField name="kana" label={L.kana} value={values.kana} errors={errors.kana} />
      <TextField name="phone" label={L.phone} value={values.phone} errors={errors.phone} />
      <TextAreaField name="memo" label={L.memo} value={values.memo} errors={errors.memo} />
      <button type="submit" class="btn btn-primary">
        {SAVE_LABEL}
      </button>
    </form>
  );
}
