import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  IntegrationConnectionError,
  listIntegrationConnections,
  removeIntegrationConnection,
  saveIntegrationConnection,
  writeIntegrationCredential,
} from "./connections.js";
import { matchContextReader } from "./readers.js";

function createHome(): string {
  return mkdtempSync(path.join(tmpdir(), "amble-integration-connections-"));
}

describe("saveIntegrationConnection", () => {
  test.each([
    "fake\u0000secret",
    "fake\u007fsecret",
    "fake\u0085secret",
    "fake\u0100secret",
    "x".repeat(4097),
  ])(
    "refuses a credential unsafe for an authorization header without replacing saved data",
    (token) => {
      const home = createHome();
      try {
        saveIntegrationConnection({
          paseoHome: home,
          provider: "github",
          token: "existing-secret",
        });
        expect(() =>
          saveIntegrationConnection({ paseoHome: home, provider: "github", token }),
        ).toThrow(IntegrationConnectionError);
        expect(
          JSON.parse(readFileSync(path.join(home, "integrations", "github.json"), "utf8")),
        ).toEqual({ token: "existing-secret" });
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );
  test.each(["discord", "linear", "github", "notion"] as const)(
    "stores, replaces and disconnects %s without exposing credentials",
    (provider) => {
      const home = createHome();
      try {
        saveIntegrationConnection({ paseoHome: home, provider, token: "first-secret" });
        saveIntegrationConnection({ paseoHome: home, provider, token: "second-secret" });
        const file = path.join(home, "integrations", `${provider}.json`);
        expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
          [provider === "linear" ? "apiKey" : "token"]: "second-secret",
        });
        if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
        expect(listIntegrationConnections(home)).toHaveLength(2);
        expect(listIntegrationConnections(home, true, [provider])).toContainEqual({
          provider,
          connected: true,
        });
        expect(JSON.stringify(listIntegrationConnections(home, true, [provider]))).not.toContain(
          "secret",
        );
        removeIntegrationConnection({ paseoHome: home, provider });
        expect(existsSync(file)).toBe(false);
        expect(listIntegrationConnections(home, true, [provider])).toContainEqual({
          provider,
          connected: false,
        });
      } finally {
        rmSync(home, { recursive: true, force: true });
      }
    },
  );
  test("negotiates only provider IDs each client understands", () => {
    const home = createHome();
    try {
      expect(listIntegrationConnections(home).map((row) => row.provider)).toEqual([
        "slack",
        "microsoft-teams",
      ]);
      expect(listIntegrationConnections(home, true).map((row) => row.provider)).toEqual([
        "slack",
        "microsoft-teams",
        "discord",
        "linear",
      ]);
      expect(
        listIntegrationConnections(home, true, ["github", "notion", "future", "github"]).map(
          (row) => row.provider,
        ),
      ).toEqual(["github", "notion"]);
      expect(listIntegrationConnections(home, true, [])).toEqual([]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
  test("writes a Slack token into the owner-only credential file", () => {
    const home = createHome();

    const connection = saveIntegrationConnection({
      paseoHome: home,
      provider: "slack",
      token: "xoxb-test-token",
    });

    expect(connection).toEqual({ provider: "slack", connected: true });
    const filePath = path.join(home, "integrations", "slack.json");
    expect(JSON.parse(readFileSync(filePath, "utf8"))).toEqual({ token: "xoxb-test-token" });
    expect(listIntegrationConnections(home)).toEqual([
      { provider: "slack", connected: true },
      { provider: "microsoft-teams", connected: false },
    ]);
  });

  test("writes a Teams access token under the provider's field name", () => {
    const home = createHome();

    saveIntegrationConnection({
      paseoHome: home,
      provider: "microsoft-teams",
      token: "graph-token",
    });

    expect(
      JSON.parse(readFileSync(path.join(home, "integrations", "microsoft-teams.json"), "utf8")),
    ).toEqual({ accessToken: "graph-token" });
  });

  test("rejects a Slack token that is not a bot or user token", () => {
    const home = createHome();

    expect(() =>
      saveIntegrationConnection({ paseoHome: home, provider: "slack", token: "not-a-token" }),
    ).toThrow(IntegrationConnectionError);
    expect(existsSync(path.join(home, "integrations", "slack.json"))).toBe(false);
  });

  test("rejects tokens with whitespace", () => {
    const home = createHome();

    expect(() =>
      saveIntegrationConnection({
        paseoHome: home,
        provider: "slack",
        token: "xoxb-token with space",
      }),
    ).toThrow(/whitespace/u);
  });

  test("trims pasted line breaks around a token", () => {
    const home = createHome();

    saveIntegrationConnection({ paseoHome: home, provider: "slack", token: "  xoxb-token\n" });

    expect(JSON.parse(readFileSync(path.join(home, "integrations", "slack.json"), "utf8"))).toEqual(
      { token: "xoxb-token" },
    );
  });
});

describe("removeIntegrationConnection", () => {
  test("removes a saved credential file", () => {
    const home = createHome();
    saveIntegrationConnection({ paseoHome: home, provider: "slack", token: "xoxp-test" });

    const connection = removeIntegrationConnection({ paseoHome: home, provider: "slack" });

    expect(connection).toEqual({ provider: "slack", connected: false });
    expect(existsSync(path.join(home, "integrations", "slack.json"))).toBe(false);
  });

  test("removing an absent connection is not an error", () => {
    const home = createHome();

    expect(removeIntegrationConnection({ paseoHome: home, provider: "microsoft-teams" })).toEqual({
      provider: "microsoft-teams",
      connected: false,
    });
  });
});

const TRELLO_KEY = "0123456789abcdef0123456789abcdef";
const TRELLO_TOKEN = "abcdef1234567890abcdef1234567890";

describe("expanded token providers", () => {
  test.each([
    ["gitlab", "fake-secret"],
    ["jira", "ada@example.com:fake-secret"],
    ["asana", "fake-secret"],
    ["trello", `${TRELLO_KEY}:${TRELLO_TOKEN}`],
    ["airtable", "fake-secret"],
    ["sentry", "fake-secret"],
    ["figma", "fake-secret"],
  ] as const)("stores and removes %s credentials without exposing them", (provider, token) => {
    const home = createHome();
    try {
      saveIntegrationConnection({ paseoHome: home, provider, token: `  ${token}\n` });
      const file = path.join(home, "integrations", `${provider}.json`);
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ token });
      if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(matchContextReader(linkFor(provider))?.provider).toBe(provider);
      expect(listIntegrationConnections(home, true, [provider])).toEqual([
        { provider, connected: true },
      ]);
      removeIntegrationConnection({ paseoHome: home, provider });
      expect(existsSync(file)).toBe(false);
      expect(listIntegrationConnections(home, true, [provider])).toEqual([
        { provider, connected: false },
      ]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("refuses Jira and Trello credentials the provider cannot use", () => {
    const home = createHome();
    try {
      for (const [provider, token] of [
        ["jira", "not-an-email:token"],
        ["jira", "ada@example.com"],
        ["trello", "only-a-token"],
        ["trello", `nothex:${TRELLO_TOKEN}`],
        ["trello", `${TRELLO_KEY}:short`],
      ] as const) {
        expect(() => writeIntegrationCredential({ paseoHome: home, provider, token })).toThrow(
          IntegrationConnectionError,
        );
        expect(existsSync(path.join(home, "integrations", `${provider}.json`))).toBe(false);
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("keeps legacy default lists and serves expanded IDs only when requested", () => {
    const home = createHome();
    try {
      saveIntegrationConnection({ paseoHome: home, provider: "gitlab", token: "fake-secret" });
      expect(listIntegrationConnections(home).map((row) => row.provider)).toEqual([
        "slack",
        "microsoft-teams",
      ]);
      expect(listIntegrationConnections(home, true).map((row) => row.provider)).toEqual([
        "slack",
        "microsoft-teams",
        "discord",
        "linear",
      ]);
      expect(
        listIntegrationConnections(home, true, ["gitlab", "figma"]).map((row) => row.provider),
      ).toEqual(["gitlab", "figma"]);
      expect(
        listIntegrationConnections(home, true, ["gitlab", "figma", "future"]).map(
          (row) => row.provider,
        ),
      ).toEqual(["gitlab", "figma"]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("does not route an expanded link to a different provider's adapter", () => {
    expect(matchContextReader("https://gitlab.com/acme/web/-/issues/12")?.provider).toBe("gitlab");
    expect(matchContextReader("https://github.com/acme/web/issues/12")?.provider).toBe("github");
    expect(matchContextReader("https://acme.atlassian.net/browse/PROJ-1")?.provider).toBe("jira");
    expect(matchContextReader("https://example.com/anything")).toBeNull();
  });

  function linkFor(provider: string): string {
    const links: Record<string, string> = {
      gitlab: "https://gitlab.com/acme/web/-/issues/12",
      jira: "https://acme.atlassian.net/browse/PROJ-12",
      asana: "https://app.asana.com/0/1111111111111111/2222222222222222",
      trello: "https://trello.com/c/a1b2c3d4",
      airtable: "https://airtable.com/appABCDEFGHIJKLMNOP/tblABCDEFGHIJKLMNOP/recABCDEFGHIJKLMNOP",
      sentry: "https://acme.sentry.io/issues/123456/",
      figma: "https://www.figma.com/file/abcdefghij123456/Checkout",
    };
    return links[provider]!;
  }
});
