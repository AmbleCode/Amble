import { describe, expect, it, vi } from "vitest";
import type { ClientPreviewBridge } from "@/desktop/host";
import { createClientPreviewModel } from "./model";
import { clientPreviewInvitationLink, parseClientPreviewInvitation } from "./invitation";
import { teamInvitationLink } from "./team-invitation";
import { filterAuthorizedEntries } from "@/features/diagnostics/error-history/scope";
import { useErrorHistoryStore } from "@/features/diagnostics/error-history/store";
import { authorizedScopeFromConnections } from "@/features/diagnostics/error-history/authorization";
import { recordDeviceError } from "@/features/diagnostics/error-history/record";

function fixture(overrides: Partial<ClientPreviewBridge> = {}) {
  const bridge: ClientPreviewBridge = {
    hostState: async () => ({ targets: [], devices: [] }),
    connections: async () => [],
    approve: vi.fn(),
    enroll: vi.fn(),
    revoke: vi.fn(),
    open: async () => ({ viewerId: "viewer", url: "http://127.0.0.1:10000", partition: "private" }),
    close: vi.fn(async () => {}),
    state: async () => ({ state: "ready" }),
    ...overrides,
  };
  const browsers = { create: () => "browser", ready: vi.fn(), remove: vi.fn() };
  return { bridge, browsers, model: createClientPreviewModel(bridge, browsers) };
}

describe("private viewer lifecycle", () => {
  it("retries a source switch during admission once, and never retries access denial", async () => {
    const open = vi
      .fn<ClientPreviewBridge["open"]>()
      .mockRejectedValueOnce(new Error("PREVIEW_SOURCE_CHANGED"))
      .mockResolvedValue({ viewerId: "new", url: "http://127.0.0.1:10000", partition: "private" });
    const { model } = fixture({ open });
    try {
      await model.open("connection");
      expect(open).toHaveBeenCalledTimes(2);
      expect(model.getState().viewer?.viewerId).toBe("new");
      open.mockReset().mockRejectedValue(new Error("PREVIEW_ACCESS_DENIED"));
      await model.open("connection");
      expect(open).toHaveBeenCalledTimes(1);
      expect(model.getState().viewer).toBeNull();
    } finally {
      model.close();
    }
  });
  it("reopens the same admitted connection after a source change and retires its old browser", async () => {
    vi.useFakeTimers();
    let opened = 0;
    const open = vi.fn<ClientPreviewBridge["open"]>(async (_input) => ({
      viewerId: `viewer-${++opened}`,
      url: "http://127.0.0.1:10000",
      partition: "private",
    }));
    const state = vi.fn<ClientPreviewBridge["state"]>(async ({ viewerId }) =>
      viewerId === "viewer-1"
        ? { state: "disconnected", code: "PREVIEW_SOURCE_CHANGED" }
        : { state: "ready" },
    );
    const { model, bridge, browsers } = fixture({
      connections: async () => [{ connectionId: "admitted", label: "Phone" }],
      open,
      state,
    });
    try {
      await model.refresh();
      await model.open("admitted");
      await vi.advanceTimersByTimeAsync(1100);
      expect(open).toHaveBeenCalledTimes(2);
      expect(open).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ connectionId: "admitted" }),
      );
      expect(open).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ connectionId: "admitted" }),
      );
      expect(bridge.close).toHaveBeenCalledWith({ viewerId: "viewer-1" });
      expect(browsers.remove).toHaveBeenCalled();
      expect(model.getState().activeConnectionId).toBe("admitted");
    } finally {
      model.close();
      vi.useRealTimers();
    }
  });
  it("records an admitted viewer connection failure in its authorized session scope", async () => {
    useErrorHistoryStore.getState().clearAll();
    const { model } = fixture({
      connections: async () => [{ connectionId: "connection", label: "Phone" }],
      open: async () => {
        throw new Error("PREVIEW_CONNECTION_TIMEOUT: secret-token");
      },
    });

    await model.refresh();
    await model.open("connection");

    recordDeviceError({ code: "PREVIEW_DISCONNECTED" });
    const entries = useErrorHistoryStore.getState().entries;
    expect(
      filterAuthorizedEntries(
        entries,
        authorizedScopeFromConnections(model.getState().connections),
      ),
    ).toHaveLength(1);
    expect(filterAuthorizedEntries(entries, { projectIds: [], sessionIds: ["other"] })).toEqual([]);
    expect(filterAuthorizedEntries(entries, { projectIds: [], sessionIds: [] })).toEqual([]);
    expect(entries.some((entry) => entry.sessionId === "connection")).toBe(true);
    expect(JSON.stringify(entries)).not.toContain("secret-token");
    model.close();
  });

  it("does not record a late open failure after the viewer screen closes", async () => {
    useErrorHistoryStore.getState().clearAll();
    let rejectOpen!: (error: Error) => void;
    const { model } = fixture({
      connections: async () => [{ connectionId: "admitted", label: "Phone" }],
      open: () =>
        new Promise((_resolve, reject) => {
          rejectOpen = reject;
        }),
    });
    await model.refresh();
    const opening = model.open("admitted");
    await Promise.resolve();
    model.close();
    rejectOpen(new Error("PREVIEW_CONNECTION_TIMEOUT"));
    await opening;
    expect(useErrorHistoryStore.getState().entries).toEqual([]);
  });

  it("does not attach an unmatched caller id to a viewer failure", async () => {
    useErrorHistoryStore.getState().clearAll();
    const { model } = fixture({
      connections: async () => [{ connectionId: "admitted", label: "Phone" }],
      open: async () => {
        throw new Error("PREVIEW_CONNECTION_TIMEOUT");
      },
    });

    await model.refresh();
    await model.open("credential-shaped-caller-input");

    expect(useErrorHistoryStore.getState().entries).toEqual([]);
    model.close();
  });

  it("keeps the admitted session while recording a live disconnect", async () => {
    useErrorHistoryStore.getState().clearAll();
    const { model } = fixture({
      connections: async () => [{ connectionId: "admitted", label: "Phone" }],
      state: async () => ({ state: "disconnected", code: "PREVIEW_DISCONNECTED" }),
    });

    await model.refresh();
    await model.open("admitted");
    await Promise.resolve();
    await Promise.resolve();

    const entries = useErrorHistoryStore.getState().entries;
    expect(entries[0]?.sessionId).toBe("admitted");
    expect(
      filterAuthorizedEntries(entries, { projectIds: [], sessionIds: ["admitted"] }),
    ).toHaveLength(1);
    model.close();
  });

  it("offers an iOS update when the native viewer profile is unsupported", async () => {
    const { model } = fixture({
      open: async () => {
        throw new Error("RUNTIME_PROFILE_UNSUPPORTED");
      },
    });
    await model.open("connection");
    expect(model.getState().viewer).toBeNull();
    expect(model.getState().error).toContain("iOS 18.4 or later");
    model.close();
  });
  it("explains a legacy preview limit with host update guidance and preserves chat and pairing state", async () => {
    const { model } = fixture({
      open: async () => {
        throw new Error("PREVIEW_PAID_REQUIRED");
      },
    });
    await model.open("connection");
    expect(model.getState().viewer).toBeNull();
    expect(model.getState().error).toContain("Remote chat and images are still available");
    expect(model.getState().error).toContain("Amble Premium and above");
    model.close();
  });
  it("publishes app approvals as links and accepts the link format", async () => {
    const invitation = {
      code: "one-use",
      offer: {
        serverId: "server-1",
        daemonPublicKeyB64: "key",
        relayEndpoint: "relay.example:443",
        relayUseTls: true,
      },
    };
    const enroll = vi.fn(async () => ({ connectionId: "connection", label: "Phone" }));
    const { model } = fixture({
      approve: vi.fn(async () => invitation),
      enroll,
    });

    await model.approve({ workspaceId: "workspace", scriptName: "dev", title: "App" }, "Phone");

    const link = model.getState().invitation;
    expect(link).toBe(clientPreviewInvitationLink(invitation));
    expect(parseClientPreviewInvitation(link ?? "")).toEqual(invitation);

    await model.enroll(link ?? "");
    expect(enroll).toHaveBeenCalledWith(invitation);
    model.close();
  });

  it("redeems a team link through enrollTeam without touching the single-user path", async () => {
    const offer = {
      serverId: "server-1",
      daemonPublicKeyB64: "key",
      relayEndpoint: "relay.example:443",
      relayUseTls: true,
    };
    const teamLink = teamInvitationLink({
      code: "team-code",
      teamId: "team-1",
      expiresAt: Date.now() + 3_600_000,
      offer,
    });
    const enroll = vi.fn(async () => ({ connectionId: "connection", label: "Phone" }));
    const enrollTeam = vi.fn(async () => ({
      connections: [{ connectionId: "connection", label: "Phone" }],
    }));
    const { model } = fixture({ enroll, enrollTeam });
    expect(model.getState().error).toBeNull();

    await model.enroll(teamLink);

    expect(enrollTeam).toHaveBeenCalledWith({ code: "team-code", offer });
    expect(enroll).not.toHaveBeenCalled();
    expect(model.getState().error).toBeNull();
    model.close();
  });

  it("closes a late open result after the screen has gone away", async () => {
    let resolve!: (value: Awaited<ReturnType<ClientPreviewBridge["open"]>>) => void;
    const result = new Promise<Awaited<ReturnType<ClientPreviewBridge["open"]>>>((done) => {
      resolve = done;
    });
    const { bridge, browsers, model } = fixture({ open: () => result });
    const opening = model.open("connection");
    await Promise.resolve();
    model.close();
    resolve({ viewerId: "late", url: "http://127.0.0.1:10000", partition: "private" });
    await opening;
    expect(bridge.close).toHaveBeenCalledWith({ viewerId: "late" });
    expect(browsers.ready).not.toHaveBeenCalled();
    expect(browsers.remove).toHaveBeenCalledWith("browser");
  });

  it("does not let an old status response replace the next viewer", async () => {
    let finishOld!: (value: Awaited<ReturnType<ClientPreviewBridge["state"]>>) => void;
    const old = new Promise<Awaited<ReturnType<ClientPreviewBridge["state"]>>>((done) => {
      finishOld = done;
    });
    const { model } = fixture({
      state: vi.fn().mockReturnValueOnce(old).mockResolvedValue({ state: "revoked" }),
    });
    await model.open("first");
    await model.open("second");
    finishOld({ state: "ready" });
    await Promise.resolve();
    expect(model.getState().viewerState?.state).toBe("revoked");
    model.close();
  });

  it("removes renderer state even when close fails, with a visible diagnostic", async () => {
    const { model, browsers } = fixture({
      close: async () => {
        throw new Error("private host details");
      },
      state: async () => ({ state: "revoked" }),
    });
    await model.open("connection");
    await model.stopViewer();
    expect(model.getState().viewer).toBeNull();
    expect(browsers.remove).toHaveBeenCalledWith("browser");
    expect(model.getState().error).toContain("PREVIEW_CLIENT_FAILED");
    expect(model.getState().error).not.toContain("private host details");
    model.close();
  });
});
