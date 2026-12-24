import { expect, test } from "vitest";
import {
  PreviewAuthConfigurationSchema,
  PreviewAuthRequestSchema,
  PreviewAuthSignalSchema,
  PreviewAuthResponseSchema,
  parsePreviewAuthIntent,
  isPreviewAuthOrigin,
  isPreviewAuthPath,
} from "./preview-authentication.js";

const intent = { providerId: "google", appAttemptId: "a".repeat(32) };
test("completion paths reject every raw and encoded ASCII control or space", () => {
  for (let code = 0; code <= 0x20; code++) {
    expect(isPreviewAuthPath(`/before${String.fromCharCode(code)}after`)).toBe(false);
    expect(isPreviewAuthPath(`/before%${code.toString(16).padStart(2, "0")}after`)).toBe(false);
  }
  expect(isPreviewAuthPath("/complete")).toBe(true);
});
test("new authentication duration is optional and bounded without widening old viewing responses", () => {
  const reply = { type: "amble.preview.auth.status", state: "pending" };
  expect(PreviewAuthResponseSchema.safeParse(reply).success).toBe(true);
  expect(PreviewAuthResponseSchema.safeParse({ ...reply, remainingMs: 180000 }).success).toBe(true);
  for (const remainingMs of [-1, 180001, 0.5, Infinity])
    expect(PreviewAuthResponseSchema.safeParse({ ...reply, remainingMs }).success).toBe(false);
});
test("intent is exact same-origin main-frame data without arbitrary destinations", () => {
  const raw = `https://app.example.com/__amble/preview-auth/start?provider=google&request=${intent.appAttemptId}`;
  expect(parsePreviewAuthIntent(raw, "https://app.example.com")).toEqual(intent);
  for (const bad of [
    raw + "&url=https://evil.example",
    raw + "&provider=other",
    raw + "#code=secret",
    raw.replace("app.example", "other.example"),
  ])
    expect(parsePreviewAuthIntent(bad, "https://app.example.com")).toBeNull();
  expect(
    PreviewAuthRequestSchema.safeParse({
      type: "amble.preview.auth.begin",
      credential: "c",
      token: "t",
      intent,
    }).success,
  ).toBe(true);
  expect(
    PreviewAuthRequestSchema.safeParse({
      type: "amble.preview.auth.begin",
      credential: "c",
      token: "t",
      intent,
      url: "https://evil.example",
    }).success,
  ).toBe(false);
});
test("public helper origins and exact completion paths fail closed", () => {
  for (const origin of [
    "http://auth.example.com",
    "https://localhost",
    "https://127.0.0.1",
    "https://10.0.0.1",
    "https://[::1]",
    "https://host.local",
    "https://auth.example.com:8443",
    "https://user@auth.example.com",
    "https://auth.example.com/",
  ])
    expect(isPreviewAuthOrigin(origin)).toBe(false);
  for (const path of [
    "//evil.example/callback",
    "/../admin",
    "/%2e%2e/admin",
    "/%2f%2fevil.example",
    "/%5cadmin",
    "/complete?code=x",
    "/complete#x",
  ])
    expect(isPreviewAuthPath(path)).toBe(false);
  const config = {
    version: 1,
    providers: [
      {
        id: "google",
        label: "Google",
        scripts: ["preview"],
        launch: { origin: "https://auth.example.com", path: "/start" },
        completion: { mode: "event", path: "/complete" },
      },
    ],
  };
  expect(PreviewAuthConfigurationSchema.safeParse(config).success).toBe(true);
  expect(
    PreviewAuthConfigurationSchema.safeParse({
      ...config,
      providers: [...config.providers, ...config.providers],
    }).success,
  ).toBe(false);
});

test("completion is a signal with a bounded host deadline, never credentials or arbitrary script", () => {
  const signal = {
    version: 1,
    appAttemptId: intent.appAttemptId,
    outcome: "returned",
    deadline: { issuedAt: 100, expiresAt: 180100 },
    completion: { mode: "event", path: "/complete" },
  };
  expect(PreviewAuthSignalSchema.safeParse(signal).success).toBe(true);
  for (const deadline of [
    undefined,
    { issuedAt: 100, expiresAt: 180101 },
    { issuedAt: 100, expiresAt: 99 },
    { issuedAt: -1, expiresAt: 100 },
    { issuedAt: 1.5, expiresAt: 100 },
  ])
    expect(PreviewAuthSignalSchema.safeParse({ ...signal, deadline }).success).toBe(false);
  for (const field of ["code", "cookie", "script", "url"])
    expect(PreviewAuthSignalSchema.safeParse({ ...signal, [field]: "x" }).success).toBe(false);
});
