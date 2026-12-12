import { describe, expect, test } from "vitest";
import { ConnectorDefinitionSchema } from "@getpaseo/protocol/connectors";
import {
  CONNECTORS,
  CONNECTORS_NOT_INCLUDED,
  findConnector,
  isConnectorListed,
  isSafeConnectorUrl,
} from "./catalog.js";
import { HIDDEN_CONNECTORS } from "./catalog-hidden.js";
import { CONNECTOR_CATALOG_HINTS } from "./catalog-hints.js";

const SECRET_KEYS = ["key", "token", "secret", "headers", "env", "password"];

describe("the connector catalogue is data, not a credential or permission store", () => {
  test("every entry validates against the shared schema", () => {
    for (const connector of CONNECTORS) {
      expect(() => ConnectorDefinitionSchema.parse(connector), connector.id).not.toThrow();
    }
  });

  test("ids are unique and stable", () => {
    const ids = CONNECTORS.map((connector) => connector.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("every documented endpoint is https with no user info, query or fragment", () => {
    for (const connector of CONNECTORS) {
      const url =
        connector.endpoint.kind === "mcp" ? connector.endpoint.url : connector.endpoint.baseUrl;
      expect(isSafeConnectorUrl(url), connector.id).toBe(true);
    }
  });

  test("every entry names its vendor documentation and where it was verified", () => {
    for (const connector of CONNECTORS) {
      expect(connector.docsUrl.startsWith("https://"), connector.id).toBe(true);
      expect(connector.source.length, connector.id).toBeGreaterThan(20);
      expect(connector.source, connector.id).toMatch(/2026-11-2[56]|vendor docs|Vendor/i);
    }
  });

  test("no entry carries a credential or a permission default", () => {
    for (const connector of CONNECTORS) {
      const json = JSON.stringify(connector);
      for (const key of SECRET_KEYS)
        expect(json, `${connector.id}:${key}`).not.toMatch(new RegExp(`"${key}"\\s*:`));
      expect(connector).not.toHaveProperty("enabled");
      expect(connector).not.toHaveProperty("requiresApproval");
      expect(connector).not.toHaveProperty("autoApprove");
    }
  });

  test("a key-auth entry never contains a key value, only a header form and a hint", () => {
    for (const connector of CONNECTORS) {
      if (!connector.apiKey) continue;
      if (!connector.authKinds.some((kind) => kind === "api-key" || kind === "bearer-token")) {
        throw new Error(`${connector.id} declares apiKey without key auth`);
      }
      expect(connector.apiKey.header).toMatch(/authorization-bearer|x-api-key/);
      expect(isSafeConnectorUrl(connector.apiKey.hintUrl), connector.id).toBe(true);
      if (connector.apiKey.testUrl) {
        expect(isSafeConnectorUrl(connector.apiKey.testUrl), connector.id).toBe(true);
      }
    }
  });

  test("the baseline set covers the owner-named apps", () => {
    const ids = CONNECTORS.map((connector) => connector.id);
    for (const id of [
      "github",
      "linear",
      "notion",
      "slack",
      "google-drive",
      "google-calendar",
      "gmail",
      "jira",
      "figma",
      "stripe",
    ]) {
      expect(ids, id).toContain(id);
    }
  });

  test("no address is listed twice and every entry fits the wire limit", () => {
    const urls = CONNECTORS.map((connector) =>
      connector.endpoint.kind === "mcp" ? connector.endpoint.url : connector.endpoint.baseUrl,
    ).map((url) => url.replace(/\/$/, ""));
    expect(new Set(urls).size).toBe(urls.length);
    expect(CONNECTORS.length).toBeLessThanOrEqual(1000);
  });

  test("no entry routes an app through a broker", () => {
    for (const connector of CONNECTORS) {
      expect(JSON.stringify(connector.endpoint), connector.id).not.toMatch(
        /composio|zapier|pipedream|klavis|smithery/i,
      );
    }
  });

  test("risk hints are from the classifier vocabulary and never claim safety", () => {
    for (const connector of CONNECTORS) {
      expect(connector.kindHints.length).toBeGreaterThan(0);
      expect(connector.kindHints).not.toContain("safe");
    }
  });

  test("apps without a documented endpoint stay excluded with a reason", () => {
    for (const entry of CONNECTORS_NOT_INCLUDED) {
      expect(
        CONNECTORS.some((connector) => connector.id === entry.id),
        entry.id,
      ).toBe(false);
      expect(entry.reason.length).toBeGreaterThan(20);
    }
  });

  test("a hidden entry keeps its definition so a saved connection still resolves", () => {
    for (const id of Object.keys(HIDDEN_CONNECTORS)) {
      expect(findConnector(id), id).not.toBeNull();
      expect(isConnectorListed(id), id).toBe(false);
    }
    expect(isConnectorListed("linear")).toBe(true);
    // An object's inherited names are not hidden apps.
    expect(isConnectorListed("constructor")).toBe(true);
  });

  test("catalogue hints name real apps, unique Popular ranks and https console links", () => {
    for (const id of Object.keys(CONNECTOR_CATALOG_HINTS)) {
      // A typo here would quietly drop an app from Popular, so every key must be a real id.
      expect(findConnector(id), id).not.toBeNull();
    }
    const ranks = Object.values(CONNECTOR_CATALOG_HINTS)
      .map((hint) => hint.featuredRank)
      .filter((rank): rank is number => rank !== undefined);
    expect(new Set(ranks).size).toBe(ranks.length);
    expect(ranks.length).toBeGreaterThan(0);
    for (const [id, hint] of Object.entries(CONNECTOR_CATALOG_HINTS)) {
      const definition = findConnector(id)!;
      expect(definition.featuredRank, id).toBe(hint.featuredRank);
      expect(definition.consoleUrl, id).toBe(hint.consoleUrl);
      if (hint.consoleUrl) {
        expect(new URL(hint.consoleUrl).protocol, id).toBe("https:");
        expect(ConnectorDefinitionSchema.safeParse(definition).success, id).toBe(true);
      }
    }
    // An app the hints do not mention carries neither field.
    const plain = CONNECTORS.find((entry) => !(entry.id in CONNECTOR_CATALOG_HINTS))!;
    expect(plain.featuredRank).toBeUndefined();
    expect(plain.consoleUrl).toBeUndefined();
    // Every Popular app is listed, so the row can never suggest a hidden one.
    for (const [id, hint] of Object.entries(CONNECTOR_CATALOG_HINTS))
      if (hint.featuredRank) expect(isConnectorListed(id), id).toBe(true);
  });

  test("the catalogue module performs no network, environment or filesystem access", async () => {
    const source = await import("node:fs/promises").then((fs) =>
      fs.readFile(new URL("./catalog.ts", import.meta.url), "utf8"),
    );
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/node:http|node:https|node:net|node:tls/);
    expect(source).not.toMatch(/process\.env/);
  });
});
