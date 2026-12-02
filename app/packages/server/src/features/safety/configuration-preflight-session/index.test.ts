import { expect, test, vi } from "vitest";
import type {
  ConfigurationPreflightRequest,
  ConfigurationPreflightResponse,
} from "@getpaseo/protocol/configuration-preflight";
import { createConfigurationPreflightSession } from "./index.js";
const snapshot = {
  kind: "plugin",
  source: "selected-plugin",
  version: "1",
  files: [{ path: "package.json", content: "{}" }],
  inventoryComplete: true,
};
const request: ConfigurationPreflightRequest = {
  type: "host.configuration.preflight.request",
  requestId: "request",
  selection: { kind: "plugin", id: "plugin-one" },
};
function fixture() {
  let allowed = true;
  let source = snapshot;
  const responses: ConfigurationPreflightResponse[] = [];
  const readSelected = vi.fn(async () => source);
  const session = createConfigurationPreflightSession({
    authorize: async () =>
      allowed ? { authorize: async () => allowed, current: () => allowed } : null,
    readSelected,
    emit: (response) => responses.push(response),
  });
  return {
    session,
    responses,
    readSelected,
    deny: () => {
      allowed = false;
    },
    change: () => {
      source = { ...source, version: "2" };
    },
  };
}
test("authorization precedes parsing/reads; outgoing proof is exact and one-use", async () => {
  const f = fixture();
  f.deny();
  await expect(f.session.handle(request)).rejects.toThrow("CONFIGURATION_PREFLIGHT_DENIED");
  expect(f.readSelected).not.toHaveBeenCalled();
  const g = fixture();
  await g.session.handle(request);
  expect(await g.session.authorizeReply(structuredClone(g.responses[0]))).toBe(false);
  expect(await g.session.authorizeReply(g.responses[0])).toBe(true);
  expect(g.session.consumeReply(g.responses[0])).toBe(true);
  expect(g.session.consumeReply(g.responses[0])).toBe(false);
});
test("changed source, revocation and disposal all refuse egress", async () => {
  for (const action of ["change", "deny", "dispose"] as const) {
    const f = fixture();
    await f.session.handle(request);
    if (action === "dispose") f.session.dispose();
    else f[action]();
    expect(await f.session.authorizeReply(f.responses[0])).toBe(false);
    expect(f.session.consumeReply(f.responses[0])).toBe(false);
  }
});
test("draft scanning never opens a source and requires exact kind/preview identity", async () => {
  const f = fixture();
  await expect(
    f.session.handle({ ...request, draft: { ...snapshot, kind: "mcp" } }),
  ).rejects.toThrow("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
  await expect(
    f.session.handle({
      ...request,
      selection: { kind: "setup-import", id: "preview" },
      draft: { ...snapshot, kind: "setup-import", version: "old-preview" },
    }),
  ).rejects.toThrow("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
  await f.session.handle({ ...request, draft: snapshot });
  expect(f.readSelected).not.toHaveBeenCalled();
  expect(await f.session.authorizeReply(f.responses[0])).toBe(true);
  expect(f.session.consumeReply(f.responses[0])).toBe(true);
});
test("tampering with findings cannot reuse an authorized response", async () => {
  const f = fixture();
  await f.session.handle(request);
  expect(await f.session.authorizeReply(f.responses[0])).toBe(true);
  f.responses[0].payload.result.executionAuthorized = true as false;
  expect(f.session.consumeReply(f.responses[0])).toBe(false);
});
