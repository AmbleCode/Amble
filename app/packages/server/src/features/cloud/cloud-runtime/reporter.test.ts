import { writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  cloudRuntimeConfiguration,
  createCloudRuntimeReporter,
  type CloudRuntimeHost,
} from "./index.js";
import * as runtimeState from "./private-state.js";
import type { CloudRuntimeCommand, CloudRuntimeHeartbeat } from "@amble/protocol/cloud-runtime";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const directories: string[] = [];
const reporters: Array<{ close(): Promise<void> }> = [];
const instant = "2026-10-22T12:00:00.000Z";
const offer = {
  serverId: "host",
  daemonPublicKeyB64: Buffer.alloc(32, 2).toString("base64"),
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
  hostname: "Cloud",
};
afterEach(async () => {
  await Promise.all(reporters.splice(0).map((item) => item.close()));
  for (const directory of directories.splice(0)) {
    if (
      path.dirname(directory) !== path.resolve(os.tmpdir()) ||
      !path.basename(directory).startsWith("amble-cloud-runtime-")
    )
      throw new Error("cleanup target denied");
    await removeTempDir(directory);
  }
});
async function fixture() {
  const directory = await createTempDir("amble-cloud-runtime-", { cleanup: "manual" });
  directories.push(directory);
  const configuration = {
    computerId: "computer",
    endpoint: "https://control.example/v1/cloud-runtime/computer/heartbeat",
    token: "a".repeat(43),
    stateFile: path.join(directory, "reporter.json"),
  };
  let gate: "open" | "tentative" | "quiesced" = "open";
  let now = Date.parse(instant);
  let bootId = "11111111-1111-4111-8111-111111111111";
  let commands: CloudRuntimeCommand[] = [];
  let controlFeatures: string | null = "command-outcome";
  let extra: { nextWakeAt?: string } = {};
  const submitted: CloudRuntimeHeartbeat[] = [];
  const host: CloudRuntimeHost = {
    snapshot: async () => ({
      ...extra,
      hostId: "host",
      healthy: true,
      importedRevision: "b".repeat(64),
      importedAt: instant,
      connectionOffer: offer,
      workload: {
        activeAgents: 0,
        activeTerminals: 0,
        activeScripts: 0,
        activePreviews: 0,
        lastActivityAt: instant,
      },
    }),
    quiesceState: () => gate,
    restoreQuiesced: () => {
      gate = "quiesced";
    },
    quiesce: vi.fn(async () => {
      gate = "quiesced";
    }),
    createInvitation: vi.fn(async () => ({
      kind: "amble-owner-v1" as const,
      code: "123456",
      permissions: ["workspace.write" as const],
      offer: {
        serverId: offer.serverId,
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        relayEndpoint: offer.relayEndpoint,
        relayUseTls: true,
      },
    })),
  };
  const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => {
    submitted.push(JSON.parse(String(init?.body)));
    return Response.json(
      { commands, serverTime: instant },
      { headers: controlFeatures ? { "X-Amble-Control-Features": controlFeatures } : {} },
    );
  }) as unknown as typeof fetch;
  const create = async () => {
    const reporter = await createCloudRuntimeReporter({
      configuration,
      host,
      fetch: fetcher,
      now: () => now,
      bootId,
    });
    reporters.push(reporter);
    return reporter;
  };
  return {
    configuration,
    host,
    submitted,
    create,
    snapshotExtra: (value: typeof extra) => {
      extra = value;
    },
    controlFeatures: (value: string | null) => {
      controlFeatures = value;
    },
    commands: (value: CloudRuntimeCommand[]) => {
      commands = value;
    },
    gate: (value: typeof gate) => {
      gate = value;
    },
    state: () => gate,
    boot: (value: string) => {
      bootId = value;
    },
    advance: (ms: number) => {
      now += ms;
    },
  };
}
describe("cloud runtime reporter", () => {
  test("withholds imported checkpoint evidence until control advertises support", async () => {
    const f = await fixture();
    f.controlFeatures("command-outcome, checkpoint-import");
    const reporter = await f.create();
    await reporter.tick();
    expect(f.submitted[0]).not.toHaveProperty("importedRevision");
    expect(f.submitted[0]).not.toHaveProperty("importedAt");
    await reporter.tick();
    expect(f.submitted.at(-1)).toMatchObject({
      importedRevision: "b".repeat(64),
      importedAt: instant,
    });
  });
  test("a strict older control receives legacy results after an uncertain claimed command", async () => {
    const f = await fixture();
    f.controlFeatures(null);
    await writeFile(
      f.configuration.stateFile,
      JSON.stringify({
        sequence: 1,
        bootId: "11111111-1111-4111-8111-111111111111",
        commands: [{ id: "legacy-claim", kind: "connection", state: "claimed" }],
      }),
    );
    f.commands([{ id: "legacy-claim", kind: "connection" }]);
    const reporter = await f.create();
    await reporter.tick();
    await reporter.tick();
    expect(f.submitted.at(-1)?.commandResults).toEqual([
      { id: "legacy-claim", kind: "connection", ok: false },
    ]);
    expect(f.host.createInvitation).not.toHaveBeenCalled();
    const journal = JSON.parse(await readFile(f.configuration.stateFile, "utf8"));
    expect(journal.commands[0].result.outcome).toBe("unknown");
  });
  test("local defaults activate nothing and partial or untrusted runtime configuration fails", () => {
    expect(cloudRuntimeConfiguration({}, "unused")).toBeNull();
    expect(() =>
      cloudRuntimeConfiguration({ AMBLE_CLOUD_COMPUTER_ID: "cloud" }, "unused"),
    ).toThrow();
    expect(() =>
      cloudRuntimeConfiguration(
        {
          AMBLE_CLOUD_COMPUTER_ID: "cloud",
          AMBLE_CLOUD_RUNTIME_URL: "http://unsafe/v1/cloud-runtime/cloud/heartbeat",
          AMBLE_CLOUD_RUNTIME_TOKEN: "a".repeat(43),
        },
        "unused",
      ),
    ).toThrow();
  });
  test("same-ID quiesce replay returns its prior success without repeating effects", async () => {
    const f = await fixture();
    const r = await f.create();
    f.commands([{ id: "stop-1", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111" }]);
    await r.tick();
    f.commands([]);
    await r.tick();
    expect(f.submitted.at(-1)?.commandResults).toEqual([
      { id: "stop-1", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111", ok: true },
    ]);
    f.commands([{ id: "stop-1", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111" }]);
    await r.tick();
    await r.tick();
    expect(f.submitted.at(-1)?.commandResults).toEqual([
      { id: "stop-1", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111", ok: true },
    ]);
    expect(f.host.quiesce).toHaveBeenCalledTimes(1);
  });
  test("uncertain stop sends no false ACK until admission is proven open", async () => {
    const f = await fixture();
    f.host.quiesce = vi.fn(async () => {
      f.gate("tentative");
      throw new Error("uncertain");
    });
    const r = await f.create();
    f.commands([{ id: "stop", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111" }]);
    await r.tick();
    await r.tick();
    expect(f.submitted.at(-1)?.commandResults).toEqual([]);
    f.gate("open");
    await r.tick();
    await r.tick();
    expect(f.submitted.at(-1)?.commandResults).toEqual([
      { id: "stop", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111", ok: false },
    ]);
    expect(f.host.quiesce).toHaveBeenCalledTimes(1);
  });
  test("same-boot restart restores its fence; a different boot preserves immutable prior-boot outcomes without restoring it", async () => {
    const f = await fixture();
    const first = await f.create();
    f.commands([
      { id: "stop-boot", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111" },
    ]);
    await first.tick();
    await first.close();
    f.gate("open");
    const same = await f.create();
    expect(f.state()).toBe("quiesced");
    await same.tick();
    expect(f.submitted.at(-1)?.commandResults).toEqual([
      {
        id: "stop-boot",
        kind: "quiesce",
        bootId: "11111111-1111-4111-8111-111111111111",
        ok: true,
      },
    ]);
    await same.close();
    f.gate("open");
    f.boot("22222222-2222-4222-8222-222222222222");
    const next = await f.create();
    expect(f.state()).toBe("open");
    f.commands([]);
    await next.tick();
    expect(f.submitted.at(-1)?.commandResults).toEqual([]);
    expect(f.host.quiesce).toHaveBeenCalledTimes(1);
  });
  test("restart recovers claimed stop from the actual gate and reads journals larger than 256KiB", async () => {
    const f = await fixture();
    const commands = Array.from({ length: 1500 }, (_, i) => ({
      id: `done-${i}-` + "x".repeat(130),
      kind: "quiesce",
      state: "complete",
      acknowledged: true,
      result: {
        id: `done-${i}-` + "x".repeat(130),
        kind: "quiesce",
        bootId: "11111111-1111-4111-8111-111111111111",
        ok: true,
      },
    }));
    commands.push({
      id: "orphan",
      kind: "quiesce",
      state: "claimed",
      acknowledged: false,
      result: undefined!,
    });
    await writeFile(f.configuration.stateFile, JSON.stringify({ sequence: 5, commands }));
    expect((await readFile(f.configuration.stateFile)).length).toBeGreaterThan(256 * 1024);
    f.commands([{ id: "orphan", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111" }]);
    const r = await f.create();
    await r.tick();
    await r.tick();
    expect(f.submitted.at(-1)?.commandResults).toEqual([
      { id: "orphan", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111", ok: false },
    ]);
    expect(f.host.quiesce).not.toHaveBeenCalled();
  });
  test("expired and restarted connection invitations are never advertised or minted again", async () => {
    const f = await fixture();
    const r = await f.create();
    f.commands([{ id: "connection", kind: "connection" }]);
    await r.tick();
    f.advance(300000);
    await r.tick();
    expect(f.submitted.at(-1)?.commandResults).toEqual([]);
    await r.close();
    const restarted = await f.create();
    await restarted.tick();
    expect(f.host.createInvitation).toHaveBeenCalledTimes(1);
    const other = await fixture();
    const first = await other.create();
    other.commands([{ id: "new", kind: "connection" }]);
    await first.tick();
    await first.close();
    const second = await other.create();
    await second.tick();
    expect(other.submitted.at(-1)?.commandResults).toEqual([]);
    expect(other.host.createInvitation).toHaveBeenCalledTimes(1);
  });
  test("a lost reply after execution never runs the command twice and an interrupted claim reports unknown", async () => {
    const f = await fixture();
    const r = await f.create();
    f.commands([{ id: "conn-1", kind: "connection", principal: "control-a" }]);
    await r.tick();
    expect(f.host.createInvitation).toHaveBeenCalledTimes(1);
    // The reply carrying the result is lost; control redelivers the same ID after a restart.
    await r.close();
    const restarted = await f.create();
    await restarted.tick();
    await restarted.tick();
    expect(f.host.createInvitation).toHaveBeenCalledTimes(1);
    expect(f.submitted.at(-1)?.commandResults).toEqual([]);

    const crashed = await fixture();
    await writeFile(
      crashed.configuration.stateFile,
      JSON.stringify({
        sequence: 1,
        bootId: "11111111-1111-4111-8111-111111111111",
        commands: [{ id: "conn-2", kind: "connection", principal: "control-a", state: "claimed" }],
      }),
    );
    const again = await crashed.create();
    crashed.commands([{ id: "conn-2", kind: "connection", principal: "control-a" }]);
    await again.tick();
    await again.tick();
    expect(crashed.host.createInvitation).not.toHaveBeenCalled();
    expect(crashed.submitted.at(-1)?.commandResults).toEqual([
      { id: "conn-2", kind: "connection", ok: false, outcome: "unknown" },
    ]);
  });
  test("a different command ID executes and a colliding principal is denied without side effects", async () => {
    const f = await fixture();
    const r = await f.create();
    f.commands([{ id: "conn-a", kind: "connection", principal: "control-a" }]);
    await r.tick();
    f.commands([{ id: "conn-b", kind: "connection", principal: "control-a" }]);
    await r.tick();
    expect(f.host.createInvitation).toHaveBeenCalledTimes(2);
    f.commands([
      { id: "conn-a", kind: "connection", principal: "control-b" },
      { id: "conn-c", kind: "connection", principal: "control-b" },
    ]);
    await expect(r.tick()).rejects.toThrow("CLOUD_RUNTIME_COMMAND_PRINCIPAL_MISMATCH");
    // The unrelated command in the same reply still ran; the colliding one did not.
    expect(f.host.createInvitation).toHaveBeenCalledTimes(3);
    expect(f.submitted.at(-1)?.commandResults.some((x) => x.id === "conn-a")).toBe(false);
  });
});

async function expectStartupRedaction(
  pending: Promise<unknown>,
  message: string,
  privatePath: string,
): Promise<void> {
  let failure: unknown;
  try {
    await pending;
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(Error);
  expect((failure as Error).message).toBe(message);
  expect(failure).not.toHaveProperty("cause");
  expect(failure).not.toHaveProperty("path");
  expect(failure).not.toHaveProperty("code");
  expect(String(failure)).toBe(`Error: ${message}`);
  expect((failure as Error).stack).not.toContain(privatePath);
  expect((failure as Error).stack).not.toContain("secret-read-cause");
}

describe("reporter startup state redaction", () => {
  test("an absent journal retains fresh-state recovery without restoring a fence", async () => {
    const f = await fixture();
    const restore = vi.spyOn(f.host, "restoreQuiesced");
    try {
      const reporter = await f.create();
      expect(f.state()).toBe("open");
      expect(restore).not.toHaveBeenCalled();
      expect(f.submitted).toHaveLength(0);
      await reporter.tick();
      expect(f.submitted[0]).toMatchObject({ sequence: 1, commandResults: [] });
    } finally {
      restore.mockRestore();
    }
  });

  test.each(["malformed", "schema"] as const)(
    "%s journal errors expose only the fixed startup message",
    async (kind) => {
      const f = await fixture();
      const privatePath = path.join(path.dirname(f.configuration.stateFile), "private-source-key");
      const contents =
        kind === "malformed"
          ? `${JSON.stringify({ privatePath })}trailing-secret`
          : JSON.stringify({ sequence: privatePath, commands: [] });
      await writeFile(f.configuration.stateFile, contents);
      await expectStartupRedaction(f.create(), "CLOUD_RUNTIME_STORAGE_INVALID", privatePath);
      expect(f.submitted).toHaveLength(0);
      expect(f.host.quiesce).not.toHaveBeenCalled();
      expect(f.host.createInvitation).not.toHaveBeenCalled();
    },
  );

  test.each(["EACCES", "EIO"] as const)(
    "%s with a private path and nested cause is redacted without absence recovery",
    async (code) => {
      const f = await fixture();
      const privatePath = path.join(path.dirname(f.configuration.stateFile), "private-source-key");
      const raw = Object.assign(
        new Error(`${code}: ${privatePath}`, {
          cause: new Error(`secret-read-cause: ${privatePath}`),
        }),
        { code, path: privatePath },
      );
      const reader = vi.spyOn(runtimeState, "readRuntimeState").mockRejectedValueOnce(raw);
      try {
        await expectStartupRedaction(f.create(), "CLOUD_RUNTIME_STORAGE_INVALID", privatePath);
        expect(reader).toHaveBeenCalledWith(f.configuration.stateFile, 4 * 1024 * 1024);
        expect(f.submitted).toHaveLength(0);
        expect(f.state()).toBe("open");
        expect(f.host.quiesce).not.toHaveBeenCalled();
        expect(f.host.createInvitation).not.toHaveBeenCalled();
      } finally {
        reader.mockRestore();
      }
    },
  );

  test("same-boot restore failures retain the storage boundary before command retirement", async () => {
    const f = await fixture();
    const privatePath = path.join(path.dirname(f.configuration.stateFile), "private-source-key");
    const bootId = "11111111-1111-4111-8111-111111111111";
    await writeFile(
      f.configuration.stateFile,
      JSON.stringify({
        bootId,
        sequence: 9,
        commands: [
          {
            id: "prior-stop",
            kind: "quiesce",
            state: "complete",
            acknowledged: true,
            result: { id: "prior-stop", kind: "quiesce", bootId, ok: true },
          },
        ],
      }),
    );
    const restore = vi.spyOn(f.host, "restoreQuiesced").mockImplementation(() => {
      throw new Error(`restore failed: ${privatePath}`);
    });
    try {
      await expectStartupRedaction(f.create(), "CLOUD_RUNTIME_STORAGE_INVALID", privatePath);
      expect(restore).toHaveBeenCalledTimes(1);
      expect(f.submitted).toHaveLength(0);
      expect(f.state()).toBe("open");
    } finally {
      restore.mockRestore();
    }
  });
});

describe("scheduled wake reporting", () => {
  const nextWakeAt = "2027-01-02T09:00:00.000Z";

  it("sends the next due time only after the control service asks for it", async () => {
    const f = await fixture();
    f.snapshotExtra({ nextWakeAt });
    f.controlFeatures("command-outcome, checkpoint-import");
    const reporter = await f.create();
    await reporter.tick();
    await reporter.tick();
    expect(f.submitted.at(-1)).not.toHaveProperty("nextWakeAt");
    f.controlFeatures("command-outcome, checkpoint-import, scheduled-wake");
    await reporter.tick();
    await reporter.tick();
    expect(f.submitted.at(-1)).toMatchObject({ nextWakeAt });
    f.controlFeatures("command-outcome");
    await reporter.tick();
    await reporter.tick();
    expect(f.submitted.at(-1)).not.toHaveProperty("nextWakeAt");
  });
});
