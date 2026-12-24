import { expect, test, vi } from "vitest";
import type pino from "pino";
import { StoreSubmissionSession } from "./session.js";
import type { StoreReleaseEnvironment } from "../../features/store-publishing/store-submission/index.js";

function harness() {
  const env: StoreReleaseEnvironment = {
    platform: "win32",
    env: { AMBLE_TOOLCHAIN_DIR: "/bundle", Path: "system" },
    run: vi.fn(async () => ({ ok: true, stdout: "", stderr: "" })),
    exists: (path) =>
      [
        "/bundle/bin/fastlane.bat",
        "/bundle/ruby/bin/ruby.exe",
        "/proj/fastlane/metadata/android",
      ].includes(path),
    readTextFile: () => null,
    join: (...parts) => parts.join("/"),
  };
  const emit = vi.fn();
  const session = new StoreSubmissionSession({
    host: { emit },
    environment: env,
    logger: { warn: vi.fn() } as unknown as pino.Logger,
  });
  return { env, session, emit };
}

test("Android framing uses the packaged Ruby environment and never needs an iOS identity", async () => {
  const { env, session, emit } = harness();
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "mobile",
    actionId: "screenshots.frame",
    parameters: { screenshotPlatform: "android" },
    confirm: true,
    requestId: "run",
  });
  expect(env.run).toHaveBeenLastCalledWith(
    "/bundle/bin/fastlane.bat",
    ["run", "frame_screenshots", "path:./fastlane/metadata/android", "use_platform:ANDROID"],
    "/proj",
    expect.objectContaining({
      GEM_HOME: "/bundle/gems",
      GEM_PATH: "/bundle/gems",
      Path: expect.stringContaining("/bundle/ruby/bin"),
    }),
  );
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({ payload: expect.objectContaining({ status: "completed" }) }),
  );
});

test("an invalid action parameter is denied before context or tool probes", async () => {
  const { env, session, emit } = harness();
  await session.handleActionRequest({
    type: "publish.store.action.request",
    cwd: "/proj",
    target: "mobile",
    actionId: "screenshots.frame",
    parameters: { track: "internal" },
    confirm: true,
    requestId: "denial",
  });
  expect(env.run).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      payload: expect.objectContaining({
        status: "failed",
        code: "STORE_ACTION_UNDECLARED_PARAMETER",
      }),
    }),
  );
});

test("old peers receive only the original parameter vocabulary", async () => {
  const { session, emit } = harness();
  await session.handleActionsListRequest({
    type: "publish.store.actions.list.request",
    requestId: "old",
  });
  expect(
    emit.mock.calls[0][0].payload.actions.flatMap(
      (entry: { parameters: string[] }) => entry.parameters,
    ),
  ).not.toContain("screenshotPlatform");
  emit.mockClear();
  await session.handleActionsListRequest({
    type: "publish.store.actions.list.request",
    catalogVersion: 2,
    requestId: "new",
  });
  expect(
    emit.mock.calls[0][0].payload.actions.flatMap(
      (entry: { parameters: string[] }) => entry.parameters,
    ),
  ).toContain("screenshotPlatform");
});

test.each([undefined, "ENOENT"])(
  "missing executable diagnosis uses the spawn code %s, never arbitrary stderr",
  async (errorCode) => {
    const { env, session, emit } = harness();
    vi.mocked(env.run).mockImplementation(async (command) => ({
      ok: command === "magick",
      stdout: "",
      stderr: "device not found: PRIVATE source text",
      errorCode,
    }));
    await session.handleActionRequest({
      type: "publish.store.action.request",
      cwd: "/proj",
      target: "mobile",
      actionId: "screenshots.frame",
      parameters: { screenshotPlatform: "android" },
      confirm: true,
      requestId: "failed",
    });
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          status: "failed",
          code: errorCode === "ENOENT" ? "STORE_FASTLANE_MISSING" : "STORE_FASTLANE_FAILED",
        }),
      }),
    );
    expect(JSON.stringify(emit.mock.calls)).not.toContain("PRIVATE");
  },
);
