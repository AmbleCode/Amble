import { expect, test } from "vitest";
import {
  resolveFastlane,
  TOOLCHAIN_DIR_ENV,
  type FastlaneToolchainEnvironment,
} from "./fastlane-toolchain.js";

function fakeEnvironment(options: {
  env?: Record<string, string | undefined>;
  existing?: string[];
  hostPlatform: NodeJS.Platform;
}): FastlaneToolchainEnvironment {
  const existing = new Set(options.existing ?? []);
  return {
    env: options.env ?? {},
    exists: (path) => existing.has(path),
    join: (...parts) => parts.join("/"),
    hostPlatform: options.hostPlatform,
  };
}

test("falls back to fastlane on PATH when no toolchain is configured", () => {
  const resolved = resolveFastlane(fakeEnvironment({ hostPlatform: "darwin" }));
  expect(resolved).toEqual({ command: "fastlane", env: {}, bundled: false });
});

test("falls back when the configured toolchain has no executable", () => {
  const resolved = resolveFastlane(
    fakeEnvironment({
      env: { [TOOLCHAIN_DIR_ENV]: "/opt/amble/fastlane" },
      existing: [],
      hostPlatform: "darwin",
    }),
  );
  expect(resolved.bundled).toBe(false);
  expect(resolved.command).toBe("fastlane");
});

test.each(["darwin", "linux", "win32"] as const)(
  "falls back when a %s launcher has no bundled Ruby",
  (hostPlatform) => {
    const root = "/opt/amble/fastlane";
    const launcher = hostPlatform === "win32" ? "fastlane.bat" : "fastlane";
    const resolved = resolveFastlane(
      fakeEnvironment({
        env: { [TOOLCHAIN_DIR_ENV]: root, PATH: "/system/ruby/bin" },
        existing: [`${root}/bin/${launcher}`],
        hostPlatform,
      }),
    );
    expect(resolved).toEqual({ command: "fastlane", env: {}, bundled: false });
  },
);

test("prefers the vendored fastlane and exposes its Ruby environment", () => {
  const root = "/opt/amble/fastlane";
  const resolved = resolveFastlane(
    fakeEnvironment({
      env: { [TOOLCHAIN_DIR_ENV]: root, PATH: "/usr/bin:/bin" },
      existing: [`${root}/bin/fastlane`, `${root}/ruby/bin/ruby`],
      hostPlatform: "darwin",
    }),
  );
  expect(resolved.bundled).toBe(true);
  expect(resolved.command).toBe(`${root}/bin/fastlane`);
  expect(resolved.env.GEM_HOME).toBe(`${root}/gems`);
  expect(resolved.env.GEM_PATH).toBe(`${root}/gems`);
  expect(resolved.env.PATH).toBe(`${root}/bin:${root}/ruby/bin:/usr/bin:/bin`);
  expect(resolved.env.FASTLANE_SKIP_UPDATE_CHECK).toBe("1");
  expect(resolved.env.FASTLANE_OPT_OUT_USAGE).toBe("1");
});

test("uses the Windows executable, delimiter, and Path key", () => {
  const root = "C:/amble/fastlane";
  const resolved = resolveFastlane(
    fakeEnvironment({
      env: { [TOOLCHAIN_DIR_ENV]: root, Path: "C:/Windows/System32" },
      existing: [`${root}/bin/fastlane.bat`, `${root}/ruby/bin/ruby.exe`],
      hostPlatform: "win32",
    }),
  );
  expect(resolved.bundled).toBe(true);
  expect(resolved.command).toBe(`${root}/bin/fastlane.bat`);
  expect(resolved.env.Path).toBe(`${root}/bin;${root}/ruby/bin;C:/Windows/System32`);
  expect(resolved.env.PATH).toBeUndefined();
});
