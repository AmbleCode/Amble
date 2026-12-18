/**
 * The rule for every sign-in (owner decision 2026-12-15): when a connection has a path that needs
 * nothing typed, that is what opens. This runs over the host's real catalogues, so a connector
 * added later is covered without editing the test.
 */
import { describe, expect, it, vi } from "vitest";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import {
  CONNECTORS,
  isConnectorListed,
} from "../../../../../server/src/features/connections/connectors/catalog";
import {
  OAUTH_SERVICES,
  TOKEN_SERVICES,
} from "../../../../../server/src/features/connections/service-connections/catalog";
import {
  connectorInitialMode,
  connectorSetupSteps,
  connectorSignInIsOneClick,
} from "../connectors/model";
import {
  entryHasOneClick,
  initialSurface,
  mergeConnectionEntries,
  type ConnectionEntry,
} from "./directory-model";
import { serviceSignInIsOneClick } from "./model";

vi.mock("@/features/connections/connectors", async () => ({
  ...(await import("../connectors/model")),
}));

const agentApps: ConnectorRow[] = CONNECTORS.filter((definition) =>
  isConnectorListed(definition.id),
).map((definition) => ({
  definition,
  account: { connectorId: definition.id, state: "not-connected" } as ConnectorRow["account"],
}));

/** What a host lists with nothing connected; `clients` is whether it can start OAuth sign-ins. */
function accounts(clients: boolean): ServiceConnectionSummary[] {
  return [
    ...OAUTH_SERVICES.map(
      (service): ServiceConnectionSummary =>
        Object.assign(
          {
            providerId: service.providerId,
            displayName: service.displayName,
            category: service.category,
            authKind: "oauth" as const,
          },
          clients
            ? { status: "not_connected" as const }
            : {
                status: "unavailable" as const,
                unavailableReason: "oauth_not_configured" as const,
              },
        ),
    ),
    ...TOKEN_SERVICES.map(
      (service): ServiceConnectionSummary =>
        Object.assign({ authKind: "token" as const, status: "not_connected" as const }, service),
    ),
  ];
}

/** Steps with a field to fill in. */
const TYPED_STEPS = new Set(["client", "credentials", "key-create", "key-paste"]);

function opensOneClick(entry: ConnectionEntry): boolean {
  if (initialSurface(entry) === "account") {
    return entry.connection !== null && serviceSignInIsOneClick(entry.connection);
  }
  const row = entry.agentApp;
  if (!row || !connectorSignInIsOneClick(row.definition)) return false;
  return connectorSetupSteps(row.definition, connectorInitialMode(row)).every(
    (step) => !TYPED_STEPS.has(step.id),
  );
}

describe.each([
  ["a build with every sign-in", true],
  ["a build with no OAuth clients", false],
])("what a connection opens on, in %s", (_name, clients) => {
  const entries = mergeConnectionEntries(accounts(clients), agentApps);

  it.each(entries.map((entry) => [entry.id, entry] as const))("%s", (_id, entry) => {
    expect(opensOneClick(entry)).toBe(entryHasOneClick(entry));
  });
});

describe("the rule's fixed points", () => {
  const byId = (clients: boolean, id: string) =>
    mergeConnectionEntries(accounts(clients), agentApps).find((entry) => entry.id === id)!;

  it.each(["gmail", "google-calendar", "google-drive"])("%s opens the account Connect", (id) => {
    expect(initialSurface(byId(true, id))).toBe("account");
  });
  it.each(["gmail", "google-calendar", "google-drive"])(
    "%s keeps agent tools first when the host cannot sign in",
    (id) => {
      expect(initialSurface(byId(false, id))).toBe("agent");
    },
  );
  it.each(["linear", "notion"])("%s opens its app's own sign-in, not a token form", (id) => {
    const entry = byId(true, id);
    expect(initialSurface(entry)).toBe("agent");
    expect(connectorInitialMode(entry.agentApp!)).toBe("oauth2");
  });
  it("a disconnected app that once used a key opens on sign-in again", () => {
    const row = byId(true, "linear").agentApp!;
    expect(
      connectorInitialMode({ ...row, account: { ...row.account, authKind: "api-key" } as never }),
    ).toBe("oauth2");
  });
  it("an app connected with a key keeps the key", () => {
    const row = byId(true, "linear").agentApp!;
    expect(
      connectorInitialMode({
        ...row,
        account: { ...row.account, state: "failed", authKind: "api-key" } as never,
      }),
    ).toBe("key");
  });
  it("an expired sign-in the host cannot renew is not one click", () => {
    expect(
      serviceSignInIsOneClick({
        ...byId(true, "gmail").connection!,
        status: "needs_reauth",
        unavailableReason: "oauth_not_configured",
      }),
    ).toBe(false);
  });
});
