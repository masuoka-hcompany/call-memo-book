#!/usr/bin/env bash
# サブイシュー用の worktree を、統合ブランチから作る（docs/operation-rules.md の「並行開発」）。
#
#   scripts/worktree-new.sh <親番号> <サブ番号>                 統合ブランチ origin/feature/<親番号>-* から作る
#   scripts/worktree-new.sh <親番号> <サブ番号> --create <名前>  統合ブランチがなければ、最新の main から feature/<親番号>-<名前> を作って push する
#   scripts/worktree-new.sh <親番号> <サブ番号> --base-main       統合ブランチを使わない（サブイシューが 1 つだけのイシュー）
#
# 作るもの：.claude/worktrees/<親番号>-<サブ番号>（ブランチ feat/<親番号>-<サブ番号>）
# リモートに feat/<親番号>-<サブ番号> がすでにあるとき（引き継ぎ）は、そのブランチから作る。
# 作ったあとに、.worktreeinclude のファイルのコピー、依存パッケージのインストール、ローカル D1 のマイグレーションまで行う。
#
# 開発用コンテナの中で、メインの作業ディレクトリ（/app）から実行する。
# git は worktree の場所を絶対パスで記録するので、コンテナの中とホストで混ぜると壊れる。
set -euo pipefail

usage() {
  sed -n '2,7p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}
fail() {
  echo "エラー: $*" >&2
  exit 1
}

[ "$#" -ge 2 ] || usage
parent="$1"
sub="$2"
shift 2
create_name=""
base_main=false
while [ "$#" -gt 0 ]; do
  case "$1" in
    --create)
      [ "$#" -ge 2 ] || usage
      create_name="$2"
      shift 2
      ;;
    --base-main)
      base_main=true
      shift
      ;;
    *) usage ;;
  esac
done

[[ "$parent" =~ ^[0-9]+$ ]] || fail "親番号は数字で指定してください: $parent"
[[ "$sub" =~ ^[0-9]+$ ]] || fail "サブ番号は数字で指定してください: $sub"
if [ -n "$create_name" ] && ! [[ "$create_name" =~ ^[a-z0-9][a-z0-9-]*$ ]]; then
  fail "統合ブランチの名前は、英小文字・数字・ハイフンで指定してください: $create_name"
fi
if [ -n "$create_name" ] && $base_main; then
  fail "--create と --base-main は同時に指定できません"
fi

# --- 実行する場所の確認 ---
[ -f /.dockerenv ] || fail "開発用コンテナの中で実行してください（worktree はコンテナの中だけで作る・使う・消す）"
repo_root="$(git rev-parse --show-toplevel)"
common_dir="$(cd "$repo_root" && git rev-parse --path-format=absolute --git-common-dir)"
[ "$common_dir" = "$repo_root/.git" ] || fail "メインの作業ディレクトリから実行してください（worktree の中からは作らない）"
cd "$repo_root"

name="${parent}-${sub}"
dir=".claude/worktrees/${name}"
branch="feat/${parent}-${sub}"
[ -e "$dir" ] && fail "$dir はすでにあります"
git show-ref --verify --quiet "refs/heads/${branch}" && fail "ローカルにブランチ ${branch} がすでにあります（git worktree list で確かめてください）"

echo "==> git fetch"
git fetch origin --prune --quiet

# --- 分岐元を決める ---
if git show-ref --verify --quiet "refs/remotes/origin/${branch}"; then
  # 引き継ぎ：作業ブランチがリモートにある
  echo "==> リモートの ${branch} から worktree を作ります（引き継ぎ）"
  git worktree add --track -b "$branch" "$dir" "origin/${branch}"
else
  if $base_main; then
    base="origin/main"
  else
    mapfile -t found < <(git for-each-ref --format='%(refname:strip=2)' "refs/remotes/origin/feature/${parent}-*")
    if [ "${#found[@]}" -eq 0 ]; then
      [ -n "$create_name" ] || fail "統合ブランチ origin/feature/${parent}-* がありません。作るときは --create <名前> を付けてください"
      echo "==> 統合ブランチ feature/${parent}-${create_name} を、最新の main から作って push します"
      git push origin "origin/main:refs/heads/feature/${parent}-${create_name}"
      git fetch origin --quiet
      found=("origin/feature/${parent}-${create_name}")
    elif [ "${#found[@]}" -gt 1 ]; then
      fail "統合ブランチが複数あります: ${found[*]}"
    elif [ -n "$create_name" ] && [ "${found[0]}" != "origin/feature/${parent}-${create_name}" ]; then
      fail "統合ブランチはすでにあります: ${found[0]}（--create は付けずに実行してください）"
    fi
    base="${found[0]}"
  fi
  echo "==> ${base} から ${branch} を作ります"
  # 追跡先を統合ブランチにしない（最初の push で git push -u origin ${branch} とする）
  git worktree add --no-track -b "$branch" "$dir" "$base"
fi

# --- git 管理外で必要なファイルのコピー（.worktreeinclude） ---
if [ -f .worktreeinclude ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    path="${line%%#*}"
    path="$(echo "$path" | xargs)"
    [ -n "$path" ] || continue
    if [ ! -f "$path" ]; then
      echo "    (スキップ) $path はありません"
      continue
    fi
    # git 管理下のファイルは worktree にすでにあるので、コピーしない
    if ! git check-ignore -q "$path"; then
      echo "    (スキップ) $path は git 管理外ではありません"
      continue
    fi
    mkdir -p "$dir/$(dirname "$path")"
    cp -p "$path" "$dir/$path"
    echo "    コピー: $path"
  done <.worktreeinclude
fi

# --- 依存パッケージとローカル D1 ---
echo "==> 依存パッケージのインストールと、ローカル D1 のマイグレーション"
(cd "$dir" && node scripts/ensure-deps.ts && npm run db:migrate:local)

# --- 開発サーバーのポート ---
# メインは 8787（デバッガは 9229）。worktree には 8788〜8799 のうち、ほかの worktree が使っていない番号を割り当て、
# デバッガのポートは、その番号 + 442（8788 → 9230）にする。
# .claude/worktrees/<名前>.port に記録する（worktree を消したら、この番号は空きとして扱う）
port=""
for candidate in $(seq 8788 8799); do
  used=false
  for f in .claude/worktrees/*.port; do
    [ -e "$f" ] || continue
    [ -d "${f%.port}" ] || continue
    [ "$(cat "$f")" = "$candidate" ] && used=true
  done
  if ! $used; then
    port="$candidate"
    break
  fi
done
[ -n "$port" ] || fail "空いているポートがありません（.claude/worktrees/*.port を確かめてください）"
echo "$port" >".claude/worktrees/${name}.port"
inspector_port=$((port + 442))

cat <<MSG

worktree を作りました: $dir（ブランチ ${branch}）
  開発サーバー: cd $dir && PORT=${port} INSPECTOR_PORT=${inspector_port} npm run dev
  最初の push: git push -u origin ${branch}
  片付け:       git worktree remove $dir && rm .claude/worktrees/${name}.port
MSG
