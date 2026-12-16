// テスト専用のバインディング（vitest.config.ts で追加している）
declare namespace Cloudflare {
  interface Env {
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}

// CSV を文字列として読み込む（Vite の ?raw）
declare module "*.csv?raw" {
  const text: string;
  export default text;
}
