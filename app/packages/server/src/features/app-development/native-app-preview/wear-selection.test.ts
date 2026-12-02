import path from "node:path";
import { expect, test, vi } from "vitest";
import {
  inspectWearChoices,
  wearRequirements,
  wearTarget,
  wearViewOnly,
} from "./wear-selection.js";
import type { NativeWorkspaceDriver } from "./workspace-host.js";

const selection = (modulePath: string) => ({
  projectPath: ".",
  modulePath,
  variantName: "demoDebug",
  applicationId: "com.example.watch",
});
const image = { platformId: "android-36", abi: "x86_64" as const };
function fixture() {
  return {
    root: path.resolve("project"),
    selections: [selection("phone"), selection("watch")],
    images: [image],
    filesystem: {
      realpath: vi.fn(async (file: string) => file),
      readFile: vi.fn(
        async (file: string) =>
          `<manifest xmlns:android="http://schemas.android.com/apk/res/android">${file.includes(`${path.sep}watch${path.sep}`) ? '<uses-feature android:name="android.hardware.type.watch"/>' : ""}</manifest>`,
      ),
    },
  };
}

test("retains phone modules and offers three view-only shapes for a watch module", async () => {
  const f = fixture();
  const result = await inspectWearChoices(f);
  expect(result.phone).toEqual([selection("phone")]);
  expect(result.watches.map((choice) => choice.image?.deviceProfile)).toEqual([
    "wearos_small_round",
    "wearos_large_round",
    "wearos_square",
  ]);
  expect(new Set(result.watches.map((choice) => choice.id)).size).toBe(3);
  expect(wearTarget(result.watches[0]!)).toMatchObject({
    platform: "wearos",
    viewOnly: true,
    variants: ["demoDebug"],
    schemes: [],
  });
  expect((await inspectWearChoices(f)).watches).toEqual(result.watches);
});

test("selection IDs bind the module, variant, application, ABI, installed image and shape", async () => {
  const f = fixture();
  const original = new Set((await inspectWearChoices(f)).watches.map((choice) => choice.id));
  for (const changed of [
    { ...f, images: [{ ...image, platformId: "android-35" }] },
    { ...f, images: [{ ...image, abi: "arm64-v8a" as const }] },
    { ...f, selections: [{ ...selection("watch"), variantName: "otherDebug" }] },
    { ...f, selections: [{ ...selection("watch"), applicationId: "com.other.watch" }] },
  ]) {
    expect(
      (await inspectWearChoices(changed)).watches.every((choice) => !original.has(choice.id)),
    ).toBe(true);
  }
});

test("missing images stay visible with a missing requirement and cannot silently become phone targets", async () => {
  const f = fixture();
  const result = await inspectWearChoices({ ...f, images: [] });
  expect(result.watches).toHaveLength(3);
  expect(result.watches.every((choice) => !choice.image)).toBe(true);
  expect(result.phone).toHaveLength(1);
  expect(
    wearRequirements(
      [
        {
          id: "android-target",
          platform: "android",
          label: "Phone",
          status: "missing",
          detail: "",
        },
      ],
      false,
    ),
  ).toEqual([
    expect.objectContaining({ id: "wear-system-image", platform: "wearos", status: "missing" }),
  ]);
});

test("bounds multiplied target counts rather than returning an invalid response", async () => {
  const f = fixture();
  await expect(
    inspectWearChoices({
      ...f,
      selections: Array.from({ length: 11 }, (_, i) => ({
        ...selection("watch"),
        variantName: `demo${i}Debug`,
      })),
    }),
  ).rejects.toThrow("NATIVE_PREVIEW_UNAVAILABLE");
  expect(f.filesystem.readFile).toHaveBeenCalledOnce();
});

test("view-only runtime retains capture and stop but rejects direct input", async () => {
  const input = vi.fn(async () => undefined);
  const stop = vi.fn(async () => undefined);
  const capture = vi.fn(async () => {
    throw new Error("unused capture");
  });
  const running: Awaited<ReturnType<NativeWorkspaceDriver["launch"]>> = {
    stop,
    input,
    viewport: { width: 384, height: 384 },
    leaseSignal: new AbortController().signal,
    capture,
  };
  const watch = wearViewOnly(running);
  expect(watch.viewOnly).toBe(true);
  expect(watch.capture).toBe(capture);
  await expect(watch.input!({} as Parameters<NonNullable<typeof watch.input>>[0])).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  expect(input).not.toHaveBeenCalled();
  await watch.stop();
  expect(stop).toHaveBeenCalledOnce();
});
