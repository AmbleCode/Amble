import { expect, test, vi } from "vitest";
import { prepareActionMetadata } from "./action-metadata.js";
import type { StoreReleaseEnvironment } from "./inspect.js";

function environment(): StoreReleaseEnvironment {
  return {
    env: {},
    run: vi.fn(),
    exists: () => false,
    readTextFile: () => null,
    join: (...parts) => parts.join("/"),
    ensureDir: vi.fn(),
    writeTextFile: vi.fn(),
    createTemporaryDir: () => "/private/tmp/amble-fastlane-1",
    removeTemporaryDir: vi.fn(),
  };
}
test("Android changelogs use Fastlane default.txt and private temporary files", () => {
  const env = environment();
  const metadata = prepareActionMetadata(env, "android.supply", {
    changelog: "Fixes",
    locales: ["fr-FR"],
  });
  expect(env.writeTextFile).toHaveBeenCalledWith(
    "/private/tmp/amble-fastlane-1/fr-FR/changelogs/default.txt",
    "Fixes",
  );
  metadata?.dispose();
  expect(env.removeTemporaryDir).toHaveBeenCalledWith(metadata?.path);
});
test("iOS notes use release_notes.txt without replacing project metadata", () => {
  const env = environment();
  prepareActionMetadata(env, "ios.deliver", { changelog: "Fixes" });
  expect(env.writeTextFile).toHaveBeenCalledWith(
    "/private/tmp/amble-fastlane-1/en-US/release_notes.txt",
    "Fixes",
  );
  expect(() =>
    prepareActionMetadata(env, "ios.deliver", { changelog: "Fixes", uploadMetadata: true }),
  ).toThrow(/project metadata/);
});
test("a locale cannot escape the temporary directory and failed writes clean up", () => {
  const env = environment();
  expect(() =>
    prepareActionMetadata(env, "android.supply", {
      changelog: "Fixes",
      locales: ["../../../outside"],
    }),
  ).toThrow(/locale/);
  expect(env.writeTextFile).not.toHaveBeenCalled();
  vi.mocked(env.writeTextFile!).mockImplementation(() => {
    throw new Error("private path");
  });
  expect(() => prepareActionMetadata(env, "ios.deliver", { changelog: "Fixes" })).toThrow(
    /Could not prepare/,
  );
  expect(env.removeTemporaryDir).toHaveBeenCalledOnce();
});
