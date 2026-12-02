import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APP_ACCESS_REQUEST_TTL_MS,
  ComputerUseAppAccessRequests,
  type AppAccessEvent,
} from "./access-requests.js";
import type { ComputerUseSettings } from "./settings.js";

function createHarness(initial: ComputerUseSettings) {
  let settings = initial;
  const events: AppAccessEvent[] = [];
  const saves: ComputerUseSettings[] = [];
  const requests = new ComputerUseAppAccessRequests({
    readSettings: () => settings,
    saveSettings: (next) => {
      saves.push(next);
      settings = next;
    },
    emit: (_agentId, event) => events.push(event),
  });
  const pendingId = () => {
    const requested = events.find((event) => event.type === "requested");
    if (!requested) throw new Error("no prompt was raised");
    return requested.requestId;
  };
  return {
    requests,
    events,
    saves,
    pendingId,
    setSettings: (next: ComputerUseSettings) => {
      settings = next;
    },
    current: () => settings,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("ComputerUseAppAccessRequests", () => {
  it("adds exactly the requested app only after the local owner allows it", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: ["TextEdit"] });
    const result = harness.requests.request({
      agentId: "a1",
      app: "  Google   Chrome ",
      reason: "x",
    });

    expect(harness.saves).toEqual([]);
    expect(harness.events[0]).toMatchObject({ type: "requested", app: "Google Chrome" });

    harness.requests.respond({
      agentId: "a1",
      requestId: harness.pendingId(),
      allow: true,
      owner: true,
    });

    await expect(result).resolves.toEqual({ status: "allowed", app: "Google Chrome" });
    expect(harness.current()).toEqual({
      enabled: true,
      appAllowlist: ["TextEdit", "Google Chrome"],
    });
  });

  it("ignores an Allow that did not come from the local owner and keeps the prompt open", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: [] });
    const result = harness.requests.request({ agentId: "a1", app: "Finder" });
    const requestId = harness.pendingId();

    expect(
      harness.requests.respond({ agentId: "a1", requestId, allow: true, owner: false }),
    ).toBe(false);
    expect(harness.saves).toEqual([]);

    harness.requests.respond({ agentId: "a1", requestId, allow: false, owner: false });
    await expect(result).resolves.toEqual({ status: "denied", app: "Finder" });
    expect(harness.saves).toEqual([]);
  });

  it("ignores an answer addressed to another agent", () => {
    const harness = createHarness({ enabled: true, appAllowlist: [] });
    void harness.requests.request({ agentId: "a1", app: "Finder" });
    expect(
      harness.requests.respond({
        agentId: "a2",
        requestId: harness.pendingId(),
        allow: true,
        owner: true,
      }),
    ).toBe(false);
    expect(harness.saves).toEqual([]);
  });

  it("changes nothing when the owner turns computer use off while the prompt is open", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: [] });
    const result = harness.requests.request({ agentId: "a1", app: "Finder" });
    harness.setSettings({ enabled: false, appAllowlist: [] });

    harness.requests.respond({
      agentId: "a1",
      requestId: harness.pendingId(),
      allow: true,
      owner: true,
    });

    await expect(result).resolves.toMatchObject({ status: "unavailable", reason: "disabled" });
    expect(harness.saves).toEqual([]);
  });

  it("does not prompt when the switch is off, the app is already listed or the name is unusable", async () => {
    const off = createHarness({ enabled: false, appAllowlist: [] });
    await expect(off.requests.request({ agentId: "a1", app: "Finder" })).resolves.toMatchObject({
      reason: "disabled",
    });

    const listed = createHarness({ enabled: true, appAllowlist: ["TextEdit"] });
    await expect(listed.requests.request({ agentId: "a1", app: " textedit " })).resolves.toEqual({
      status: "already_allowed",
      app: "textedit",
    });

    for (const app of ["", "   ", "Bad\nName", "x".repeat(201)]) {
      await expect(listed.requests.request({ agentId: "a1", app })).resolves.toMatchObject({
        reason: "invalid_app",
      });
    }
    expect(listed.events).toEqual([]);
    expect(off.events).toEqual([]);
  });

  it("shares one prompt for a repeated request and refuses a second app while it waits", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: [] });
    const first = harness.requests.request({ agentId: "a1", app: "Finder" });
    const again = harness.requests.request({ agentId: "a1", app: "finder" });
    await expect(harness.requests.request({ agentId: "a1", app: "Safari" })).resolves.toMatchObject(
      { reason: "request_pending" },
    );
    expect(harness.events.filter((event) => event.type === "requested")).toHaveLength(1);

    harness.requests.respond({
      agentId: "a1",
      requestId: harness.pendingId(),
      allow: false,
      owner: true,
    });
    await expect(first).resolves.toMatchObject({ status: "denied" });
    await expect(again).resolves.toMatchObject({ status: "denied" });
  });

  it("expires an unanswered request without changing the allowlist", async () => {
    vi.useFakeTimers();
    const harness = createHarness({ enabled: true, appAllowlist: [] });
    const result = harness.requests.request({ agentId: "a1", app: "Finder" });
    await vi.advanceTimersByTimeAsync(APP_ACCESS_REQUEST_TTL_MS + 1);

    await expect(result).resolves.toEqual({ status: "expired", app: "Finder" });
    expect(harness.saves).toEqual([]);
    expect(harness.events.at(-1)).toMatchObject({ type: "resolved", state: "expired" });
    // A late answer still belongs to this feature so it never reaches the provider session.
    expect(harness.requests.isAppAccessRequest("a1", harness.pendingId())).toBe(true);
    expect(harness.requests.isAppAccessRequest("a2", harness.pendingId())).toBe(false);
  });

  it("refuses to add past the allowlist bound", async () => {
    const full = Array.from({ length: 50 }, (_, index) => `App ${index}`);
    const harness = createHarness({ enabled: true, appAllowlist: full });
    await expect(
      harness.requests.request({ agentId: "a1", app: "One More" }),
    ).resolves.toMatchObject({
      reason: "list_full",
    });
  });

  it("denies an agent's open request when it is disposed", async () => {
    const harness = createHarness({ enabled: true, appAllowlist: [] });
    const result = harness.requests.request({ agentId: "a1", app: "Finder" });
    harness.requests.dispose("a1");
    await expect(result).resolves.toMatchObject({ status: "denied" });
  });
});
