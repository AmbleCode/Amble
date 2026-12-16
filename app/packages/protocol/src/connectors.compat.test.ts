import { describe, expect, test } from "vitest";
import {
  ConnectorAccountSummarySchema,
  ConnectorDefinitionSchema,
  ConnectorsAccountRequestSchema,
  ConnectorsAccountResponseSchema,
  ConnectorsCatalogResponseSchema,
} from "./connectors.js";
import { findStrictObjectPaths } from "./validation/wire-schema-audit.js";

const definition = {
  id: "gmail",
  name: "Gmail",
  category: "Communication",
  description: "Search and read mail.",
  docsUrl: "https://developers.google.com/workspace/gmail",
  source: "Vendor docs",
  monogram: "GM",
  availability: "preview",
  authKinds: ["oauth2"],
  requiresOwnOAuthClient: true,
  scopes: [],
  endpoint: { kind: "mcp", transport: "http", url: "https://gmailmcp.googleapis.com/mcp/v1" },
  apiKey: null,
  kindHints: ["read"],
} as const;

const account = {
  connectorId: "gmail",
  state: "pending",
  verified: false,
  keySaved: false,
  managedServer: true,
} as const;

const added = {
  definition: { featuredRank: 1, consoleUrl: "https://console.cloud.google.com/apis/credentials" },
  account: { clientId: "client-id", clientReusable: true, callbackPort: 53682 },
};

describe("connector fields added for sign-in options and catalogue hints", () => {
  test("no connector schema rejects an unknown key, so an older client parses a newer host", () => {
    for (const [name, schema] of Object.entries({
      catalog: ConnectorsCatalogResponseSchema,
      account: ConnectorsAccountResponseSchema,
      request: ConnectorsAccountRequestSchema,
    })) {
      expect(findStrictObjectPaths(schema), name).toEqual([]);
    }
  });

  test("an older client's schema, without the new fields, parses a new host's payload", () => {
    const olderDefinition = ConnectorDefinitionSchema.omit({
      featuredRank: true,
      consoleUrl: true,
    });
    const olderAccount = ConnectorAccountSummarySchema.omit({
      clientId: true,
      clientReusable: true,
      callbackPort: true,
    });
    const parsedDefinition = olderDefinition.parse({ ...definition, ...added.definition });
    const parsedAccount = olderAccount.parse({ ...account, ...added.account });
    expect(parsedDefinition).toEqual(definition);
    expect(parsedAccount).toEqual(account);
    expect(findStrictObjectPaths(olderDefinition)).toEqual([]);
    expect(findStrictObjectPaths(olderAccount)).toEqual([]);
  });

  test("a newer client reads an older host's payload, where every new field is absent", () => {
    expect(ConnectorDefinitionSchema.parse(definition).featuredRank).toBeUndefined();
    expect(ConnectorAccountSummarySchema.parse(account).clientId).toBeUndefined();
  });

  test("the new fields round-trip when present", () => {
    expect(ConnectorDefinitionSchema.parse({ ...definition, ...added.definition })).toMatchObject(
      added.definition,
    );
    expect(ConnectorAccountSummarySchema.parse({ ...account, ...added.account })).toMatchObject(
      added.account,
    );
  });

  test("short-code sign-in is optional, ignored by an older client, and https only", () => {
    const prompt = {
      userCode: "WDJB-MJHT",
      verificationUri: "https://github.com/login/device",
      expiresAt: 1,
    };
    const withCode = { ...account, deviceSignIn: { prompt } };
    expect(ConnectorAccountSummarySchema.parse(withCode)).toEqual(withCode);
    expect(ConnectorAccountSummarySchema.omit({ deviceSignIn: true }).parse(withCode)).toEqual(
      account,
    );
    expect(ConnectorAccountSummarySchema.parse(account).deviceSignIn).toBeUndefined();
    expect(
      ConnectorAccountSummarySchema.safeParse({
        ...account,
        deviceSignIn: { prompt: { ...prompt, verificationUri: "javascript:alert(1)" } },
      }).success,
    ).toBe(false);
  });

  test.each([
    "http://console.example.com/apps",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "https://user:pass@console.example.com/apps",
    "not a url",
    "//console.example.com/apps",
  ])("consoleUrl refuses %s", (consoleUrl) => {
    expect(ConnectorDefinitionSchema.safeParse({ ...definition, consoleUrl }).success).toBe(false);
  });

  test.each([0, 101, 1.5])("featuredRank refuses %s", (featuredRank) => {
    expect(ConnectorDefinitionSchema.safeParse({ ...definition, featuredRank }).success).toBe(
      false,
    );
  });

  test.each([0, 80, 1023, 65_536, 1.5])("a callback port of %s is refused", (callbackPort) => {
    const request = {
      type: "connectors.account.request",
      requestId: "r1",
      connectorId: "gmail",
      action: "connect",
    };
    expect(ConnectorsAccountRequestSchema.safeParse({ ...request, callbackPort }).success).toBe(
      false,
    );
    expect(ConnectorAccountSummarySchema.safeParse({ ...account, callbackPort }).success).toBe(
      false,
    );
    expect(
      ConnectorsAccountRequestSchema.safeParse({ ...request, callbackPort: 53682 }).success,
    ).toBe(true);
    expect(
      ConnectorsAccountRequestSchema.safeParse({ ...request, reuseClient: true }).success,
    ).toBe(true);
  });

  test("the account summary has no field that could carry a client secret", () => {
    expect(
      Object.keys(ConnectorAccountSummarySchema.shape).filter((key) => /secret/i.test(key)),
    ).toEqual([]);
  });
});
