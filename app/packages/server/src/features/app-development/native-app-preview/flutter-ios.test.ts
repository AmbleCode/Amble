import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { acquireFlutterIosDevice } from "./flutter-ios.js";
import {
  createFlutterFixture,
  removeFlutterFixture,
  flutterFixtureFile,
  flutterFixturePng,
} from "./flutter-test-fixture.js";

const f = vi.hoisted(() => ({
  create: vi.fn(),
  acquire: vi.fn(),
  release: vi.fn(),
  dispose: vi.fn(),
  verify: vi.fn(),
  run: vi.fn(),
  screenshot: vi.fn(),
}));
vi.mock("./ios-target.js", () => ({
  createSystemIosSimulatorTarget: (...args: unknown[]) => f.create(...args),
}));
vi.mock("./command.js", () => ({ runNativeCommand: (...args: unknown[]) => f.run(...args) }));
vi.mock("./ios-capture-system.js", () => ({
  createSystemIosCaptureOperations: async () => ({ screenshot: f.screenshot }),
}));
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeFlutterFixture(root);
  vi.clearAllMocks();
});
async function fixture() {
  const root = await createFlutterFixture();
  roots.push(root);
  await flutterFixtureFile(
    root,
    "project/build/ios/iphonesimulator/Sample.app/Info.plist",
    "plist",
  );
  const id = "12345678-1234-4234-8234-123456789abc";
  f.create.mockResolvedValue({
    simulatorId: id,
    owner: { acquire: f.acquire },
    verifyOwnedTarget: f.verify,
    dispose: f.dispose,
  });
  f.acquire.mockResolvedValue({ release: f.release });
  f.release.mockResolvedValue(undefined);
  f.dispose.mockResolvedValue(undefined);
  f.verify.mockResolvedValue(true);
  f.run.mockImplementation(async (command: string) => ({
    exitCode: 0,
    stdout: command === "plutil" ? "dev.example.sample\n" : path.join(root, "installed/Sample.app"),
    stderr: "",
  }));
  f.screenshot.mockResolvedValue({ exitCode: 0, bytes: flutterFixturePng() });
  const bridge = { prepare: vi.fn(async () => ({ stop: vi.fn(async () => {}) })), start: vi.fn() };
  const input = {
    root: path.join(root, "project"),
    managedRoot: path.join(root, "managed"),
    workspaceId: "work",
    environment: {},
    signal: new AbortController().signal,
    authorize: () => true,
    platform: "darwin" as const,
  };
  return { input, bridge, id };
}
test("uses exact disposable simulator, admitted app identity and existing XCTest preparation", async () => {
  const { input, bridge, id } = await fixture();
  const device = await acquireFlutterIosDevice(
    input,
    { runtime: "runtime", deviceType: "device" },
    bridge,
  );
  const app = await device.bindApplication();
  expect(f.acquire).toHaveBeenCalledWith(
    id,
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  expect(app.applicationId).toBe("dev.example.sample");
  expect(bridge.prepare).toHaveBeenCalledWith(
    expect.objectContaining({ simulatorId: id, bundleId: "dev.example.sample" }),
  );
  expect(
    f.run.mock.calls.some(([, args]) => args.includes("get_app_container") && args.includes(id)),
  ).toBe(true);
  await device.stop();
  await device.stop();
  expect(f.release).toHaveBeenCalledOnce();
  expect(f.dispose).toHaveBeenCalledOnce();
});
test("boot failure disposes the exact simulator and does not start input", async () => {
  const { input, bridge } = await fixture();
  f.acquire.mockRejectedValueOnce(new Error("boot failed"));
  await expect(
    acquireFlutterIosDevice(input, { runtime: "runtime", deviceType: "device" }, bridge),
  ).rejects.toThrow();
  expect(f.dispose).toHaveBeenCalledOnce();
  expect(bridge.prepare).not.toHaveBeenCalled();
});
