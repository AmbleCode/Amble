import { describe, expect, test } from "vitest";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

// The app reads host messages through the generated validator, not the zod schema alone. These
// cases go through that path so the https rule and the tolerance for unknown keys hold there too.

const definition = (extra: Record<string, unknown> = {}) => ({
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
  ...extra,
});

const account = (extra: Record<string, unknown> = {}) => ({
  connectorId: "gmail",
  state: "pending",
  verified: false,
  keySaved: false,
  managedServer: true,
  ...extra,
});

const catalog = (
  definitionExtra?: Record<string, unknown>,
  accountExtra?: Record<string, unknown>,
) => ({
  type: "session",
  message: {
    type: "connectors.catalog.response",
    payload: {
      requestId: "r1",
      connectors: [{ definition: definition(definitionExtra), account: account(accountExtra) }],
      composioAvailable: false,
    },
  },
});

describe("connector catalogue through the generated wire validator", () => {
  test("an older host's catalogue, without the new fields, is accepted", () => {
    expect(validateWSOutboundMessage(catalog()).success).toBe(true);
  });

  test("the new fields are accepted when valid", () => {
    const result = validateWSOutboundMessage(
      catalog(
        { featuredRank: 1, consoleUrl: "https://console.cloud.google.com/apis/credentials" },
        { clientId: "client-id", clientReusable: true, callbackPort: 53682 },
      ),
    );
    expect(result.success).toBe(true);
  });

  test.each([
    "http://console.example.com/apps",
    "javascript:alert(1)",
    "https://user:pass@console.example.com/apps",
  ])("a consoleUrl of %s is refused", (consoleUrl) => {
    expect(validateWSOutboundMessage(catalog({ consoleUrl })).success).toBe(false);
  });

  test("keys this client does not know are tolerated, so a newer host still parses", () => {
    const result = validateWSOutboundMessage(
      catalog({ someFutureHint: { nested: true } }, { someFutureField: "x" }),
    );
    expect(result.success).toBe(true);
  });

  test("an out-of-range callback port in the account summary is refused", () => {
    expect(validateWSOutboundMessage(catalog(undefined, { callbackPort: 80 })).success).toBe(false);
  });
});
