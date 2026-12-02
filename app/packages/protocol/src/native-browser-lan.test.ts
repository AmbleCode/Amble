import { expect, test } from "vitest";
import {
  NativeBrowserLanProofSchema,
  NativeBrowserLanBindingSchema,
  nativeBrowserLanProofMessage,
} from "./native-browser-lan.js";
const binding = {
  serverId: "host",
  deviceId: "device-1",
  projectId: "project-1",
  workspaceId: "workspace-1",
  scriptName: "native-target",
  targetId: "target-1",
  grant: "view" as const,
};
test("canonical native proof binds every host, device and grant field", () => {
  const message = nativeBrowserLanProofMessage(binding, 100);
  for (const field of [
    "serverId",
    "deviceId",
    "projectId",
    "workspaceId",
    "scriptName",
    "targetId",
  ] as const)
    expect(nativeBrowserLanProofMessage({ ...binding, [field]: "other" }, 100)).not.toBe(message);
  expect(nativeBrowserLanProofMessage({ ...binding, grant: "control" }, 100)).not.toBe(message);
  expect(nativeBrowserLanProofMessage(binding, 101)).not.toBe(message);
});
test("malformed and ambiguous proof metadata is bounded before authentication", () => {
  for (const proof of [
    "",
    `np1.device.01.${"a".repeat(43)}`,
    `np1.device.NaN.${"a".repeat(43)}`,
    `np1.device.1000000000000.${"a".repeat(43)}`,
    `np1.${"d".repeat(201)}.1.${"a".repeat(43)}`,
    `np1.device.1.${"a".repeat(44)}`,
  ])
    expect(NativeBrowserLanProofSchema.safeParse(proof).success).toBe(false);
  for (const bad of ["", "x\0y", "x\ny", "x".repeat(201)])
    expect(NativeBrowserLanBindingSchema.safeParse({ ...binding, projectId: bad }).success).toBe(
      false,
    );
  for (const window of [NaN, Infinity, -1, 1.5])
    expect(() => nativeBrowserLanProofMessage(binding, window)).toThrow();
});
