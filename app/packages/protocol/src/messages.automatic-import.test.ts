import { expect, test } from "vitest";
import {
  FetchRecentProviderSessionsRequestMessageSchema,
  ImportAgentRequestMessageSchema,
  SessionInboundMessageSchema,
} from "./messages.js";

test("legacy discovery/import requests remain valid and optional archive preservation survives parsing", () => {
  const discovery = {
    type: "fetch_recent_provider_sessions_request",
    requestId: "list",
    providers: ["codex"],
    limit: 200,
  };
  const importing = {
    type: "import_agent_request",
    requestId: "import",
    providerId: "codex",
    providerHandleId: "one",
    cwd: "/repo",
  };
  for (const request of [discovery, importing]) {
    expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
    expect(SessionInboundMessageSchema.parse({ ...request, preserveArchived: true })).toEqual({
      ...request,
      preserveArchived: true,
    });
  }
  expect(
    FetchRecentProviderSessionsRequestMessageSchema.safeParse({
      ...discovery,
      preserveArchived: "yes",
    }).success,
  ).toBe(false);
  expect(
    ImportAgentRequestMessageSchema.safeParse({ ...importing, preserveArchived: "yes" }).success,
  ).toBe(false);
});
