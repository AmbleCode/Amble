import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { describeRoutingConnection } from "./catalog.js";
import { redactedErrorExcerpt } from "./notices.js";

/**
 * Subscription logins (Claude Code, Codex, Gemini CLI, Copilot) are used only through their own
 * adapters in their own sign-in flow. Amble Routing handles connection ids and nothing else: it
 * never reads, stores, copies or forwards an OAuth token, a session file or a key. These tests pin
 * that structurally, so a future change that reaches for a credential fails here first.
 */
const dir = path.dirname(fileURLToPath(import.meta.url));
const sources = readdirSync(dir)
  .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
  .map((name) => ({ name, text: readFileSync(path.join(dir, name), "utf8") }));

function importSpecifiers(text: string): string[] {
  return [...text.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((match) => match[1]);
}

describe("no code path reads, stores, copies or forwards credentials", () => {
  test("the module imports only its own files, Node primitives and id-only protocol helpers", () => {
    const allowed = [
      /^\.\/[a-z-]+\.js$/,
      /^node:(fs|path|crypto|url)$/,
      /^zod$/,
      /^@getpaseo\/protocol\/(amble-routing|connection-switching|provider-switching|direct-key-sources)$/,
      // The message types, and the failure classifier that only reads error text.
      /^\.\.\/\.\.\/\.\.\/server\/messages\.js$/,
      /^\.\.\/\.\.\/\.\.\/server\/agent\/providers\/account-switching\/index\.js$/,
      // A provider entry's type; the test below requires every use to be a type-only import.
      /^\.\.\/\.\.\/\.\.\/server\/agent\/agent-sdk-types\.js$/,
    ];
    for (const { name, text } of sources) {
      for (const specifier of importSpecifiers(text))
        expect(
          allowed.some((pattern) => pattern.test(specifier)),
          `${name} imports ${specifier}`,
        ).toBe(true);
    }
  });

  test("the agent types are imported as types only, never as code", () => {
    const asCode = /^import\s+(?!type\b)[^;]*?from\s+["'][^"']*agent-sdk-types\.js["']/m;
    for (const { name, text } of sources)
      expect(asCode.test(text), `${name} imports agent-sdk-types as code`).toBe(false);
  });

  test("no provider adapter, account home, key store or token module is reachable", () => {
    const forbidden =
      /provider-keys|\/integrations\/|accounts?\.js|cli-account-store|keychain|safeStorage|secret-store|quota-fetcher|providers\/(?!account-switching)/i;
    for (const { name, text } of sources)
      for (const specifier of importSpecifiers(text))
        expect(forbidden.test(specifier), `${name} imports ${specifier}`).toBe(false);
  });

  test("nothing names a token, session file, login home or key variable", () => {
    const credentialNames =
      /oauth|access_token|refresh_token|id_token|auth\.json|credentials\.json|\.credentials|\.claude\.json|oauth_creds|CODEX_HOME|CLAUDE_CONFIG_DIR|GEMINI_API_KEY|ANTHROPIC_API_KEY|OPENAI_API_KEY|OPENROUTER_API_KEY|sessionKey|set-cookie|document\.cookie/i;
    for (const { name, text } of sources)
      expect(credentialNames.test(text), `${name} names a credential`).toBe(false);
  });

  test("the only file access is the module's own state files under the host home", () => {
    const touchesFiles = sources.filter(({ text }) => /node:fs/.test(text)).map(({ name }) => name);
    expect(touchesFiles).toEqual(["json-file.ts"]);
    const names = sources
      .flatMap(({ text }) => Array.from(text.matchAll(/path\.join\([^,]+,\s*"([^"]+)"/g)))
      .map((match) => match[1]);
    expect(names.sort()).toEqual([
      "amble-routing-chats.json",
      "amble-routing-list.json",
      "amble-routing-usage.json",
    ]);
  });

  test("a connection description carries ids and labels only, whatever the definition holds", () => {
    const secret = "sk-ant-api03-SECRETSECRETSECRET";
    const described = describeRoutingConnection("cli-account-claude-1", {
      label: "Work Claude login",
      cliAccountSource: "claude",
      cliAccountKey: "home-hash",
      // Fields a real definition may carry and routing must never copy.
      ...({
        env: { ANTHROPIC_API_KEY: secret },
        token: secret,
        configDir: "/home/me/.claude",
      } as object),
    });
    expect(Object.keys(described ?? {}).sort()).toEqual([
      "available",
      "credentialClass",
      "displayName",
      "providerId",
      "service",
      "sessionOwner",
    ]);
    expect(JSON.stringify(described)).not.toContain(secret);
    expect(JSON.stringify(described)).not.toContain(".claude");
    expect(described?.credentialClass).toBe("subscription");
  });

  test("error text that carries a token is redacted before it reaches a notice", () => {
    const text = redactedErrorExcerpt(
      "401 Bearer ya29.a0AfH6SMBxxxxxxxxxxxxxxxxxxxx sk-ant-oat01-ABCDEFGHIJKLMNOPQRSTUV",
    );
    expect(text).not.toMatch(/ya29|sk-ant|ABCDEFGHIJ/);
  });
});
