import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { runOnboard } from "./onboard.js";

const mocks = vi.hoisted(() => ({
  message: vi.fn(),
  writeConfig: vi.fn(),
  start: vi.fn(async () => ({ instance: { pid: 123, listen: "fixture-ipc" }, spawned: true })),
  instance: vi.fn(),
  ready: vi.fn(async () => ({ pid: 123, listen: "fixture-ipc" })),
  reload: vi.fn(async () => ({ action: "reloaded" })),
  close: vi.fn(async () => {}),
  offer: vi.fn(async () => {
    throw new Error("OWNER_APPROVAL_REQUIRED");
  }),
  direct: vi.fn(),
  pair: vi.fn(async () => {}),
  confirm: vi.fn(),
  text: vi.fn(),
}));
vi.mock("@getpaseo/server/configuration", () => ({
  readPersistedConfig: () => ({ features: { voiceMode: { enabled: false } } }),
  savePersistedConfig: mocks.writeConfig,
}));
vi.mock("@getpaseo/server/daemon-control", () => ({
  readDaemonInstance: mocks.instance,
  waitForDaemonReady: mocks.ready,
}));
vi.mock("./daemon/local-daemon.js", () => ({
  launchLocalDaemon: mocks.start,
  parseTimeoutMs: () => 600_000,
}));
vi.mock("../utils/client.js", () => ({
  connectToDaemon: async () => ({ reloadDaemonConfig: mocks.reload, close: mocks.close }),
}));
vi.mock("./daemon/pair.js", () => ({
  resolveLocalPairingOffer: mocks.offer,
  confirmRelayPairing: vi.fn(async () => false),
  printDirectConnectionGuidance: mocks.direct,
  runPairCommand: mocks.pair,
}));
vi.mock("@clack/prompts", () => ({
  cancel: vi.fn(),
  confirm: mocks.confirm,
  text: mocks.text,
  intro: vi.fn(),
  isCancel: () => false,
  log: { message: mocks.message, error: vi.fn() },
  note: vi.fn(),
  outro: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  mocks.instance.mockResolvedValue(null);
});
afterEach(() => vi.restoreAllMocks());

const daemonTarget = { kind: "instance" as const, home: "fixture-home" };

test.each([undefined, true, false])(
  "onboarding completes without implicit device approval (relay=%s)",
  async (relay) => {
    await expect(runOnboard({ relay, daemonTarget })).resolves.toBeUndefined();
    expect(mocks.start).toHaveBeenCalledWith({ home: "fixture-home", timeoutMs: 600_000 });
    expect(mocks.offer).not.toHaveBeenCalled();
    if (relay !== undefined) {
      expect(mocks.writeConfig).toHaveBeenCalledWith(
        "fixture-home",
        expect.objectContaining({
          daemon: expect.objectContaining({ relay: { enabled: relay } }),
        }),
      );
    }
    const messages = mocks.message.mock.calls.flat().join("\n");
    if (relay === false) {
      expect(mocks.direct).toHaveBeenCalledOnce();
      expect(messages).toContain("--no-relay");
    } else {
      expect(messages).toContain("all projects, source files, agents, terminals and host settings");
      expect(messages).toContain(
        '--home "fixture-home" --full-host --device-name "My device" --relay',
      );
    }
  },
);

test("onboarding retains the selected running supervisor without issuing an invitation", async () => {
  mocks.instance.mockResolvedValue({ pid: 123, listen: "fixture-ipc" });
  await runOnboard({ daemonTarget, relay: true });
  expect(mocks.start).not.toHaveBeenCalled();
  expect(mocks.reload).toHaveBeenCalledOnce();
  expect(mocks.close).toHaveBeenCalledOnce();
  expect(mocks.offer).not.toHaveBeenCalled();
});

async function atTerminal(interactive: boolean, run: () => Promise<void>): Promise<void> {
  const streams = [process.stdin, process.stdout];
  const original = streams.map((stream) => Object.getOwnPropertyDescriptor(stream, "isTTY"));
  for (const stream of streams)
    Object.defineProperty(stream, "isTTY", { value: interactive, configurable: true });
  try {
    await run();
  } finally {
    streams.forEach((stream, index) => {
      const descriptor = original[index];
      if (descriptor) Object.defineProperty(stream, "isTTY", descriptor);
      else Reflect.deleteProperty(stream, "isTTY");
    });
  }
}

test("setup at a terminal runs the ordinary owner approval only when asked to", async () => {
  mocks.confirm.mockResolvedValueOnce(true);
  mocks.text.mockResolvedValueOnce("Sam's phone");
  await atTerminal(true, () => runOnboard({ daemonTarget }));
  expect(mocks.pair).toHaveBeenCalledExactlyOnceWith({
    daemonTarget,
    fullHost: true,
    deviceName: "Sam's phone",
    relay: undefined,
  });

  mocks.pair.mockClear();
  mocks.confirm.mockResolvedValueOnce(false);
  await atTerminal(true, () => runOnboard({ daemonTarget }));
  expect(mocks.pair).not.toHaveBeenCalled();
});

test("setup without a terminal never asks or creates a pairing code", async () => {
  await atTerminal(false, () => runOnboard({ daemonTarget, voice: "disable" }));
  expect(mocks.confirm).not.toHaveBeenCalled();
  expect(mocks.pair).not.toHaveBeenCalled();
  expect(mocks.offer).not.toHaveBeenCalled();
  expect(mocks.message.mock.calls.flat().join("\n")).toContain("To pair a phone");
});
