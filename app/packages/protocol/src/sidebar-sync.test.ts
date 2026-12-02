import { describe, expect, it } from "vitest";
import {
  SidebarSyncEntriesSchema,
  SidebarSyncEntrySchema,
  SidebarSyncExchangeRequestSchema,
  compareSidebarSyncEntries,
} from "./sidebar-sync.js";
import { SessionInboundMessageSchema, parseServerInfoStatusPayload } from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";
const entry = (value: unknown = true) => ({ value, clock: 1, sourceId: "phone" });
describe("sidebar presentation contract", () => {
  it("retains stamped tombstones and supported presentation values", () => {
    for (const value of [
      null,
      false,
      "project",
      ["host/project"],
      [{ id: "one", name: "Work", keys: ["project"] }],
    ]) {
      expect(SidebarSyncEntriesSchema.parse({ field: entry(value) })).toEqual({
        field: entry(value),
      });
    }
    const request = {
      type: "sidebar.sync.exchange.request",
      requestId: "one",
      changes: { field: entry() },
    };
    expect(SessionInboundMessageSchema.parse(request)).toEqual(
      SidebarSyncExchangeRequestSchema.parse(request),
    );
  });
  it("rejects unknown entry fields, arbitrary objects, unsafe clocks and prototype keys", () => {
    for (const value of [
      { value: { secret: "no" }, clock: 1, sourceId: "phone" },
      { ...entry(), clock: -1 },
      { ...entry(), clock: 1.2 },
      { ...entry(), clock: Number.MAX_SAFE_INTEGER + 1 },
      { ...entry(), sourceId: "" },
      { ...entry(), extra: "not retained" },
    ])
      expect(SidebarSyncEntrySchema.safeParse(value).success).toBe(false);
    expect(
      SidebarSyncEntriesSchema.safeParse(
        JSON.parse('{"__proto__":{"value":true,"clock":0,"sourceId":"x"}}'),
      ).success,
    ).toBe(false);
  });
  it("bounds count, keys, arrays and canonical UTF8 byte size", () => {
    expect(
      SidebarSyncEntriesSchema.safeParse(
        Object.fromEntries(Array.from({ length: 2049 }, (_, i) => [String(i), entry()])),
      ).success,
    ).toBe(false);
    expect(SidebarSyncEntriesSchema.safeParse({ ["x".repeat(2049)]: entry() }).success).toBe(false);
    expect(
      SidebarSyncEntriesSchema.safeParse({ field: entry(Array.from({ length: 1025 }, () => "x")) })
        .success,
    ).toBe(false);
    expect(
      SidebarSyncEntriesSchema.safeParse(
        Object.fromEntries(
          Array.from({ length: 25 }, (_, i) => [String(i), entry("\u754c".repeat(4096))]),
        ),
      ).success,
    ).toBe(false);
  });
  it("uses clock then code-unit source order and keeps equal stamps equal", () => {
    expect(
      compareSidebarSyncEntries(
        { value: null, clock: 2, sourceId: "a" },
        { value: true, clock: 1, sourceId: "z" },
      ),
    ).toBe(1);
    expect(
      compareSidebarSyncEntries(
        { value: null, clock: 1, sourceId: "Z" },
        { value: true, clock: 1, sourceId: "a" },
      ),
    ).toBe(-1);
    expect(
      compareSidebarSyncEntries(
        { value: null, clock: 1, sourceId: "a" },
        { value: true, clock: 1, sourceId: "a" },
      ),
    ).toBe(0);
  });
  it("keeps optional host compatibility and canonical outbound validation", () => {
    expect(
      parseServerInfoStatusPayload({
        status: "server_info",
        serverId: "host",
        hostname: null,
        version: null,
      })?.features?.sidebarSync,
    ).toBeUndefined();
    const message = {
      type: "session",
      message: {
        type: "sidebar.sync.exchange.response",
        payload: { requestId: "r", entries: { field: entry() } },
      },
    };
    expect(validateWSOutboundMessage(message).success).toBe(true);
    message.message.payload.entries.field = { ...entry(), extra: "no" } as ReturnType<typeof entry>;
    expect(validateWSOutboundMessage(message).success).toBe(false);
  });
});
