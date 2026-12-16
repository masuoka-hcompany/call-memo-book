// /__styleguide：部品の見本（開発用。ENVIRONMENT=local のときだけ表示し、デプロイ先では 404 にする）
// ルールは docs/design.md。hover・focus は、実際に操作して確かめる。

import { Hono } from "hono";
import type { Child } from "hono/jsx";
import type { AppEnv } from "../types.ts";
import { AppLayout } from "../views/AppLayout.tsx";
import { DeleteButton, SelectField, TextAreaField, TextField } from "../views/components.tsx";
import { LABELS } from "../views/labels.ts";
import { SAVE_LABEL } from "../views/messages.ts";

export const styleguide = new Hono<AppEnv>();

function Section({ title, children }: { title: string; children: Child }) {
  return (
    <section class="mb-12">
      <h2 class="mb-4 border-b-2 border-base-content pb-1 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

styleguide.get("/__styleguide", (c) => {
  if (c.env.ENVIRONMENT !== "local") return c.notFound();

  return c.html(
    <AppLayout title="スタイルガイド" nav="companies" userName={c.var.userEmail} flash="会社を登録しました">
      <Section title="検索欄">
        <form class="flex max-w-2xl gap-2" novalidate onsubmit="return false">
          <input type="search" class="input w-full" aria-label="検索" value="まい" />
          <button type="submit" class="btn btn-plain">
            {LABELS.search}
          </button>
        </form>
      </Section>

      <Section title="入力欄">
        <form novalidate onsubmit="return false">
          <TextField name="name" label="会社名" value="マイナビ" />
          <TextField
            name="kana"
            label="会社名のよみがな"
            value="マイナビ"
            errors={["会社名のよみがなはひらがなで入力してください"]}
          />
          <SelectField
            name="recipient"
            label="宛先"
            value=""
            options={[
              { value: "1", label: "菊地" },
              { value: "2", label: "社長" },
            ]}
          />
          <TextAreaField name="memo" label="メモ" value="採用媒体" />
          <button type="submit" class="btn btn-primary">
            {SAVE_LABEL}
          </button>
        </form>
      </Section>

      <Section title="ボタン（主要・通常・補助・無効）">
        <div class="flex gap-4">
          <button type="button" class="btn btn-primary">
            主要
          </button>
          <button type="button" class="btn btn-plain">
            通常
          </button>
          <button type="button" class="btn btn-quiet">
            補助
          </button>
          <button type="button" class="btn btn-plain" disabled>
            無効
          </button>
        </div>
      </Section>

      <Section title="確認ダイアログ">
        {/* 見本なので「削除する」は送信せずに閉じる */}
        <DeleteButton id="styleguide-delete" target="company" action={null} />
      </Section>

      <Section title="一覧">
        <table class="w-full">
          <thead>
            <tr class="border-b border-base-300 text-left text-sm text-secondary">
              <th class="py-2 pr-4 font-normal">会社名</th>
              <th class="py-2 pr-4 font-normal">よみがな</th>
              <th class="py-2 font-normal">担当者数</th>
            </tr>
          </thead>
          <tbody>
            <tr class="border-b border-base-300">
              <td class="py-2 pr-4">マイナビ</td>
              <td class="py-2 pr-4">まいなび</td>
              <td class="tabular py-2">2</td>
            </tr>
          </tbody>
        </table>
      </Section>
    </AppLayout>,
  );
});
