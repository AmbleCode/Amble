import { expect, test } from "vitest";
import {
  NativeBuildReadinessInspectRequestSchema,
  NativeBuildReadinessCancelRequestSchema,
  NativeBuildReadinessReportSchema,
  NativeBuildReadinessRequirementSchema,
  nativeBuildReadinessAggregate,
  sameNativeBuildReadinessBinding,
} from "./native-build-readiness.js";

const peer = { serverId: "mac", projectId: "project", workspaceId: "workspace" };
const binding = {
  source: peer,
  target: peer,
  sourceDigest: null,
  intent: { kind: "simulator-preview" as const, nativeTargetId: "ios_target" },
};
const base = {
  requestId: "request",
  inspectionId: "00000000-0000-4000-8000-000000000001",
  workspaceId: "workspace",
  binding,
};
test("readiness schemas preserve exact operation binding and refuse caller paths/code", () => {
  const request = { type: "native.build.readiness.inspect.request", ...base, sourceReceipt: null };
  expect(NativeBuildReadinessInspectRequestSchema.parse(request)).toEqual(request);
  for (const extra of [{ root: "/private" }, { allowProjectCode: true }, { command: "sudo" }])
    expect(
      NativeBuildReadinessInspectRequestSchema.safeParse({ ...request, ...extra }).success,
    ).toBe(false);
  expect(
    NativeBuildReadinessInspectRequestSchema.safeParse({
      ...request,
      binding: { ...binding, intent: { ...binding.intent, method: "ad-hoc" } },
    }).success,
  ).toBe(false);
  expect(
    NativeBuildReadinessCancelRequestSchema.safeParse({
      ...request,
      type: "native.build.readiness.cancel.request",
    }).success,
  ).toBe(false);
});
test("all five item statuses remain distinct and optional/not-required cannot grant readiness", () => {
  for (const status of ["ready", "missing", "unknown", "unsupported", "not-required"] as const)
    expect(
      NativeBuildReadinessRequirementSchema.parse({
        id: "signing",
        status,
        required: true,
        code: "NATIVE_BUILD_READINESS_UNKNOWN",
        recovery: null,
      }).status,
    ).toBe(status);
  const row = {
    id: "signing" as const,
    status: "not-required" as const,
    required: true,
    code: "NATIVE_BUILD_READINESS_NOT_REQUIRED" as const,
    recovery: null,
  };
  expect(nativeBuildReadinessAggregate([row])).toBe("unavailable");
  expect(nativeBuildReadinessAggregate([{ ...row, required: false }])).toBe("unavailable");
  expect(nativeBuildReadinessAggregate([{ ...row, status: "missing" }])).toBe("needs-setup");
  expect(nativeBuildReadinessAggregate([{ ...row, status: "unsupported" }])).toBe("unsupported");
});
test("reports are bounded strict DTOs and selected source/target/intent differences are material", () => {
  const row = {
    id: "source",
    status: "ready",
    required: true,
    code: "NATIVE_BUILD_READINESS_CHECKED",
    recovery: null,
  };
  const report = {
    kind: "report",
    inspectionId: base.inspectionId,
    binding,
    selectionRevision: "selection",
    checkedAt: "2026-10-24T12:00:00.000Z",
    status: "ready",
    requirements: [row],
  };
  expect(NativeBuildReadinessReportSchema.safeParse(report).success).toBe(true);
  expect(
    NativeBuildReadinessReportSchema.safeParse({ ...report, requirements: Array(33).fill(row) })
      .success,
  ).toBe(false);
  expect(
    NativeBuildReadinessReportSchema.safeParse({
      ...report,
      requirements: [{ ...row, detail: "secret output" }],
    }).success,
  ).toBe(false);
  expect(
    sameNativeBuildReadinessBinding(binding, {
      ...binding,
      target: { ...peer, serverId: "other" },
    }),
  ).toBe(false);
  expect(
    sameNativeBuildReadinessBinding(binding, { ...binding, sourceDigest: "a".repeat(64) }),
  ).toBe(false);
  expect(
    sameNativeBuildReadinessBinding(binding, {
      ...binding,
      intent: { ...binding.intent, updateMode: "live" },
    }),
  ).toBe(false);
});
