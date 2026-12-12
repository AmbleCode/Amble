import { describe, expect, test } from "vitest";
import { RecoveredDatabaseNoticeSchema, ServerInfoStatusPayloadSchema } from "./messages.js";

const notice = {
  recoveredAt: "2026-12-06T10:00:00.000Z",
  quarantinedTo: "/home/person/.amble/paseo.db.corrupt-2026-12-06T10-00-00-000Z",
  readable: true,
  restored: 12,
  unreadable: 1,
  tables: [{ name: "agent_message_queue", restored: 12, unreadable: 1 }],
};

describe("server_info.recoveredDatabase", () => {
  const base = { status: "server_info", serverId: "host" } as const;

  test("a host from before the notice omits it and still parses", () => {
    expect(ServerInfoStatusPayloadSchema.parse(base).recoveredDatabase).toBeUndefined();
  });

  test("a host that recovered its database reports it", () => {
    expect(
      ServerInfoStatusPayloadSchema.parse({ ...base, recoveredDatabase: notice }).recoveredDatabase,
    ).toEqual(notice);
  });

  test("an unknown top-level key is accepted, so an app without this field still parses", () => {
    // A previous release meets `recoveredDatabase` exactly as this one meets a key it never heard of.
    const parsed = ServerInfoStatusPayloadSchema.parse({ ...base, aLaterNotice: notice });
    expect(parsed.serverId).toBe("host");
    expect(parsed.status).toBe("server_info");
  });

  test.each([
    ["a negative count", { ...notice, restored: -1 }],
    ["a missing path", { ...notice, quarantinedTo: "" }],
    ["an unknown key", { ...notice, extra: true }],
    ["too many tables", { ...notice, tables: Array.from({ length: 33 }, () => notice.tables[0]) }],
  ])("rejects %s", (_name, value) => {
    expect(RecoveredDatabaseNoticeSchema.safeParse(value).success).toBe(false);
  });
});
