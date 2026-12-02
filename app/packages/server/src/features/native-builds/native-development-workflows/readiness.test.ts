import { expect, test } from "vitest";
import { readinessTargetRequirements } from "./readiness.js";
import type { ResolvedNativeBuildReadinessContext } from "../native-build-readiness/index.js";

function context(requiresSimulator: boolean, platform: "ios" | "android" = "ios") {
  return {
    selection: { nativeTargetId: "app", platform, requiresSimulator },
  } as ResolvedNativeBuildReadinessContext;
}
test("archive/native-build selection does not require a simulator, while preview does", () => {
  const inventory = {
    targets: [{ id: "app", platform: "ios" }],
    setupRequired: true,
    requirements: [{ id: "ios-simulator-runtime", platform: "ios", status: "missing" as const }],
  };
  expect(readinessTargetRequirements(context(false), inventory)).toMatchObject([
    { id: "native-target", status: "ready" },
  ]);
  expect(readinessTargetRequirements(context(true), inventory)).toMatchObject([
    { id: "native-target", status: "ready" },
    { id: "simulator-runtime", status: "missing" },
  ]);
});
test("Android native compilation retains SDK prerequisites but does not require an emulator", () => {
  const inventory = {
    targets: [{ id: "app", platform: "android" }],
    setupRequired: true,
    requirements: [
      { id: "android-target", platform: "android", status: "missing" as const },
      { id: "android-sdk", platform: "android", status: "missing" as const },
    ],
  };
  expect(readinessTargetRequirements(context(false, "android"), inventory)).toMatchObject([
    { id: "native-target", status: "missing" },
  ]);
  const prepared = {
    ...inventory,
    requirements: inventory.requirements.map((row) =>
      row.id === "android-sdk" ? Object.assign({}, row, { status: "ready" as const }) : row,
    ),
  };
  expect(readinessTargetRequirements(context(false, "android"), prepared)).toMatchObject([
    { id: "native-target", status: "ready" },
  ]);
  expect(
    readinessTargetRequirements(context(false, "android"), {
      ...prepared,
      requirements: [
        ...prepared.requirements,
        { id: "gradle-wrapper", platform: "android", status: "missing" as const },
      ],
    }),
  ).toMatchObject([{ id: "native-target", status: "missing" }]);
});
test("legacy Java probe failure remains unknown rather than being presented as proven missing", () => {
  expect(
    readinessTargetRequirements(context(false, "android"), {
      targets: [],
      setupRequired: true,
      requirements: [{ id: "java", platform: "android", status: "missing" }],
    }),
  ).toMatchObject([{ id: "native-target", status: "unknown" }]);
});
