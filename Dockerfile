# workerd (wrangler dev / vitest) は glibc が必要なため、Alpine ではなく Debian 系を使う
FROM node:24-bookworm-slim

# gh（GitHub CLI）は、GitHub 公式の apt リポジトリから入れる
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl git python3 \
  && install -d -m 0755 /etc/apt/keyrings \
  && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
    -o /etc/apt/keyrings/githubcli-archive-keyring.gpg \
  && chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
  && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
    > /etc/apt/sources.list.d/github-cli.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends gh \
  && rm -rf /var/lib/apt/lists/*

# claude コマンド（Claude Code の CLI）。VS Code の拡張機能と同じ版に固定する
# 上げるときは、この版を書き換えてコンテナを作り直す（root の場所に入れるので、自動更新はしない）
ARG CLAUDE_CODE_VERSION=2.1.337
RUN npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
  && npm cache clean --force

# Playwright MCP のブラウザ（Chromium）が使う OS のライブラリとフォント（apt で入れるので root で行う）
# 版は Dockerfile に書かず、package-lock.json の playwright-core の版を使う（@playwright/mcp が使う Playwright とずらさない）
# ブラウザ本体は node ユーザーで入れる（.devcontainer/devcontainer.json の postCreateCommand）
COPY package-lock.json /tmp/playwright-deps/package-lock.json
RUN version="$(node -p 'require("/tmp/playwright-deps/package-lock.json").packages["node_modules/playwright-core"].version')" \
  && apt-get update \
  && npx -y "playwright-core@${version}" install-deps chromium \
  && rm -rf /var/lib/apt/lists/* /tmp/playwright-deps /root/.npm

ENV WRANGLER_SEND_METRICS=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    DISABLE_AUTOUPDATER=1

# 名前付きボリュームをマウントする場所を node ユーザー所有で作っておく
# （ボリュームの初回作成時に所有者が引き継がれる）
# /home/node/.claude は、Dev Container で Claude Code の設定とログイン情報を置くボリューム用
RUN mkdir -p /app/node_modules /app/.wrangler /home/node/.config/.wrangler /home/node/.claude \
  && chown -R node:node /app /home/node/.config /home/node/.claude

USER node
WORKDIR /app

EXPOSE 8787
