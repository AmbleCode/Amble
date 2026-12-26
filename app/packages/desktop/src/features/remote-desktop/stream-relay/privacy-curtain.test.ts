import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPrivacyCurtain,
  PRIVACY_CURTAIN_LEASE_MS,
  type CurtainHelperProcess,
} from "./privacy-curtain.js";

class FakeHelper extends EventEmitter implements CurtainHelperProcess {
  readonly written: string[] = [];
  killed = false;
  stdinEnded = false;
  readonly stdin = {
    write: (chunk: string) => this.written.push(chunk),
    end: () => {
      this.stdinEnded = true;
    },
  };
  readonly stdout = {
    on: (_event: "data", listener: (chunk: Buffer | string) => void) => {
      this.on("stdout", listener);
    },
  };
  kill() {
    this.killed = true;
  }
  say(line: string) {
    this.emit("stdout", Buffer.from(`${line}\n`));
  }
}

function rig(options: { spawnFails?: boolean } = {}) {
  const helpers: FakeHelper[] = [];
  const curtain = createPrivacyCurtain({
    spawnHelper: () => {
      if (options.spawnFails) throw new Error("no helper");
      const helper = new FakeHelper();
      helpers.push(helper);
      return helper;
    },
  });
  return { curtain, helpers };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("host privacy curtain", () => {
  it("starts uncovered and starts no helper just to report that", async () => {
    const { curtain, helpers } = rig();
    expect(await curtain.request("status")).toEqual({ status: "applied", active: false });
    expect(await curtain.request("release")).toEqual({ status: "applied", active: false });
    expect(helpers).toHaveLength(0);
  });

  it("covers once the helper says every display is hidden, and a second engage reuses it", async () => {
    const { curtain, helpers } = rig();
    const pending = curtain.request("engage");
    const again = curtain.request("engage");
    helpers[0]!.say("covered");
    expect(await pending).toEqual({ status: "applied", active: true });
    expect(await again).toEqual({ status: "applied", active: true });
    expect(await curtain.request("engage")).toEqual({ status: "applied", active: true });
    expect(helpers).toHaveLength(1);
    expect(await curtain.request("status")).toEqual({ status: "applied", active: true });
  });

  it("lifts the cover on release by telling the helper and closing its input", async () => {
    const { curtain, helpers } = rig();
    const pending = curtain.request("engage");
    helpers[0]!.say("covered");
    await pending;
    expect(await curtain.request("release")).toEqual({ status: "applied", active: false });
    expect(helpers[0]!.written).toEqual(["release\n"]);
    expect(helpers[0]!.stdinEnded).toBe(true);
    expect(helpers[0]!.killed).toBe(true);
    expect(await curtain.request("status")).toEqual({ status: "applied", active: false });
  });

  it("reports the screen visible when the person at the machine dismisses it", async () => {
    const { curtain, helpers } = rig();
    const pending = curtain.request("engage");
    helpers[0]!.say("covered");
    await pending;
    helpers[0]!.say("lifted");
    expect(await curtain.request("status")).toEqual({ status: "applied", active: false });
    // Renewals do not put it back by themselves: a new engage is a new, visible request.
    const next = curtain.request("engage");
    expect(helpers).toHaveLength(2);
    helpers[1]!.say("covered");
    expect(await next).toEqual({ status: "applied", active: true });
  });

  it("treats a helper that crashes as visible", async () => {
    const { curtain, helpers } = rig();
    const pending = curtain.request("engage");
    helpers[0]!.say("covered");
    await pending;
    helpers[0]!.emit("exit");
    expect(await curtain.request("status")).toEqual({ status: "applied", active: false });
  });

  it("refuses when the helper cannot hide anything, cannot start or never answers", async () => {
    const denied = rig();
    const first = denied.curtain.request("engage");
    denied.helpers[0]!.say("denied");
    expect(await first).toMatchObject({ status: "denied", reason: "unavailable" });
    expect(denied.helpers[0]!.killed).toBe(true);

    const none = rig({ spawnFails: true });
    expect(await none.curtain.request("engage")).toMatchObject({ status: "denied" });

    const silent = rig();
    const waiting = silent.curtain.request("engage");
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await waiting).toMatchObject({ status: "denied", reason: "unavailable" });
    expect(silent.helpers[0]!.killed).toBe(true);
    expect(await silent.curtain.request("status")).toEqual({ status: "applied", active: false });
  });

  it("lifts by itself when the daemon stops renewing, and renewal keeps it up", async () => {
    const { curtain, helpers } = rig();
    const pending = curtain.request("engage");
    helpers[0]!.say("covered");
    await pending;
    await vi.advanceTimersByTimeAsync(PRIVACY_CURTAIN_LEASE_MS - 1_000);
    await curtain.request("engage");
    await vi.advanceTimersByTimeAsync(PRIVACY_CURTAIN_LEASE_MS - 1_000);
    expect(await curtain.request("status")).toEqual({ status: "applied", active: true });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await curtain.request("status")).toEqual({ status: "applied", active: false });
    expect(helpers[0]!.killed).toBe(true);
  });

  it("closing the host lifts the cover, and a release during engaging abandons it", async () => {
    const { curtain, helpers } = rig();
    const pending = curtain.request("engage");
    helpers[0]!.say("covered");
    await pending;
    curtain.close();
    expect(helpers[0]!.killed).toBe(true);

    const racing = rig();
    const engaging = racing.curtain.request("engage");
    await racing.curtain.request("release");
    expect(await engaging).toMatchObject({ status: "denied" });
    expect(racing.helpers[0]!.killed).toBe(true);
    expect(await racing.curtain.request("status")).toEqual({ status: "applied", active: false });
  });
});
