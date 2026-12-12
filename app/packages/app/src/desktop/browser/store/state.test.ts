// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  applyBrowserPatch,
  applyPreviewSizeChoice,
  type BrowserIndexState,
  createFixedBrowserViewport,
  createBrowserRecord,
  normalizeBrowserIndexState,
  normalizeBrowserUrl,
  previewSizeKey,
  rememberedPreviewSize,
  removeBrowserFromIndex,
  resolveBrowserRoutingMode,
  sanitizeBrowsersForPersist,
} from "./state";

function withRecords(records: ReturnType<typeof createBrowserRecord>[]): BrowserIndexState {
  return {
    browsersById: Object.fromEntries(records.map((record) => [record.browserId, record])),
  };
}

it("persists named ordinary identities while omitting all private-preview records", () => {
  const ordinary = createBrowserRecord({
    browserId: "ordinary",
    initialUrl: "https://example.com",
    now: 1,
  });
  const privateTab = {
    ...createBrowserRecord({ browserId: "private", initialUrl: "https://private.test", now: 1 }),
    profilePartition: "persist:private-preview",
  };
  const state = withRecords([ordinary, privateTab]);
  const selected = applyBrowserPatch(state, ordinary.browserId, { profileId: "customer" });
  expect(selected).not.toBe(state);
  const persisted = sanitizeBrowsersForPersist(selected);
  expect(persisted.browsersById.ordinary.profileId).toBe("customer");
  expect(persisted.browsersById.private).toBeUndefined();
  expect(normalizeBrowserIndexState(persisted).browsersById.ordinary.profileId).toBe("customer");
});

it("keeps private gateway origins out of browser persistence", () => {
  const ordinary = createBrowserRecord({
    browserId: "ordinary",
    initialUrl: "https://example.com",
    now: 1,
  });
  const privateBrowser = createBrowserRecord({
    browserId: "private",
    initialUrl: "http://127.0.0.1:1234",
    now: 1,
  });
  const state = applyBrowserPatch(withRecords([ordinary, privateBrowser]), "private", {
    profilePartition: "amble-private-test",
  });
  expect(state.browsersById.private?.profilePartition).toBe("amble-private-test");
  expect(Object.keys(sanitizeBrowsersForPersist(state).browsersById)).toEqual(["ordinary"]);
});

describe("normalizeBrowserUrl", () => {
  it("normalizes local development hosts to http by default", () => {
    expect(normalizeBrowserUrl("localhost:8081")).toBe("http://localhost:8081");
    expect(normalizeBrowserUrl("localhost/path")).toBe("http://localhost/path");
    expect(normalizeBrowserUrl("127.0.0.1:3000/path")).toBe("http://127.0.0.1:3000/path");
    expect(normalizeBrowserUrl("192.168.0.8")).toBe("http://192.168.0.8");
    expect(normalizeBrowserUrl("[::1]:5173")).toBe("http://[::1]:5173");
  });

  it("normalizes public hosts to https by default", () => {
    expect(normalizeBrowserUrl("example.com")).toBe("https://example.com");
    expect(normalizeBrowserUrl("//example.com/path")).toBe("https://example.com/path");
  });

  it("keeps explicit protocols unchanged", () => {
    expect(normalizeBrowserUrl("http://localhost:8081")).toBe("http://localhost:8081");
    expect(normalizeBrowserUrl("https://localhost:8081")).toBe("https://localhost:8081");
    expect(normalizeBrowserUrl("file:///tmp/example.html")).toBe("file:///tmp/example.html");
  });

  it("falls back to a default URL when input is blank", () => {
    expect(normalizeBrowserUrl(null)).toBe("https://example.com");
    expect(normalizeBrowserUrl("   ")).toBe("https://example.com");
  });
});

describe("createBrowserRecord", () => {
  it("normalizes the initial URL and starts with idle state", () => {
    const record = createBrowserRecord({
      browserId: "b1",
      initialUrl: "localhost:8081",
      now: 1000,
    });

    expect(record).toEqual({
      browserId: "b1",
      url: "http://localhost:8081",
      profileSlug: "default",
      title: "",
      isLoading: false,
      audioMuted: false,
      canGoBack: false,
      canGoForward: false,
      faviconUrl: null,
      lastError: null,
      viewport: { mode: "responsive" },
      createdAt: 1000,
    });
  });
});

describe("applyBrowserPatch", () => {
  it("retains independent mute state through navigation and persistence", () => {
    const initial = withRecords([
      createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
      createBrowserRecord({ browserId: "b2", initialUrl: "https://b.test", now: 0 }),
    ]);
    const muted = applyBrowserPatch(initial, "b1", { audioMuted: true });
    expect(muted).not.toBe(initial);
    expect(muted.browsersById.b2.audioMuted).toBe(false);
    expect(applyBrowserPatch(muted, "b1", { audioMuted: true })).toBe(muted);
    const navigated = applyBrowserPatch(muted, "b1", { url: "https://new.test" });
    const restored = normalizeBrowserIndexState(sanitizeBrowsersForPersist(navigated));
    expect(restored.browsersById.b1.audioMuted).toBe(true);
    expect(
      applyBrowserPatch(restored, "b1", { audioMuted: false }).browsersById.b1.audioMuted,
    ).toBe(false);
  });

  it("loads old saved browser tabs as unmuted without losing them", () => {
    const legacy = {
      ...createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
    };
    delete legacy.audioMuted;
    const restored = normalizeBrowserIndexState({ browsersById: { b1: legacy } });
    expect(restored.browsersById.b1.url).toBe("https://a.test");
    expect(restored.browsersById.b1.audioMuted).toBe(false);
  });

  it("updates the browser's canonical viewport", () => {
    const initial = withRecords([
      createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
    ]);

    const next = applyBrowserPatch(initial, "b1", {
      viewport: createFixedBrowserViewport(639.6, 479.6),
    });

    expect(next.browsersById.b1?.viewport).toEqual({ mode: "fixed", width: 640, height: 480 });
  });

  it("normalizes URL updates", () => {
    const initial = withRecords([
      createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
    ]);

    const next = applyBrowserPatch(initial, "b1", { url: "example.com/path" });

    expect(next.browsersById.b1?.url).toBe("https://example.com/path");
  });

  it("returns the same state reference when nothing changes", () => {
    const initial = withRecords([
      createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
    ]);

    const next = applyBrowserPatch(initial, "b1", { url: "https://a.test", title: "" });

    expect(next).toBe(initial);
  });

  it("returns the same state when the browser id is unknown", () => {
    const initial = withRecords([
      createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
    ]);

    const next = applyBrowserPatch(initial, "missing", { title: "x" });

    expect(next).toBe(initial);
  });

  it("returns the same state when the browser id is blank", () => {
    const initial = withRecords([
      createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
    ]);

    expect(applyBrowserPatch(initial, "   ", { title: "x" })).toBe(initial);
  });
});

describe("removeBrowserFromIndex", () => {
  it("removes the named browser", () => {
    const initial = withRecords([
      createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
      createBrowserRecord({ browserId: "b2", initialUrl: "https://b.test", now: 0 }),
    ]);

    const next = removeBrowserFromIndex(initial, "b1");

    expect(Object.keys(next.browsersById)).toEqual(["b2"]);
  });

  it("returns the same state when the browser id is unknown", () => {
    const initial = withRecords([
      createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
    ]);

    expect(removeBrowserFromIndex(initial, "missing")).toBe(initial);
  });

  it("returns the same state when the browser id is blank", () => {
    const initial = withRecords([
      createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 }),
    ]);

    expect(removeBrowserFromIndex(initial, "   ")).toBe(initial);
  });
});

describe("sanitizeBrowsersForPersist", () => {
  it("clears transient fields on every record", () => {
    const base = createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 });
    const state: BrowserIndexState = {
      browsersById: {
        b1: { ...base, isLoading: true, lastError: "network down" },
      },
    };

    const persisted = sanitizeBrowsersForPersist(state);

    expect(persisted.browsersById.b1?.isLoading).toBe(false);
    expect(persisted.browsersById.b1?.lastError).toBe(null);
  });

  it("preserves viewport state", () => {
    const base = createBrowserRecord({ browserId: "b1", initialUrl: "https://a.test", now: 0 });
    const state = applyBrowserPatch(withRecords([base]), "b1", {
      viewport: createFixedBrowserViewport(640, 480),
    });

    expect(sanitizeBrowsersForPersist(state).browsersById.b1?.viewport).toEqual({
      mode: "fixed",
      width: 640,
      height: 480,
    });
  });
});

describe("normalizeBrowserIndexState", () => {
  it("defaults legacy persisted records to Responsive", () => {
    const legacy = createBrowserRecord({
      browserId: "b1",
      initialUrl: "https://a.test",
      now: 0,
    }) as Partial<ReturnType<typeof createBrowserRecord>>;
    delete legacy.viewport;

    expect(
      normalizeBrowserIndexState({ browsersById: { b1: legacy } }).browsersById.b1?.viewport,
    ).toEqual({ mode: "responsive" });
  });

  it("supports optional routingMode and defaults to host for remote workspaces and local for local workspaces", () => {
    const legacy = createBrowserRecord({
      browserId: "b1",
      initialUrl: "http://localhost:3000",
      now: 0,
    });
    expect(legacy.routingMode).toBeUndefined();
    expect(resolveBrowserRoutingMode(legacy, true)).toBe("host");
    expect(resolveBrowserRoutingMode(legacy, false)).toBe("local");

    const updated = applyBrowserPatch(withRecords([legacy]), "b1", { routingMode: "local" });
    expect(updated.browsersById.b1?.routingMode).toBe("local");
    expect(resolveBrowserRoutingMode(updated.browsersById.b1, true)).toBe("local");

    const persisted = sanitizeBrowsersForPersist(updated);
    const rehydrated = normalizeBrowserIndexState(persisted);
    expect(rehydrated.browsersById.b1?.routingMode).toBe("local");
  });
});

it("persists profileSlug and allows switching profiles after navigation", () => {
  const record = createBrowserRecord({
    browserId: "tab-1",
    initialUrl: "https://example.com",
    now: 0,
  });
  let state = applyBrowserPatch(withRecords([record]), "tab-1", { profileSlug: "work" });
  state = normalizeBrowserIndexState(sanitizeBrowsersForPersist(state));
  expect(state.browsersById["tab-1"]).toMatchObject({
    url: "https://example.com",
    profileSlug: "work",
  });

  state = applyBrowserPatch(state, "tab-1", { profileSlug: "customer" });
  expect(state.browsersById["tab-1"]?.profileSlug).toBe("customer");
});

it("restores legacy records on default and normalizes invalid profile slugs", () => {
  const { profileSlug: _profileSlug, ...legacy } = createBrowserRecord({
    browserId: "a",
    initialUrl: undefined,
    now: 0,
  });
  const { browsersById } = normalizeBrowserIndexState({
    browsersById: {
      a: legacy,
      b: { ...legacy, browserId: "b", profileSlug: "work" },
      c: { ...legacy, browserId: "c", profileSlug: "Invalid Slug" },
    },
  });
  expect(browsersById.a?.profileSlug).toBe("default");
  expect(browsersById.b?.profileSlug).toBe("work");
  expect(browsersById.c?.profileSlug).toBe("default");
});

describe("remembered preview sizes", () => {
  const alpha = { key: previewSizeKey("host", "alpha") };
  const empty: BrowserIndexState = { browsersById: {} };

  it("persists each workspace's choice, without the private preview's record", () => {
    const privateBrowser = {
      ...createBrowserRecord({ browserId: "private", initialUrl: "https://private.test", now: 1 }),
      profilePartition: "amble-private-test",
    };
    const chosen = applyPreviewSizeChoice(withRecords([privateBrowser]), alpha, {
      viewport: createFixedBrowserViewport(412, 915),
      presetId: "pixel-7",
    });
    const restored = normalizeBrowserIndexState(sanitizeBrowsersForPersist(chosen));
    expect(restored.browsersById).toEqual({});
    expect(rememberedPreviewSize(restored.previewSizesByKey, alpha)).toEqual({
      viewport: { mode: "fixed", width: 412, height: 915 },
      presetId: "pixel-7",
    });
    expect(
      rememberedPreviewSize(restored.previewSizesByKey, { key: previewSizeKey("host", "beta") }),
    ).toBeUndefined();
  });

  it("keeps the picked device name through a rotation", () => {
    const picked = applyPreviewSizeChoice(empty, alpha, {
      viewport: createFixedBrowserViewport(820, 1180),
      presetId: "ipad",
    });
    const rotated = applyPreviewSizeChoice(picked, alpha, {
      viewport: createFixedBrowserViewport(1180, 820),
    });
    expect(rememberedPreviewSize(rotated.previewSizesByKey, alpha)?.presetId).toBe("ipad");
  });

  it("lets an edited view's new size win over the earlier choice", () => {
    const view = {
      key: previewSizeKey("host", "alpha", "mobile"),
      viewViewport: createFixedBrowserViewport(390, 844),
    };
    const chosen = applyPreviewSizeChoice(empty, view, { viewport: { mode: "responsive" } });
    expect(rememberedPreviewSize(chosen.previewSizesByKey, view)?.viewport).toEqual({
      mode: "responsive",
    });
    expect(
      rememberedPreviewSize(chosen.previewSizesByKey, {
        ...view,
        viewViewport: createFixedBrowserViewport(430, 932),
      }),
    ).toBeUndefined();
  });

  it("keeps saved tabs when a stored preference is damaged", () => {
    const ordinary = createBrowserRecord({ browserId: "ordinary", initialUrl: "a.test", now: 1 });
    const restored = normalizeBrowserIndexState({
      ...withRecords([ordinary]),
      previewSizesByKey: { broken: { viewport: "wide" } },
    });
    expect(Object.keys(restored.browsersById)).toEqual(["ordinary"]);
    expect(restored.previewSizesByKey).toBeUndefined();
  });
});
