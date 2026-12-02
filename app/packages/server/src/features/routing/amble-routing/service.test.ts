import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "../../../server/messages.js";
import { createAmbleRouting, describeRoutingConnection } from "./index.js";

let home: string;
beforeEach(() => {
  home = mkdtempSync(path.join(os.tmpdir(), "amble-routing-service-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const definitions = {
  "cli-account-codex-1": { label: "GPT login", cliAccountSource: "codex", cliAccountKey: "h1" },
  "direct-key-claude": { label: "Claude key", directKeySource: "anthropic" },
} as const;

function open() {
  return createAmbleRouting({
    home,
    catalog: {
      describe: (id) =>
        describeRoutingConnection(id, definitions[id as keyof typeof definitions] as never),
    },
  });
}

const parse = (message: unknown) => SessionInboundMessageSchema.parse(message);

test("save then get round-trips the list and a restart keeps it", () => {
  const { service } = open();
  const saved = service.handle(
    parse({
      type: "lyre.routing.list.save.request",
      requestId: "r1",
      list: {
        entries: [
          { id: "a", providerId: "cli-account-codex-1", label: "GPT" },
          { id: "b", providerId: "direct-key-claude", modelId: "claude-opus" },
          { id: "c", providerId: "removed-key" },
        ],
        returnToTopWhenReset: false,
      },
    }),
  );
  expect(saved).toMatchObject({ type: "lyre.routing.list.save.response" });
  const payload = saved.type === "lyre.routing.list.save.response" ? saved.payload : null;
  expect(payload?.error).toBeNull();
  expect(payload?.list?.connections?.map((connection) => connection.available)).toEqual([
    true,
    true,
    false,
  ]);
  const reopened = open().service.handle(
    parse({ type: "lyre.routing.list.get.request", requestId: "r2" }),
  );
  expect(reopened.type === "lyre.routing.list.get.response" && reopened.payload.list).toMatchObject(
    {
      returnToTopWhenReset: false,
      entries: [{ id: "a" }, { id: "b" }, { id: "c" }],
    },
  );
  SessionOutboundMessageSchema.parse(reopened);
});

test("an invalid list or a stale revision is a typed error that changes nothing", () => {
  const { service } = open();
  const first = service.handle(
    parse({
      type: "lyre.routing.list.save.request",
      requestId: "r1",
      list: { entries: [{ id: "a", providerId: "p" }] },
    }),
  );
  const revision =
    first.type === "lyre.routing.list.save.response" ? first.payload.list?.revision : "";
  const duplicate = service.handle(
    parse({
      type: "lyre.routing.list.save.request",
      requestId: "r2",
      list: {
        entries: [
          { id: "a", providerId: "p" },
          { id: "a", providerId: "q" },
        ],
      },
    }),
  );
  expect(duplicate.type === "lyre.routing.list.save.response" && duplicate.payload).toMatchObject({
    list: null,
    error: { code: "LYRE_ROUTING_INVALID_LIST" },
  });
  service.handle(
    parse({
      type: "lyre.routing.list.save.request",
      requestId: "r3",
      list: { entries: [] },
    }),
  );
  const stale = service.handle(
    parse({
      type: "lyre.routing.list.save.request",
      requestId: "r4",
      list: { entries: [{ id: "a", providerId: "p" }] },
      expectedRevision: revision,
    }),
  );
  expect(stale.type === "lyre.routing.list.save.response" && stale.payload.error?.code).toBe(
    "LYRE_ROUTING_REVISION_CONFLICT",
  );
});

test("a newer client's unknown optional fields are ignored on the wire", () => {
  const request = parse({
    type: "lyre.routing.list.save.request",
    requestId: "r1",
    futureRequestField: 1,
    list: { entries: [{ id: "a", providerId: "p", futureEntryField: true }], futureListField: [] },
  });
  expect(JSON.stringify(request)).not.toContain("future");
  const { service } = open();
  const response = service.handle(request);
  expect(response.type === "lyre.routing.list.save.response" && response.payload.error).toBeNull();
});

test("usage reports every entry as available until a limit with a reset is recorded", () => {
  const { service } = open();
  service.handle(
    parse({
      type: "lyre.routing.list.save.request",
      requestId: "r1",
      list: { entries: [{ id: "a", providerId: "cli-account-codex-1" }] },
    }),
  );
  const usage = service.handle(parse({ type: "lyre.routing.usage.get.request", requestId: "r2" }));
  expect(usage.type === "lyre.routing.usage.get.response" && usage.payload.entries).toEqual([
    { entryId: "a", providerId: "cli-account-codex-1", status: "available" },
  ]);
});

test("responses never carry credentials", () => {
  const { service } = open();
  const response = service.handle(
    parse({ type: "lyre.routing.list.get.request", requestId: "r1" }),
  );
  expect(JSON.stringify(response)).not.toMatch(/apiKey|secret|sk-|token/i);
});

test("a new routed chat starts on the first usable entry, enrolled with its service", () => {
  const { service } = open();
  expect(service.resolveCreation()).toBeNull();
  service.handle(
    parse({
      type: "lyre.routing.list.save.request",
      requestId: "r1",
      list: {
        entries: [
          { id: "gone", providerId: "removed-key" },
          { id: "b", providerId: "direct-key-claude", modelId: "claude-opus" },
        ],
      },
    }),
  );
  const start = service.resolveCreation();
  expect(start).toMatchObject({ providerId: "direct-key-claude", modelId: "claude-opus" });
  expect(start?.enrollment.entryId).toBe("b");
  // Routing state is host storage, not labels.
  expect(start).not.toHaveProperty("labels");
});

test("warnings travel on the list response and an old client's schema still parses it", () => {
  const { service } = createAmbleRouting({
    home,
    catalog: {
      describe: (id) =>
        describeRoutingConnection(id, {
          label: id,
          directKeySource: "openrouter",
        }),
    },
  });
  const saved = service.handle(
    parse({
      type: "lyre.routing.list.save.request",
      requestId: "r1",
      list: {
        entries: [
          { id: "a", providerId: "or-1" },
          { id: "b", providerId: "or-2" },
        ],
      },
    }),
  );
  const list = saved.type === "lyre.routing.list.save.response" ? saved.payload.list : null;
  expect(list?.warnings?.[0]).toMatchObject({
    code: "LYRE_ROUTING_OPENROUTER_MULTIPLE",
    entryIds: ["a", "b"],
  });
  expect(list?.connections?.map((view) => view.available)).toEqual([true, true]);
  SessionOutboundMessageSchema.parse(saved);
});

test("usage names the active entry and omits it when nothing can run", () => {
  const { service } = open();
  const usage = () =>
    service.handle(parse({ type: "lyre.routing.usage.get.request", requestId: "r" }));
  expect(usage().type === "lyre.routing.usage.get.response" && usage().payload).not.toHaveProperty(
    "activeEntryId",
  );
  service.handle(
    parse({
      type: "lyre.routing.list.save.request",
      requestId: "r1",
      list: {
        entries: [
          { id: "gone", providerId: "removed-key" },
          { id: "b", providerId: "direct-key-claude" },
        ],
      },
    }),
  );
  const response = usage();
  expect(
    response.type === "lyre.routing.usage.get.response" && response.payload.activeEntryId,
  ).toBe("b");
  SessionOutboundMessageSchema.parse(response);
  expect(service.providerEntry().status).toBe("ready");
});

test("the usage response carries a health snapshot that validates against the protocol", () => {
  const { service } = open();
  const response = service.handle(
    parse({ type: "lyre.routing.usage.get.request", requestId: "h1" }),
  );
  expect(SessionOutboundMessageSchema.parse(response)).toMatchObject({
    payload: { health: { enabled: false } },
  });
});
