// GitHub の REST API を呼ぶ（GitHub Actions の自動化で使う）。外部のライブラリは使わない。
//
// 環境変数
// - GITHUB_TOKEN（手元では GH_TOKEN でもよい）、GITHUB_REPOSITORY（owner/repo）：GitHub Actions が渡す
// - GITHUB_EVENT_PATH：イベントの中身（JSON）のファイル。手元で確かめるときは、自分で作ったファイルを指定する
// - DRY_RUN=1：書き込み（ラベル・コメント・クローズ）をせず、何をするかだけを表示する

import { readFileSync } from "node:fs";

const API = process.env.GITHUB_API_URL ?? "https://api.github.com";

export type Issue = {
  number: number;
  title: string;
  state: "open" | "closed";
  body: string | null;
  labels: { name: string }[];
  updated_at: string;
  pull_request?: unknown;
};

export type IssueComment = {
  id: number;
  body: string | null;
  created_at: string;
  issue_url: string;
  user: { login: string; type: string } | null;
};

export type IssueEvent = { event: string; created_at: string; label?: { name: string }; issue?: { number: number } };

export type Pull = { number: number; merged_at: string | null; body: string | null };

export function labelNames(issue: { labels: readonly ({ name?: string } | string)[] }): string[] {
  return issue.labels.map((l) => (typeof l === "string" ? l : (l.name ?? ""))).filter((n) => n !== "");
}

export function readEvent<T>(): T {
  const path = process.env.GITHUB_EVENT_PATH;
  if (!path) throw new Error("GITHUB_EVENT_PATH がありません");
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

export class GitHub {
  readonly repo: string;
  readonly dryRun: boolean;
  readonly #token: string;

  constructor() {
    const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
    const repo = process.env.GITHUB_REPOSITORY;
    if (!token) throw new Error("GITHUB_TOKEN がありません");
    if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("GITHUB_REPOSITORY（owner/repo）がありません");
    this.#token = token;
    this.repo = repo;
    this.dryRun = process.env.DRY_RUN === "1";
  }

  async #fetch(method: string, url: string, body?: unknown): Promise<Response> {
    const res = await fetch(url.startsWith("http") ? url : `${API}${url}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.#token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "call-memo-book-automation",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`${method} ${url} が失敗しました（${res.status}）: ${await res.text()}`);
    }
    return res;
  }

  async get<T>(path: string): Promise<T | null> {
    const res = await this.#fetch("GET", `/repos/${this.repo}${path}`);
    return res.status === 404 ? null : ((await res.json()) as T);
  }

  // ページをたどって全部取る（多すぎるときは maxPages で止める）
  async list<T>(path: string, maxPages = 30): Promise<T[]> {
    const items: T[] = [];
    let url: string | null = `/repos/${this.repo}${path}${path.includes("?") ? "&" : "?"}per_page=100`;
    for (let page = 0; url && page < maxPages; page++) {
      const res: Response = await this.#fetch("GET", url);
      if (res.status === 404) break;
      items.push(...((await res.json()) as T[]));
      url = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get("link") ?? "")?.[1] ?? null;
    }
    return items;
  }

  async #write(method: string, path: string, body: unknown, description: string): Promise<Response | null> {
    if (this.dryRun) {
      console.log(`[DRY_RUN] ${description}`);
      return null;
    }
    console.log(description);
    return this.#fetch(method, `/repos/${this.repo}${path}`, body);
  }

  async getIssue(n: number): Promise<Issue | null> {
    return this.get<Issue>(`/issues/${n}`);
  }

  async addLabels(n: number, labels: string[]): Promise<void> {
    if (labels.length === 0) return;
    await this.#write("POST", `/issues/${n}/labels`, { labels }, `#${n} にラベルを付ける: ${labels.join(", ")}`);
  }

  async removeLabel(n: number, label: string): Promise<void> {
    await this.#write(
      "DELETE",
      `/issues/${n}/labels/${encodeURIComponent(label)}`,
      undefined,
      `#${n} からラベルを外す: ${label}`,
    );
  }

  async comment(n: number, body: string): Promise<void> {
    await this.#write("POST", `/issues/${n}/comments`, { body }, `#${n} にコメントする:\n${body}`);
  }

  async updateComment(id: number, body: string): Promise<void> {
    await this.#write("PATCH", `/issues/comments/${id}`, { body }, `コメント ${id} を書き換える:\n${body}`);
  }

  async closeIssue(n: number): Promise<void> {
    await this.#write("PATCH", `/issues/${n}`, { state: "closed", state_reason: "completed" }, `#${n} を閉じる`);
  }

  // 自分（GitHub Actions）が書いた、marker を含むコメントを書き換える。なければ新しく書く
  async upsertComment(n: number, marker: string, body: string): Promise<void> {
    const comments = await this.list<IssueComment>(`/issues/${n}/comments`);
    const mine = comments.find((c) => c.user?.type === "Bot" && (c.body ?? "").includes(marker));
    if (mine) await this.updateComment(mine.id, body);
    else await this.comment(n, body);
  }
}

// イシューの番号を、コメントの issue_url（…/issues/123）から取り出す
export function issueNumberFromUrl(url: string): number | null {
  const m = /\/issues\/(\d+)$/.exec(url);
  return m?.[1] ? Number(m[1]) : null;
}
