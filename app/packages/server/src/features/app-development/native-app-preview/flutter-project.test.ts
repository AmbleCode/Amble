import path from "node:path";
import { mkdir, writeFile, realpath } from "node:fs/promises";
import { afterEach, expect, test } from "vitest";
import { inspectFlutterProject, readFlutterFile } from "./flutter-project.js";
import { removeFlutterFixture } from "./flutter-test-fixture.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeFlutterFixture(root);
});
async function fixture(
  pubspec = "name: sample\ndependencies:\n  flutter:\n    sdk: flutter\nflutter:\n  assets:\n    - assets/\n",
) {
  const root = await realpath(await createTempDir("amble-flutter-project-", { cleanup: "manual" }));
  roots.push(root);
  await mkdir(path.join(root, "lib"));
  await writeFile(path.join(root, "lib/main.dart"), "void main() {}\n");
  await writeFile(path.join(root, "pubspec.yaml"), pubspec);
  return { root, signal: new AbortController().signal, authorize: () => true };
}
test("discovers actual framework metadata and declared assets without running project code", async () => {
  const input = await fixture();
  await mkdir(path.join(input.root, "android/app/src/main"), { recursive: true });
  await writeFile(
    path.join(input.root, "android/app/src/main/AndroidManifest.xml"),
    "<manifest />",
  );
  expect(await inspectFlutterProject(input)).toMatchObject({
    name: "sample",
    platforms: ["android"],
    assets: ["assets/"],
  });
});
test("does not classify a Dart-only package or Flutter plugin as an application", async () => {
  expect(
    await inspectFlutterProject(await fixture("name: sample\ndependencies:\n  http: any\n")),
  ).toBeNull();
  expect(
    await inspectFlutterProject(
      await fixture(
        "name: sample\ndependencies:\n  flutter:\n    sdk: flutter\nflutter:\n  plugin:\n    platforms: {}\n",
      ),
    ),
  ).toBeNull();
});
test("rejects malformed, aliased, traversal and oversized metadata", async () => {
  const input = await fixture("name: [broken");
  await expect(inspectFlutterProject(input)).rejects.toThrow();
  await writeFile(
    path.join(input.root, "pubspec.yaml"),
    "name: sample\ndependencies:\n  flutter:\n    sdk: flutter\nflutter:\n  assets: [../private]\n",
  );
  await expect(inspectFlutterProject(input)).rejects.toThrow();
  await writeFile(path.join(input.root, "pubspec.yaml"), "x".repeat(256 * 1024 + 1));
  await expect(inspectFlutterProject(input)).rejects.toThrow();
  await expect(readFlutterFile(input, "../../outside")).rejects.toThrow("NATIVE_TARGET_DENIED");
});
test("retains missing metadata as absent and denies withdrawn authority", async () => {
  const input = await fixture();
  expect(await readFlutterFile(input, "absent")).toBeNull();
  await expect(inspectFlutterProject({ ...input, authorize: () => false })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  const controller = new AbortController();
  controller.abort();
  await expect(inspectFlutterProject({ ...input, signal: controller.signal })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
});
