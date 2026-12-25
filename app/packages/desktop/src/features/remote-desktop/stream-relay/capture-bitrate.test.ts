import { runInNewContext } from "node:vm";
import { expect, test, vi } from "vitest";
import { captureBitrateScript } from "./capture-bitrate.js";

function rig() {
  const listeners = new Map<string, (event: object, request: unknown) => Promise<void>>();
  const sent: unknown[][] = [];
  let current = {
    encodings: [{ maxBitrate: 50_000_000, maxFramerate: 60 }],
    degradationPreference: "maintain-framerate",
    transactionId: "t",
  };
  const sender = {
    getParameters: vi.fn(() => structuredClone(current)),
    setParameters: vi.fn(async (parameters: typeof current) => {
      current = structuredClone(parameters);
    }),
  };
  const context = runInNewContext(
    `
let maxBitrate = null;
let captureDisposed = false;
let selectedRoute = "host";
let routeReport = null;
const pc = { connectionState: "connected", getStats: async () => routeReport ?? new Map([
  ["transport", { type: "transport", selectedCandidatePairId: "pair" }],
  ["pair", { localCandidateId: "candidate", remoteCandidateId: "remote" }],
  ["candidate", { candidateType: selectedRoute }], ["remote", { candidateType: "host" }],
]) };
const videoSender = sender;
${captureBitrateScript()}
({ applySenderCeiling, route(value) { selectedRoute = value === 8000000 ? "relay" : "host"; return applySenderCeiling(null, true); },
   selected() { return maxBitrate; }, report(value) { routeReport = value; }, disconnect() { pc.connectionState = "disconnected"; }, dispose() { captureDisposed = true; } });`,
    {
      sender,
      ipcRenderer: {
        on: (name: string, listener: typeof listeners extends Map<string, infer T> ? T : never) =>
          listeners.set(name, listener),
        send: (...args: unknown[]) => sent.push(args),
      },
    },
  );
  return { context, sender, listeners, sent, parameters: () => current };
}

test("live changes preserve sender settings, clamp to route ceilings and restore Automatic", async () => {
  const f = rig();
  expect(await f.context.applySenderCeiling(20_000_000)).toEqual({
    status: "applied",
    maxBitrateKbps: 20_000,
    effectiveMaxBitrateKbps: 20_000,
  });
  expect(await f.context.route(8_000_000)).toMatchObject({ effectiveMaxBitrateKbps: 8_000 });
  expect(f.parameters()).toMatchObject({
    encodings: [{ maxBitrate: 8_000_000, maxFramerate: 60 }],
    degradationPreference: "maintain-framerate",
    transactionId: "t",
  });
  expect(await f.context.applySenderCeiling(null)).toMatchObject({
    maxBitrateKbps: null,
    effectiveMaxBitrateKbps: 8_000,
  });
  expect(await f.context.route(50_000_000)).toMatchObject({
    maxBitrateKbps: null,
    effectiveMaxBitrateKbps: 50_000,
  });
});

test("route and user updates serialize fresh getParameters and cannot restore an older selection", async () => {
  const f = rig();
  let release!: () => void;
  f.sender.setParameters.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const first = f.context.applySenderCeiling(10_000_000);
  await vi.waitFor(() => expect(f.sender.setParameters).toHaveBeenCalledOnce());
  const second = f.context.applySenderCeiling(4_000_000);
  const route = f.context.route(8_000_000);
  expect(f.sender.getParameters).toHaveBeenCalledOnce();
  release();
  await Promise.all([first, second, route]);
  expect(f.sender.setParameters).toHaveBeenCalledTimes(2);
  expect(f.parameters().encodings[0]!.maxBitrate).toBe(4_000_000);
  expect(f.context.selected()).toBe(4_000_000);
});

test("parameter failure retains explicit selection and never acknowledges success", async () => {
  const f = rig();
  await f.context.applySenderCeiling(3_000_000);
  f.sender.setParameters.mockRejectedValueOnce(new Error("unsupported"));
  await f.listeners.get("amble:capture.bitrate")!({}, { requestId: "r", maxBitrateKbps: 6_000 });
  expect(f.sent).toEqual([
    [
      "amble:capture.bitrate-result",
      {
        requestId: "r",
        result: { status: "denied", code: "STREAM_UNAVAILABLE", reason: "failed" },
      },
    ],
  ]);
  expect(f.context.selected()).toBe(3_000_000);
});

test("invalid values and retired queued work never touch the sender", async () => {
  const f = rig();
  for (const maxBitrateKbps of [undefined, NaN, 999, 50_001, "2000"])
    await f.listeners.get("amble:capture.bitrate")!({}, { requestId: "r", maxBitrateKbps });
  expect(f.sender.setParameters).not.toHaveBeenCalled();
  const pending = f.context.applySenderCeiling(2_000_000);
  f.context.dispose();
  expect((await pending).status).toBe("denied");
  expect(f.sender.setParameters).not.toHaveBeenCalled();
});

test.each([
  ["host", undefined, null],
  [undefined, "srflx", null],
  ["host", "unknown", null],
  ["relay", undefined, 8_000],
  [undefined, "relay", 8_000],
  ["host", "srflx", 50_000],
  ["prflx", "host", 50_000],
] as const)("route evidence %s/%s cannot overstate its ceiling", async (local, remote, ceiling) => {
  const f = rig();
  f.context.report(
    new Map([
      ["transport", { type: "transport", selectedCandidatePairId: "pair" }],
      ["pair", { localCandidateId: "local", remoteCandidateId: "remote" }],
      ["local", { candidateType: local }],
      ["remote", { candidateType: remote }],
    ]),
  );
  const result = await f.context.applySenderCeiling(50_000_000);
  if (ceiling === null) {
    expect(result).toMatchObject({ status: "denied", reason: "unknown" });
    expect(f.sender.setParameters).not.toHaveBeenCalled();
  } else expect(result).toMatchObject({ status: "applied", effectiveMaxBitrateKbps: ceiling });
});

test("stats scanning is bounded while selected pair and candidates use exact lookups", async () => {
  const f = rig();
  let reads = 0;
  const records = new Map<string, object>([
    ["pair", { localCandidateId: "local", remoteCandidateId: "remote" }],
    ["local", { candidateType: "relay" }],
    ["remote", { candidateType: "host" }],
  ]);
  f.context.report({
    *values() {
      reads++;
      yield { type: "transport", selectedCandidatePairId: "pair" };
      for (let index = 0; index < 500; index++) {
        reads++;
        yield { type: "other" };
      }
    },
    get(id: string) {
      return records.get(id);
    },
  });
  expect(await f.context.applySenderCeiling(50_000_000)).toMatchObject({
    effectiveMaxBitrateKbps: 8_000,
  });
  expect(reads).toBe(128);
});

test("peer loss during parameter application returns unknown without success or retry", async () => {
  const f = rig();
  let finish!: () => void;
  f.sender.setParameters.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.context.applySenderCeiling(4_000_000);
  await vi.waitFor(() => expect(f.sender.setParameters).toHaveBeenCalledOnce());
  f.context.disconnect();
  finish();
  expect(await pending).toMatchObject({ status: "denied", reason: "unknown" });
  expect(f.context.selected()).toBeNull();
  expect(f.sender.setParameters).toHaveBeenCalledOnce();
});
