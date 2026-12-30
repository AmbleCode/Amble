import { beforeEach, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  os: "ios",
  enabled: true,
  wear: false,
  listener: null as null | ((value: { requestId: string; request: string }) => void),
  remove: vi.fn(),
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  publish: vi.fn(async (_value: string) => {}),
  reply: vi.fn(async (_id: string, _value: string) => {}),
}));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return f.os;
    },
  },
}));
vi.mock("expo-constants", () => ({
  default: {
    expoConfig: {
      extra: {
        get ambleWatchCompanionEnabled() {
          return f.enabled;
        },
        get ambleWearCompanionEnabled() {
          return f.wear;
        },
      },
    },
  },
}));
vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => ({
    start: f.start,
    stop: f.stop,
    publish: f.publish,
    reply: f.reply,
    addListener: (_event: string, listener: typeof f.listener) => {
      f.listener = listener;
      return { remove: f.remove };
    },
  }),
}));
import { createWatchBridge } from "./platform.native";

beforeEach(() => {
  vi.clearAllMocks();
  f.os = "ios";
  f.enabled = true;
  f.wear = false;
  f.listener = null;
});
it("does not activate in a build without this platform's watch app", () => {
  f.os = "android";
  expect(createWatchBridge()).toBeNull();
  f.os = "ios";
  f.enabled = false;
  expect(createWatchBridge()).toBeNull();
  expect(f.start).not.toHaveBeenCalled();
});
it("activates on Android only in a build with the Wear OS app", () => {
  f.os = "android";
  f.wear = true;
  expect(createWatchBridge()).not.toBeNull();
  f.os = "ios";
  f.enabled = false;
  expect(createWatchBridge()).toBeNull();
});
it("correlates a phone result to the native request without leaking errors", async () => {
  const bridge = createWatchBridge()!;
  const receive = vi.fn(async () => ({ ok: true as const, messageId: "sent" }));
  await bridge.start(receive);
  f.listener!({ requestId: "native1", request: '{"version":1,"action":"refresh"}' });
  await vi.waitFor(() =>
    expect(f.reply).toHaveBeenCalledWith("native1", '{"ok":true,"messageId":"sent"}'),
  );
  f.listener!({ requestId: "native2", request: "malformed" });
  await vi.waitFor(() =>
    expect(f.reply).toHaveBeenCalledWith("native2", '{"ok":false,"code":"WATCH_INVALID_REQUEST"}'),
  );
  expect(receive).toHaveBeenCalledTimes(1);
  bridge.stop();
  expect(f.remove).toHaveBeenCalledTimes(1);
  expect(f.stop).toHaveBeenCalledTimes(1);
});
it("retires late replies after teardown", async () => {
  let complete!: (value: { ok: true; messageId: string }) => void;
  const bridge = createWatchBridge()!;
  await bridge.start(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  f.listener!({ requestId: "native1", request: "{}" });
  bridge.stop();
  complete({ ok: true, messageId: "old" });
  await Promise.resolve();
  await Promise.resolve();
  expect(f.reply).not.toHaveBeenCalled();
});
