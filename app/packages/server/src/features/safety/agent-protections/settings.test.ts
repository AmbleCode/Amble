import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AGENT_PROTECTION_KEYS,
  DEFAULT_AGENT_PROTECTIONS,
} from "@getpaseo/protocol/agent-protections";
import {
  SessionInboundMessageSchema,
  type SessionInboundMessage,
  type SessionOutboundMessage,
} from "../../../server/messages.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import {
  AGENT_PROTECTIONS_FILE,
  handleAgentProtectionsRequest,
  currentAgentProtections,
  loadAgentProtections,
  saveAgentProtections,
} from "./settings.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let home: string;

beforeEach(async () => {
  home = await createTempDir("agent-protections-", { cleanup: "manual" });
});

afterEach(async () => {
  await removeTempDir(home);
});

const file = () => join(home, AGENT_PROTECTIONS_FILE);

const EVERY_ON = Object.fromEntries(AGENT_PROTECTION_KEYS.map((key) => [key, true]));

describe("agent protection settings", () => {
  it("protects everything until the saved switches have been read", async () => {
    await writeFile(file(), JSON.stringify({ limitHelperFreedom: false }), "utf8");
    expect(currentAgentProtections(home)).toEqual(EVERY_ON);
    await loadAgentProtections(home);
    expect(currentAgentProtections(home).limitHelperFreedom).toBe(false);
    await saveAgentProtections(home, { limitHelperFreedom: true });
    expect(currentAgentProtections(home).limitHelperFreedom).toBe(true);
  });

  it("uses the defaults when there is no file", async () => {
    expect(await loadAgentProtections(home)).toEqual(DEFAULT_AGENT_PROTECTIONS);
    expect(DEFAULT_AGENT_PROTECTIONS).toEqual({
      limitHelperFreedom: false,
      manageOwnAgentsOnly: false,
      approveOwnAgentsOnly: true,
      protectOwnerSchedules: false,
      protectInternalLabels: true,
    });
  });

  it.each(["", "{", "null", "[]", '"off"', "false"])(
    "protects everything when the file holds %j",
    async (content) => {
      await writeFile(file(), content, "utf8");
      expect(await loadAgentProtections(home)).toEqual(EVERY_ON);
      // A save over a damaged file does not turn the other switches off.
      await saveAgentProtections(home, { manageOwnAgentsOnly: false });
      expect(await loadAgentProtections(home)).toEqual({
        ...EVERY_ON,
        manageOwnAgentsOnly: false,
      });
    },
  );

  it("keeps what the Owner saved, on or off", async () => {
    await writeFile(
      file(),
      JSON.stringify({
        limitHelperFreedom: true,
        manageOwnAgentsOnly: "false",
        approveOwnAgentsOnly: false,
        protectOwnerSchedules: null,
      }),
      "utf8",
    );
    expect(await loadAgentProtections(home)).toEqual({
      limitHelperFreedom: true,
      manageOwnAgentsOnly: true,
      approveOwnAgentsOnly: false,
      protectOwnerSchedules: true,
      protectInternalLabels: true,
    });
  });

  it("saves each change without losing the others or unknown keys", async () => {
    await writeFile(file(), JSON.stringify({ later: "kept" }), "utf8");
    await Promise.all([
      saveAgentProtections(home, { manageOwnAgentsOnly: false }),
      saveAgentProtections(home, { protectOwnerSchedules: false }),
    ]);
    expect(await loadAgentProtections(home)).toEqual({
      ...DEFAULT_AGENT_PROTECTIONS,
      manageOwnAgentsOnly: false,
      protectOwnerSchedules: false,
    });
    expect(JSON.parse(await readFile(file(), "utf8"))).toMatchObject({ later: "kept" });
    await saveAgentProtections(home, { manageOwnAgentsOnly: true });
    expect((await loadAgentProtections(home)).manageOwnAgentsOnly).toBe(true);
  });
});

describe("agent protections are Owner only", () => {
  const get = { type: "agent.protections.get.request", requestId: "r1" } as const;
  const set = {
    type: "agent.protections.set.request",
    requestId: "r2",
    changes: { limitHelperFreedom: false },
  } as const;

  async function send(request: typeof get | typeof set, owner: boolean) {
    const sent: SessionOutboundMessage[] = [];
    await handleAgentProtectionsRequest(request, {
      home,
      canManage: () => owner,
      emit: (message) => sent.push(message),
    });
    return sent;
  }

  it("answers the Owner", async () => {
    expect(await send(set, true)).toEqual([
      {
        type: "agent.protections.set.response",
        payload: {
          requestId: "r2",
          protections: { ...DEFAULT_AGENT_PROTECTIONS, limitHelperFreedom: false },
        },
      },
    ]);
    expect((await send(get, true))[0]).toMatchObject({
      type: "agent.protections.get.response",
      payload: { protections: { limitHelperFreedom: false } },
    });
  });

  it("refuses to read or change them without owner access", async () => {
    for (const request of [get, set]) {
      expect(await send(request, false)).toEqual([
        expect.objectContaining({
          type: "rpc_error",
          payload: expect.objectContaining({ code: "permission_denied" }),
        }),
      ]);
    }
    expect(await loadAgentProtections(home)).toEqual(DEFAULT_AGENT_PROTECTIONS);
  });

  it("is refused at the host boundary for limited, shared and viewer sessions", async () => {
    const owner = new SessionAuthorization(["daemon.manage"]);
    const others = [
      new SessionAuthorization([]),
      new SessionAuthorization(["daemon.read"]),
      new SessionAuthorization(["workspace.read", "workspace.write", "workspace.manage"]),
      new SessionAuthorization(["hub.execute"]),
      new SessionAuthorization(["desktop.use"]),
      new SessionAuthorization(["daemon.manage"], true),
    ];
    for (const request of [get, set]) {
      expect(owner.allowsInbound(request as SessionInboundMessage)).toBe(true);
      for (const other of others) {
        expect(other.allowsInbound(request as SessionInboundMessage)).toBe(false);
      }
    }
  });

  it("drops unknown switches and refuses non-boolean values on the wire", async () => {
    expect(SessionInboundMessageSchema.safeParse(set).success).toBe(true);
    expect(
      SessionInboundMessageSchema.parse({ ...set, changes: { everything: false } }),
    ).not.toHaveProperty("changes.everything");
    expect(
      SessionInboundMessageSchema.safeParse({ ...set, changes: { limitHelperFreedom: "no" } })
        .success,
    ).toBe(false);
  });
});
