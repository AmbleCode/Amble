import { expect, test } from "vitest";
import {
  WebSetupRequestSchema,
  WebReleaseInspectRequestSchema,
  WebProviderStatusSchema,
  StoreActionCatalogEntrySchema,
  StoreActionResponseSchema,
  StoreActionsListRequestSchema,
  StoreScaffoldItemSchema,
  StoreReleaseInspectRequestSchema,
  StoreReleaseRunRequestSchema,
  DesktopReleaseInspectResponseSchema,
  StoreScriptRunRequestSchema,
} from "./store-submission.js";

test("provider setup requires explicit confirmation and accepts only fixed actions and providers", () => {
  const input = {
    type: "publish.web.setup.request",
    cwd: "/project",
    provider: "vercel",
    action: "login",
    requestId: "setup",
  };
  expect(WebSetupRequestSchema.safeParse(input).success).toBe(false);
  expect(WebSetupRequestSchema.safeParse({ ...input, confirm: false }).success).toBe(false);
  expect(
    WebSetupRequestSchema.safeParse({ ...input, action: "deploy", confirm: true }).success,
  ).toBe(false);
  expect(
    WebSetupRequestSchema.safeParse({ ...input, provider: "arbitrary", confirm: true }).success,
  ).toBe(false);
  expect(
    WebSetupRequestSchema.parse({ ...input, confirm: true, command: "arbitrary" }),
  ).not.toHaveProperty("command");
});

test("CLI account inspection is opt-in and older provider statuses still parse", () => {
  const request = { type: "publish.web.inspect.request", cwd: "/project", requestId: "inspect" };
  expect(WebReleaseInspectRequestSchema.parse(request).includeCliConnection).toBeUndefined();
  expect(
    WebReleaseInspectRequestSchema.parse({ ...request, includeCliConnection: true })
      .includeCliConnection,
  ).toBe(true);
  const status = {
    id: "vercel",
    label: "Vercel",
    configured: false,
    configPaths: [],
    cliInstalled: false,
    cliCommand: "vercel",
    linked: false,
    tokenSaved: false,
    installRecipeId: null,
    canDeploy: false,
    nextStep: null,
    detail: "",
  };
  expect(WebProviderStatusSchema.parse(status).cliAuth).toBeUndefined();
  expect(
    WebProviderStatusSchema.parse({
      ...status,
      cliAuth: "authenticated",
      connectionSupported: true,
    }).cliAuth,
  ).toBe("authenticated");
});

const base = { cwd: "/project", sourceChoice: "current-tree" as const, requestId: "request-1" };

test("project configuration execution requires literal true and is absent on legacy requests", () => {
  const request = { ...base, type: "publish.store.inspect.request", platform: "android" };
  const catalog = { ...base, type: "publish.store.actions.list.request" };
  for (const [schema, value] of [
    [StoreReleaseInspectRequestSchema, request],
    [StoreActionsListRequestSchema, catalog],
  ] as const) {
    expect(schema.parse(value).allowProjectCode).toBeUndefined();
    expect(schema.parse({ ...value, allowProjectCode: true }).allowProjectCode).toBe(true);
    expect(schema.safeParse({ ...value, allowProjectCode: "true" }).success).toBe(false);
    expect(schema.safeParse({ ...value, allowProjectCode: false }).success).toBe(false);
  }
});

test("desktop command discovery is optional and uses the existing confirmed script request", () => {
  const response = {
    type: "publish.desktop.inspect.response",
    payload: {
      status: "manual",
      reason: "Use Custom",
      nextStep: null,
      configPath: null,
      requestId: "inspect",
    },
  };
  expect(DesktopReleaseInspectResponseSchema.parse(response).payload.scripts).toBeUndefined();
  const scripts = [{ id: "build-win", label: "Build Windows", command: "npm run build:win" }];
  expect(
    DesktopReleaseInspectResponseSchema.parse({
      ...response,
      payload: { ...response.payload, scripts },
    }).payload.scripts,
  ).toEqual(scripts);
  const run = {
    type: "publish.script.run.request",
    cwd: "/project",
    scriptId: "build-win",
    requestId: "run",
  };
  expect(StoreScriptRunRequestSchema.safeParse(run).success).toBe(false);
  expect(
    StoreScriptRunRequestSchema.parse({ ...run, confirm: true, command: "ignored" }),
  ).not.toHaveProperty("command");
});

test("catalog negotiation is additive and old requests retain version one", () => {
  const request = {
    type: "publish.store.actions.list.request",
    cwd: "/project",
    requestId: "catalog",
  };
  expect(StoreActionsListRequestSchema.parse(request).catalogVersion).toBeUndefined();
  expect(
    StoreActionsListRequestSchema.parse({ ...request, catalogVersion: 2 }).catalogVersion,
  ).toBe(2);
  expect(
    StoreActionsListRequestSchema.parse({ ...request, catalogVersion: 3 }).catalogVersion,
  ).toBe(3);
});

test("starter previews remain compatible with hosts that omit content and requirements", () => {
  const item = { id: "ios-snapfile", label: "Snapfile", path: "Snapfile", exists: false };
  expect(StoreScaffoldItemSchema.parse(item).content).toBeUndefined();
  expect(
    StoreScaffoldItemSchema.parse({
      ...item,
      content: 'scheme("YourApp")',
      unmet: "Finish native setup",
    }),
  ).toMatchObject({ content: 'scheme("YourApp")' });
});

test("accepts supported Android release options", () => {
  expect(
    StoreReleaseInspectRequestSchema.parse({
      ...base,
      type: "publish.store.inspect.request",
      platform: "android",
      androidRelease: { track: "production", releaseStatus: "completed" },
    }).androidRelease,
  ).toEqual({ track: "production", releaseStatus: "completed" });
});

test("rejects invalid Android release options", () => {
  expect(() =>
    StoreReleaseInspectRequestSchema.parse({
      ...base,
      type: "publish.store.inspect.request",
      platform: "android",
      androidRelease: { track: "staged", releaseStatus: "draft" },
    }),
  ).toThrow();
});

test("rejects Android release options on iOS", () => {
  expect(() =>
    StoreReleaseInspectRequestSchema.parse({
      ...base,
      type: "publish.store.inspect.request",
      platform: "ios",
      androidRelease: { track: "internal", releaseStatus: "draft" },
    }),
  ).toThrow("only valid for Android");
  expect(() =>
    StoreReleaseRunRequestSchema.parse({
      ...base,
      type: "publish.store.release.request",
      platform: "ios",
      confirm: true,
      androidRelease: { track: "internal", releaseStatus: "draft" },
    }),
  ).toThrow("only valid for Android");
});

const actionCatalogEntry = {
  id: "android.supply" as const,
  targets: ["mobile" as const],
  group: "Upload" as const,
  label: "Upload to Google Play",
  summary: "Uploads the build to a Play track.",
  parameters: ["track" as const, "releaseStatus" as const],
  requiredParameters: ["track" as const, "releaseStatus" as const],
  risk: "irreversible" as const,
};

test("an action response keeps parsing without the reported value", () => {
  const payload = StoreActionResponseSchema.parse({
    type: "publish.store.action.response",
    payload: {
      target: "mobile",
      actionId: "android.supply",
      registryVersion: 1,
      status: "completed",
      message: "Upload to Google Play finished.",
      requestId: "a1",
    },
  });
  expect(payload.payload.value).toBeUndefined();
});

test("an action response carries the value a reporting action read", () => {
  const payload = StoreActionResponseSchema.parse({
    type: "publish.store.action.response",
    payload: {
      target: "mobile",
      actionId: "android.track_version_codes",
      registryVersion: 1,
      status: "completed",
      message: "Read Play track version codes finished.",
      value: "[41, 42]",
      requestId: "a1",
    },
  });
  expect(payload.payload.value).toBe("[41, 42]");
});

test("a reported value is bounded", () => {
  expect(() =>
    StoreActionResponseSchema.parse({
      type: "publish.store.action.response",
      payload: {
        target: "mobile",
        actionId: "android.track_version_codes",
        registryVersion: 1,
        status: "completed",
        message: "done",
        value: "9".repeat(401),
        requestId: "a1",
      },
    }),
  ).toThrow();
});

test("a catalog entry keeps parsing without host readiness", () => {
  const entry = StoreActionCatalogEntrySchema.parse(actionCatalogEntry);
  expect(entry.unmet).toBeUndefined();
});

test("a catalog entry names what the project still needs", () => {
  const entry = StoreActionCatalogEntrySchema.parse({
    ...actionCatalogEntry,
    unmet: "No signed Android bundle is in this project yet.",
  });
  expect(entry.unmet).toBe("No signed Android bundle is in this project yet.");
});
