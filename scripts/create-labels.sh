#!/usr/bin/env bash
# scripts/create-labels.sh  ラベルはここからだけ作成する
set -euo pipefail

create() { gh label create "$1" --description "$2" --color "$3" --force; }

# 親イシュー
create "ステータス:要件整理中"     "背景・受け入れ条件を整理中"                   "c5def5"
create "ステータス:仕様レビュー中" "仕様をレビュー中(承認前)"                     "c5def5"
create "ステータス:分割確認中"     "仕様承認済み。分割プランの作成と第三者の確認" "fbca04"
create "ステータス:開発中"         "サブイシューを開発中"                         "1d76db"
create "ステータス:受け入れ検証中" "第三者が受け入れ検証中。人間のみ付与"         "fbca04"

# サブイシュー
create "作業:依存待ち"     "依存するPRのマージ待ち"   "ededed"
create "作業:着手可"       "着手できる"               "bfd4f2"
create "作業:プラン確認中" "実装プランの承認待ち"     "fbca04"
create "作業:実装待ち"     "実装プランの承認済み。実装の開始待ち" "bfd4f2"
create "作業:実装中"       "実装中(ドラフトPRあり)" "1d76db"
create "作業:レビュー待ち" "実装済み。作者の確認と依頼者のレビュー待ち" "fbca04"

# 目印(ステータスとは別に付ける)
create "要判断"     "人間の判断待ち"                             "d93f0b"
create "ブロック中" "外部要因で停止中"                           "b60205"
create "引き継ぎ"   "担当交代予定。引き継ぎメモあり"             "5319e7"
create "承認:仕様"  "承認者が仕様を承認した。人間のみ付与"       "0e8a16"
create "承認:分割"  "第三者が分割プランを確認した。人間のみ付与" "0e8a16"
