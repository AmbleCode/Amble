import { EventEmitter } from "node:events";
import { setImmediate as nextEventLoopTurn } from "node:timers/promises";
import { describe, expect, it, vi } from "vitest";
import type { WebContents } from "electron";
import { DesktopCrossHostAgentBridge } from "./index.js";

class Sender extends EventEmitter {
  id = 17;
  sent: Array<{ channel: string; payload: unknown }> = [];
  navigate(isMainFrame = true, isSameDocument = false) {
    this.emit("did-start-navigation", {
      url: "paseo://app/",
      isMainFrame,
      isSameDocument,
      frame: null,
    });
  }
  isDestroyed() {
    return false;
  }
  send(channel: string, payload: unknown) {
    this.sent.push({ channel, payload });
  }
}

describe("trusted desktop cross-host responder", () => {
  it("refuses a response when its renderer stops while the wire schema loads", async () => {
    const sender = new Sender();
    const owner = vi.fn(async (route: string) =>
      route === "/poll" ? new Promise(() => {}) : { ok: true },
    );
    const bridge = new DesktopCrossHostAgentBridge(owner);
    await bridge.start(sender as unknown as WebContents);
    const response = bridge.respond(sender as unknown as WebContents, {});
    await bridge.stop(sender as unknown as WebContents);
    await expect(response).rejects.toThrow("CROSS_HOST_RESPONDER_DENIED");
    expect(owner.mock.calls.map(([route]) => route)).not.toContain("/respond");
  });

  it.each(["viewer", "unknown", null])(
    "rejects a present invalid caller role %s",
    async (callerRole) => {
      const sender = new Sender();
      const owner = vi.fn(async (route: string) => {
        if (route === "/poll") return new Promise(() => {});
        if (route === "/authorize") return { allowed: true, callerRole };
        return { ok: true };
      });
      const bridge = new DesktopCrossHostAgentBridge(owner);
      await bridge.start(sender as unknown as WebContents);
      await expect(
        bridge.authorization(sender as unknown as WebContents, "request"),
      ).resolves.toEqual({ allowed: false });
      await expect(bridge.authorize(sender as unknown as WebContents, "request")).resolves.toBe(
        false,
      );
      await bridge.close();
    },
  );
  it.each(["owner", "developer", "granted"] as const)(
    "forwards the broker's %s role while preserving boolean authorization",
    async (callerRole) => {
      const sender = new Sender();
      const owner = vi.fn(async (route: string) => {
        if (route === "/poll") return new Promise(() => {});
        if (route === "/authorize") return { allowed: true, callerRole };
        return { ok: true };
      });
      const bridge = new DesktopCrossHostAgentBridge(owner);
      await bridge.start(sender as unknown as WebContents);
      await expect(
        bridge.authorization(sender as unknown as WebContents, "request"),
      ).resolves.toEqual({ allowed: true, callerRole });
      await expect(bridge.authorize(sender as unknown as WebContents, "request")).resolves.toBe(
        true,
      );
      await bridge.close();
    },
  );

  it("keeps legacy explicitly granted authorization and discards a role after renderer retirement", async () => {
    const sender = new Sender();
    const owner = vi.fn(async (route: string) => {
      if (route === "/poll") return new Promise(() => {});
      if (route === "/authorize") return { allowed: true };
      return { ok: true };
    });
    const bridge = new DesktopCrossHostAgentBridge(owner);
    await bridge.start(sender as unknown as WebContents);
    await expect(
      bridge.authorization(sender as unknown as WebContents, "request"),
    ).resolves.toEqual({ allowed: true, callerRole: "granted" });
    owner.mockImplementation(async (route: string) => {
      if (route === "/authorize") {
        await bridge.stop(sender as unknown as WebContents);
        return { allowed: true, callerRole: "owner" };
      }
      return { ok: true };
    });
    await expect(
      bridge.authorization(sender as unknown as WebContents, "request"),
    ).resolves.toEqual({ allowed: false });
  });

  it("logs only bounded lifecycle metadata for poll failure and renderer disposal", async () => {
    const sender = new Sender();
    const info = vi.fn();
    const owner = vi.fn(async (route: string) => {
      if (route === "/poll") throw new Error("PREVIEW_CONNECTION_TIMEOUT");
      return { ok: true };
    });
    const bridge = new DesktopCrossHostAgentBridge(owner, { info });
    await bridge.start(sender as unknown as WebContents);
    await vi.waitFor(() =>
      expect(info).toHaveBeenCalledWith(
        "[cross-host-agent-bridge] lifecycle",
        expect.objectContaining({ reason: "poll_failed" }),
      ),
    );
    const recorded = JSON.stringify(info.mock.calls);
    expect(recorded).toContain('"senderId":17');
    expect(recorded).toContain('"errorClass":"owner_timeout"');
    expect(recorded).not.toContain("PREVIEW_CONNECTION_TIMEOUT");
    expect(recorded).not.toMatch(/"token":/);
    expect(owner).toHaveBeenCalledWith("/unregister", { token: expect.any(String) });
    await bridge.close();
  });

  it("distinguishes navigation from an explicit renderer stop", async () => {
    const info = vi.fn();
    const owner = vi.fn(async (route: string) =>
      route === "/poll" ? new Promise(() => {}) : { ok: true },
    );
    const bridge = new DesktopCrossHostAgentBridge(owner, { info });
    const first = new Sender();
    await bridge.start(first as unknown as WebContents);
    first.navigate();
    await vi.waitFor(() =>
      expect(info).toHaveBeenCalledWith(
        "[cross-host-agent-bridge] lifecycle",
        expect.objectContaining({ reason: "renderer_navigation" }),
      ),
    );
    const second = new Sender();
    await bridge.start(second as unknown as WebContents);
    await bridge.stop(second as unknown as WebContents);
    expect(info.mock.calls.some(([, fields]) => fields.reason === "renderer_stop")).toBe(true);
  });

  it("never records arbitrary poll errors or response content", async () => {
    const info = vi.fn();
    const owner = vi.fn(async (route: string) => {
      if (route === "/poll") throw new Error("private prompt token=secret");
      return { ok: true };
    });
    const bridge = new DesktopCrossHostAgentBridge(owner, { info });
    await bridge.start(new Sender() as unknown as WebContents);
    await vi.waitFor(() =>
      expect(info).toHaveBeenCalledWith(
        "[cross-host-agent-bridge] lifecycle",
        expect.objectContaining({ errorClass: "other" }),
      ),
    );
    const recorded = JSON.stringify(info.mock.calls);
    expect(recorded).not.toContain("private prompt");
    expect(recorded).not.toContain("token=secret");
  });

  it("keeps the registration token in Main and closes on navigation", async () => {
    const sender = new Sender();
    let releasePoll!: (value: unknown) => void;
    const poll = new Promise((resolve) => {
      releasePoll = resolve;
    });
    let polls = 0;
    const owner = vi.fn(async (route: string) => {
      if (route === "/poll") return ++polls === 1 ? poll : new Promise(() => {});
      return { ok: true };
    });
    const bridge = new DesktopCrossHostAgentBridge(owner);
    await bridge.start(sender as unknown as WebContents);
    expect(owner).toHaveBeenCalledWith("/register", {
      token: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    releasePoll({ request: { requestId: "one", operation: "inspect" } });
    await vi.waitFor(() => expect(sender.sent).toHaveLength(1));
    expect(sender.sent).toEqual([
      {
        channel: "paseo:event:cross-host-agent",
        payload: { requestId: "one", operation: "inspect" },
      },
    ]);
    sender.navigate();
    await Promise.resolve();
    expect(owner).toHaveBeenCalledWith("/unregister", { token: expect.any(String) });
  });

  it("denies a response from a different renderer", async () => {
    const sender = new Sender();
    const owner = vi.fn(async (route: string) =>
      route === "/poll" ? new Promise(() => {}) : { ok: true },
    );
    const bridge = new DesktopCrossHostAgentBridge(owner);
    await bridge.start(sender as unknown as WebContents);
    await expect(bridge.respond(new Sender() as unknown as WebContents, {})).rejects.toThrow(
      "CROSS_HOST_RESPONDER_DENIED",
    );
    await expect(
      bridge.authorize(new Sender() as unknown as WebContents, "request"),
    ).rejects.toThrow("CROSS_HOST_RESPONDER_DENIED");
    await bridge.close();
  });

  it("keeps one responder across windows and permits takeover only after navigation", async () => {
    const first = new Sender();
    const second = new Sender();
    const owner = vi.fn(async (route: string) =>
      route === "/poll" ? new Promise(() => {}) : { ok: true },
    );
    const bridge = new DesktopCrossHostAgentBridge(owner);
    await Promise.all([
      bridge.start(first as unknown as WebContents),
      bridge.start(second as unknown as WebContents),
    ]);
    expect(owner.mock.calls.filter(([route]) => route === "/register")).toHaveLength(1);
    await bridge.start(second as unknown as WebContents);
    expect(owner.mock.calls.filter(([route]) => route === "/register")).toHaveLength(1);
    first.navigate();
    await vi.waitFor(() =>
      expect(owner).toHaveBeenCalledWith("/unregister", { token: expect.any(String) }),
    );
    await bridge.start(second as unknown as WebContents);
    expect(owner.mock.calls.filter(([route]) => route === "/register")).toHaveLength(2);
    await bridge.close();
  });

  it.each([
    { isMainFrame: false, isSameDocument: false },
    { isMainFrame: false, isSameDocument: true },
    { isMainFrame: true, isSameDocument: true },
  ])("preserves the responder and pending delivery for navigation %j", async (details) => {
    const sender = new Sender();
    let releasePoll!: (value: unknown) => void;
    const pendingPoll = new Promise((resolve) => {
      releasePoll = resolve;
    });
    let polls = 0;
    const owner = vi.fn(async (route: string) => {
      if (route === "/poll") return ++polls === 1 ? pendingPoll : new Promise(() => {});
      return route === "/authorize" ? { allowed: true, callerRole: "owner" } : { ok: true };
    });
    const bridge = new DesktopCrossHostAgentBridge(owner);
    await bridge.start(sender as unknown as WebContents);
    sender.navigate(details.isMainFrame, details.isSameDocument);
    await bridge.start(new Sender() as unknown as WebContents);
    expect(owner.mock.calls.filter(([route]) => route === "/register")).toHaveLength(1);
    expect(owner.mock.calls.filter(([route]) => route === "/unregister")).toHaveLength(0);
    await expect(bridge.authorize(sender as unknown as WebContents, "request")).resolves.toBe(true);
    releasePoll({ request: { requestId: "still-current", operation: "inspect" } });
    await vi.waitFor(() => expect(sender.sent).toHaveLength(1));
    await bridge.close();
  });

  it.each(["navigation", "destroyed", "render-process-gone"])(
    "rejects late delivery and allows a fresh responder after %s",
    async (reason) => {
      const sender = new Sender();
      let releasePoll!: (value: unknown) => void;
      const pendingPoll = new Promise((resolve) => {
        releasePoll = resolve;
      });
      let polls = 0;
      const owner = vi.fn(async (route: string) => {
        if (route === "/poll") return ++polls === 1 ? pendingPoll : new Promise(() => {});
        return { ok: true };
      });
      const bridge = new DesktopCrossHostAgentBridge(owner);
      await bridge.start(sender as unknown as WebContents);
      if (reason === "navigation") sender.navigate();
      else sender.emit(reason);
      await vi.waitFor(() =>
        expect(owner).toHaveBeenCalledWith("/unregister", { token: expect.any(String) }),
      );
      expect(owner.mock.calls.filter(([route]) => route === "/unregister")).toHaveLength(1);
      const replacement = new Sender();
      await bridge.start(replacement as unknown as WebContents);
      releasePoll({ request: { requestId: "retired", operation: "inspect" } });
      await nextEventLoopTurn();
      expect(sender.sent).toHaveLength(0);
      expect(replacement.sent).toHaveLength(0);
      expect(owner.mock.calls.filter(([route]) => route === "/register")).toHaveLength(2);
      await expect(bridge.authorize(sender as unknown as WebContents, "retired")).rejects.toThrow(
        "CROSS_HOST_RESPONDER_DENIED",
      );
      await bridge.close();
    },
  );

  it("retires a registration that completes after its renderer stops", async () => {
    const sender = new Sender();
    let release!: () => void;
    const register = new Promise<void>((resolve) => {
      release = resolve;
    });
    const owner = vi.fn(async (route: string) => {
      if (route === "/register") await register;
      return route === "/poll" ? new Promise(() => {}) : { ok: true };
    });
    const bridge = new DesktopCrossHostAgentBridge(owner);
    const start = bridge.start(sender as unknown as WebContents);
    await vi.waitFor(() =>
      expect(owner).toHaveBeenCalledWith("/register", { token: expect.any(String) }),
    );
    await bridge.stop(sender as unknown as WebContents);
    release();
    await start;
    expect(owner.mock.calls.filter(([route]) => route === "/unregister")).toHaveLength(1);
    await expect(bridge.authorize(sender as unknown as WebContents, "request")).rejects.toThrow(
      "CROSS_HOST_RESPONDER_DENIED",
    );
  });

  it("does not register when the renderer stops before the first register await", async () => {
    const sender = new Sender();
    const owner = vi.fn(async (route: string) =>
      route === "/poll" ? new Promise(() => {}) : { ok: true },
    );
    const bridge = new DesktopCrossHostAgentBridge(owner);
    const pending = bridge.start(sender as unknown as WebContents);
    await bridge.stop(sender as unknown as WebContents);
    await pending;
    expect(owner.mock.calls.filter(([route]) => route === "/register")).toHaveLength(0);
    await expect(bridge.authorize(sender as unknown as WebContents, "request")).rejects.toThrow(
      "CROSS_HOST_RESPONDER_DENIED",
    );
  });

  it("serializes two waiting windows after a cancelled registration", async () => {
    const first = new Sender();
    const second = new Sender();
    const third = new Sender();
    let release!: () => void;
    const pendingFirst = new Promise<void>((resolve) => {
      release = resolve;
    });
    let registrations = 0;
    const owner = vi.fn(async (route: string) => {
      if (route === "/register" && ++registrations === 1) await pendingFirst;
      return route === "/poll" ? new Promise(() => {}) : { ok: true };
    });
    const bridge = new DesktopCrossHostAgentBridge(owner);
    const pendingStart = bridge.start(first as unknown as WebContents);
    await vi.waitFor(() => expect(registrations).toBe(1));
    await bridge.stop(first as unknown as WebContents);
    const secondStart = bridge.start(second as unknown as WebContents);
    const thirdStart = bridge.start(third as unknown as WebContents);
    release();
    await Promise.all([pendingStart, secondStart, thirdStart]);
    expect(owner.mock.calls.filter(([route]) => route === "/register")).toHaveLength(2);
    expect(owner.mock.calls.filter(([route]) => route === "/unregister")).toHaveLength(1);
    await expect(bridge.authorize(third as unknown as WebContents, "request")).rejects.toThrow(
      "CROSS_HOST_RESPONDER_DENIED",
    );
    await bridge.close();
  });
});
