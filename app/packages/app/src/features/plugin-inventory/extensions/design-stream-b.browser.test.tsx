import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { AmbleDesignPanel } from "../../../../../../extensions/amble-design/client/panel";
import { forgetSessions } from "../../../../../../extensions/amble-design/client/state/session";
import {
  mergeTweakValues,
  parseTweaks,
  replaceTweakValues,
} from "../../../../../../extensions/amble-design/shared/tweaks";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

/**
 * Amble Design stream B: comment mode and the tweaks panel against the real sandboxed preview
 * iframe. The fixtures keep comments and design source in memory and answer the same RPCs the
 * server does, so the panel code, the injected runtime and the postMessage bridge are all real.
 */
const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
}));

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@amble/plugin/client", () => ({
  useRpc: (contract: { name: string }) => async (input: unknown) => {
    const handler = fixture.handlers[contract.name];
    if (!handler) throw new Error(`UNMOCKED_RPC ${contract.name}`);
    return handler(input);
  },
  useWorkspace: (_id: string, select: (item: unknown) => unknown) =>
    select({ projectId: "project-1", name: "Launch video", archivingAt: null }),
  usePaseo: () => ({}),
}));
const clipboard = vi.hoisted(() => ({ copied: [] as string[] }));
vi.mock("@amble/plugin/client/react-native", () => ({
  Icon: () => null,
  copyText: async (text: string) => {
    clipboard.copied.push(text);
  },
}));

const host = { id: "test-host", label: "Test computer" };

const LAB_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Tweak lab</title>
<style>
body{margin:0;font-family:system-ui;background:#ffffff;color:#111827}
.hero{padding:48px 40px}
h1{font-size:40px;margin:0 0 10px}
#cta{display:inline-block;padding:9px 16px;border-radius:999px;background:#2563eb;color:#fff}
.card{margin:24px 40px;padding:28px;background:#eef2ff;border-radius:calc(var(--tweak-radius, 12) * 1px);border:4px solid var(--tweak-accent, #2563eb)}
</style></head>
<body><div class="hero"><h1>Tweak lab</h1><a id="cta" href="#">Start now</a></div><div class="card" id="card">Card body</div>
<script>
const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accent": "#2563eb",
  "radius": 12,
  "dense": false,
  "layout": "grid"
}/*EDITMODE-END*/;
const TWEAK_SCHEMA = /*TWEAK-SCHEMA-BEGIN*/{
  "radius": { "kind": "number", "min": 0, "max": 40, "step": 1, "unit": "px" },
  "accent": { "kind": "color", "label": "Accent" },
  "layout": { "kind": "enum", "options": ["grid", "list"] }
}/*TWEAK-SCHEMA-END*/;
function applyTweaks(values) {
  Object.keys(values).forEach(function (key) {
    var name = '--tweak-' + key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase();
    var value = values[key];
    document.documentElement.style.setProperty(name, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
  });
}
function probe() {
  var style = getComputedStyle(document.getElementById('card'));
  window.parent.postMessage({ ambleProbe: 1, radius: style.borderTopLeftRadius, border: style.borderTopColor }, '*');
}
applyTweaks(TWEAK_DEFAULTS);
window.addEventListener('amble-tweaks', function (event) { applyTweaks(event.detail); probe(); });
window.addEventListener('load', probe);
</script></body></html>`;

const PLAIN_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Plain</title></head>
<body style="font-family:system-ui;padding:40px"><h1>Plain page</h1><p>No tweaks here.</p></body></html>`;

interface StoredComment {
  id: string;
  number: number;
  text: string;
  status: "open" | "resolved";
  author: "person" | "agent";
  target: unknown;
  artifactRevision: number;
  createdAt: number;
  updatedAt: number;
  resolvedAt: number | null;
  resolution: string | null;
}

const store = {
  revision: 5,
  html: { "tweak-lab": LAB_HTML, plain: PLAIN_HTML } as Record<string, string>,
  artifacts: [] as Array<Record<string, unknown>>,
  comments: [] as StoredComment[],
  commentRevision: 1,
  nextNumber: 1,
  patches: [] as Array<Record<string, unknown>>,
  failNextPatch: false,
};

function artifactOf(id: string) {
  return store.artifacts.find((item) => item.id === id) as Record<string, unknown> & {
    revision: number;
  };
}

function installHandlers() {
  store.revision = 5;
  store.html = { "tweak-lab": LAB_HTML, plain: PLAIN_HTML };
  store.artifacts = [
    {
      id: "tweak-lab",
      title: "Tweak lab",
      kind: "page",
      revision: 3,
      bytes: LAB_HTML.length,
      createdAt: 1_790_000_000_000,
      updatedAt: 1_790_100_000_000,
    },
    {
      id: "plain",
      title: "Plain page",
      kind: "page",
      revision: 1,
      bytes: PLAIN_HTML.length,
      createdAt: 1_790_000_000_000,
      updatedAt: 1_790_050_000_000,
    },
  ];
  store.comments = [];
  store.commentRevision = 1;
  store.nextNumber = 1;
  store.patches = [];
  store.failNextPatch = false;
  const snapshot = () => ({
    revision: store.revision,
    artifacts: store.artifacts.map((item) => ({ ...item })),
    canUndo: false,
    canRedo: false,
  });
  const commentsState = (extra: Record<string, unknown> = {}) => ({
    artifactId: "tweak-lab",
    revision: store.commentRevision,
    comments: store.comments.map((comment) => ({ ...comment })),
    ...extra,
  });
  const commentChanged = (expected: unknown) => {
    if (expected !== store.commentRevision) {
      throw new Error("LYRE_DESIGN_COMMENTS_CONFLICT: stale revision");
    }
    store.commentRevision += 1;
  };

  fixture.handlers.list_design_artifacts = snapshot;
  fixture.handlers.list_design_presets = () => ({ systems: [], skills: [], templates: [] });
  fixture.handlers.read_design_artifact = (input) => {
    const id = (input as { artifactId: string }).artifactId;
    return { artifact: { ...artifactOf(id) }, html: store.html[id] };
  };
  fixture.handlers.list_design_comments = () => commentsState();
  fixture.handlers.add_design_comment = (input) => {
    const { text, target, expectedRevision } = input as {
      text: string;
      target: unknown;
      expectedRevision: number;
    };
    commentChanged(expectedRevision);
    const id = `c${(0xa0000000 + store.nextNumber).toString(16)}`;
    store.comments.push({
      id,
      number: store.nextNumber++,
      text,
      status: "open",
      author: "person",
      target: target ?? null,
      artifactRevision: artifactOf("tweak-lab").revision,
      createdAt: 1,
      updatedAt: 1,
      resolvedAt: null,
      resolution: null,
    });
    return commentsState({ commentId: id });
  };
  fixture.handlers.update_design_comment = (input) => {
    const { commentId, text, expectedRevision } = input as {
      commentId: string;
      text: string;
      expectedRevision: number;
    };
    commentChanged(expectedRevision);
    store.comments.find((comment) => comment.id === commentId)!.text = text;
    return commentsState();
  };
  fixture.handlers.resolve_design_comment = (input) => {
    const { commentId, resolved, expectedRevision } = input as {
      commentId: string;
      resolved: boolean;
      expectedRevision: number;
    };
    commentChanged(expectedRevision);
    const comment = store.comments.find((item) => item.id === commentId)!;
    comment.status = resolved ? "resolved" : "open";
    return commentsState();
  };
  fixture.handlers.delete_design_comment = (input) => {
    const { commentId, expectedRevision } = input as {
      commentId: string;
      expectedRevision: number;
    };
    commentChanged(expectedRevision);
    store.comments = store.comments.filter((comment) => comment.id !== commentId);
    return commentsState();
  };
  fixture.handlers.patch_design_tweaks = (input) => {
    const { artifactId, values, expectedRevision } = input as {
      artifactId: string;
      values: Record<string, unknown>;
      expectedRevision: number;
    };
    store.patches.push({ artifactId, values, expectedRevision });
    if (store.failNextPatch) {
      store.failNextPatch = false;
      throw new Error("LYRE_DESIGN_TWEAK_INVALID: rejected by the fixture");
    }
    const parsed = parseTweaks(store.html[artifactId]);
    if (parsed.status !== "ok") throw new Error("LYRE_DESIGN_TWEAK_INVALID: none");
    const merged = mergeTweakValues(parsed, values);
    if (!merged.ok) throw new Error(`LYRE_DESIGN_TWEAK_INVALID: ${merged.error}`);
    store.html[artifactId] = replaceTweakValues(store.html[artifactId], merged.values)!;
    const artifact = artifactOf(artifactId);
    artifact.revision += 1;
    store.revision += 1;
    return {
      snapshot: snapshot(),
      document: { artifact: { ...artifact }, html: store.html[artifactId] },
    };
  };
}

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;
const probes: Array<{ radius: string; border: string }> = [];
const onProbe = (event: MessageEvent) => {
  if (event.data && event.data.ambleProbe === 1) probes.push(event.data);
};

beforeEach(() => {
  window.addEventListener("message", onProbe);
  probes.length = 0;
  clipboard.copied.length = 0;
});

afterEach(async () => {
  forgetSessions();
  window.removeEventListener("message", onProbe);
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  fixture.handlers = {};
});

async function mount(options: {
  dark: boolean;
  compact?: boolean;
  platform?: "web" | "ios";
  width?: number;
}) {
  const width = options.width ?? 1100;
  await page.viewport(width, 800);
  container = document.createElement("div");
  container.style.cssText = `width:${width}px;height:800px;display:flex;position:relative`;
  document.body.style.margin = "0";
  document.body.appendChild(container);
  const theme = toPluginTheme(options.dark ? darkTheme : lightTheme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const errors: string[] = [];
  window.addEventListener("error", (event) => errors.push(event.message));
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <div style={{ flex: 1, minWidth: 0, display: "flex", background: theme.colors.surface0 }}>
          <AmbleDesignPanel
            context="workspace"
            workspaceId="ws-1"
            host={host}
            openScreen={openScreen}
            theme={theme}
            layout={{ compact: options.compact ?? false, platform: options.platform ?? "web" }}
          />
        </div>
      </QueryClientProvider>,
    );
  });
  await new Promise((resolve) => setTimeout(resolve, 300));
  return errors;
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/design-stream-b/${name}.png`,
    element: container!,
  });
}

async function openLab() {
  await page.getByRole("button", { name: /^Tweak lab, / }).click();
  await expect.poll(() => container!.querySelector('iframe[title="Tweak lab"]')).not.toBeNull();
}

function labFrame() {
  const iframe = container!.querySelector('iframe[title="Tweak lab"]') as HTMLElement;
  return page.frameLocator(page.elementLocator(iframe));
}

/** The frame has loaded the runtime and the panel knows it: the Comment button is enabled. */
async function waitForBridge() {
  await expect.element(page.getByRole("button", { name: "Comment", exact: true })).toBeEnabled();
}

test("the preview stays sandboxed without same-origin and carries the bridge runtime", async () => {
  installHandlers();
  const errors = await mount({ dark: true });
  await openLab();
  const iframe = container!.querySelector('iframe[title="Tweak lab"]')!;
  expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
  const srcdoc = iframe.getAttribute("srcdoc")!;
  expect(srcdoc).toContain("amble-design-overlay");
  // The runtime comes first in the head, before the design's own script.
  expect(srcdoc.indexOf("amble-design-overlay")).toBeLessThan(srcdoc.indexOf("TWEAK_DEFAULTS"));
  // Gallery thumbnails never get script.
  await page.getByRole("tab", { name: "Designs", exact: true }).click();
  const thumbs = () =>
    Array.from(container!.querySelectorAll("iframe")).filter(
      (frame) => frame.getAttribute("sandbox") === "",
    );
  await expect.poll(() => thumbs().length).toBeGreaterThan(0);
  for (const thumb of thumbs()) {
    expect(thumb.getAttribute("srcdoc")).not.toContain("amble-design-overlay");
  }
  expect(errors).toEqual([]);
});

test("comment mode: pick an element in the preview, save it, see its pin, then resolve", async () => {
  installHandlers();
  const errors = await mount({ dark: true });
  await openLab();
  await waitForBridge();

  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Stop commenting" })).toBeVisible();

  const frame = labFrame();
  await frame.getByRole("heading", { name: "Tweak lab" }).click();
  await expect.element(page.getByText("Commenting on", { exact: false })).toBeVisible();
  expect(container!.textContent).toContain("<h1>");
  // The click was captured by the overlay: the design's own link never navigated and no comment exists yet.
  expect(store.comments).toHaveLength(0);

  await page.getByLabelText("Comment text").fill("Make this heading bigger");
  await page.getByRole("button", { name: "Add comment" }).click();
  await expect.poll(() => store.comments.length).toBe(1);
  expect(store.comments[0]).toMatchObject({
    text: "Make this heading bigger",
    status: "open",
    target: { tag: "h1", snippet: "Tweak lab" },
  });
  const target = store.comments[0].target as { selector: string; point: { x: number; y: number } };
  expect(target.selector).toMatch(/h1$/u);
  expect(target.point.x).toBeGreaterThanOrEqual(0);
  expect(target.point.x).toBeLessThanOrEqual(1);

  // The numbered pin is drawn inside the sandboxed frame by the runtime.
  // Playwright waits for the pin to be visible and stable before it hovers (the frame is opaque to
  // the test page, so DOM matchers cannot reach it).
  const pin = frame.getByRole("button", { name: "Comment 1" });
  await pin.hover();
  await expect.element(page.getByText("Make this heading bigger")).toBeVisible();
  await shot("comments-pin-dark");

  // A pin click reaches the panel as an event and never starts a new comment.
  await pin.click();
  expect(store.comments).toHaveLength(1);
  expect(container!.textContent).not.toContain("Commenting on");

  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect.poll(() => store.comments[0].status).toBe("resolved");
  await expect.element(page.getByText("No comments match this filter.")).toBeVisible();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Reopen" })).toBeVisible();

  // Escape from inside the frame ends comment mode.
  await pin.click();
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("button", { name: "Comment mode" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a whole-design note, edit, delete and the copied agent brief", async () => {
  installHandlers();
  await mount({ dark: false });
  await openLab();
  await page.getByRole("button", { name: "Comments", exact: true }).click();
  await page.getByRole("button", { name: "Note on whole design" }).click();
  await page.getByLabelText("Comment text").fill("Tone down the blue");
  await page.getByRole("button", { name: "Add comment" }).click();
  await expect.poll(() => store.comments.length).toBe(1);
  expect(store.comments[0].target).toBeNull();

  // The preview overlay exposes its own Edit control inside the design frame; the
  // side panel's comment row action is the later match.
  await page.getByRole("button", { name: "Edit", exact: true }).last().click();
  await page.getByLabelText("Edit comment text").fill("Tone down the blue a lot");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => store.comments[0].text).toBe("Tone down the blue a lot");

  await page.getByRole("button", { name: "Copy comment brief" }).click();
  await expect.poll(() => clipboard.copied.length).toBe(1);
  expect(clipboard.copied[0]).toContain("Tweak lab");
  expect(clipboard.copied[0]).toContain("resolve_design_comment");
  expect(clipboard.copied[0]).toContain("1. Tone down the blue a lot");
  await shot("comments-note-light");

  // The side panel comes first in the DOM; the design's own Delete lives in the footer after it.
  await page.getByRole("button", { name: "Delete", exact: true }).first().click();
  await page.getByRole("button", { name: "Confirm delete" }).first().click();
  await expect.poll(() => store.comments.length).toBe(0);
  await expect.element(page.getByText("No comments yet.")).toBeVisible();
});

test("a stale comments revision shows the error and recovers by reloading", async () => {
  installHandlers();
  await mount({ dark: true });
  await openLab();
  await page.getByRole("button", { name: "Comments", exact: true }).click();
  await expect.element(page.getByText("No comments yet.")).toBeVisible();
  // Another writer (an agent) changed the comments after the panel loaded them.
  store.commentRevision += 3;
  await page.getByRole("button", { name: "Note on whole design" }).click();
  await page.getByLabelText("Comment text").fill("Late note");
  await page.getByRole("button", { name: "Add comment" }).click();
  await expect
    .element(page.getByText("LYRE_DESIGN_COMMENTS_CONFLICT", { exact: false }))
    .toBeVisible();
  expect(store.comments).toHaveLength(0);
  // The panel re-read the current revision, so a retry succeeds.
  await expect
    .poll(async () => {
      await page.getByRole("button", { name: "Add comment" }).click();
      return store.comments.length;
    })
    .toBe(1);
});

test("messages that do not come from the preview frame are ignored", async () => {
  installHandlers();
  await mount({ dark: true });
  await openLab();
  await waitForBridge();
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Stop commenting" })).toBeVisible();

  const iframe = container!.querySelector('iframe[title="Tweak lab"]') as HTMLIFrameElement;
  const nonce = /data-amble-nonce="([0-9a-f]{32})"/u.exec(iframe.getAttribute("srcdoc")!)![1];
  const pick = {
    ambleDesign: 1,
    nonce,
    type: "pick",
    selector: "h1",
    tag: "h1",
    snippet: "Tweak lab",
    point: { x: 0.5, y: 0.5 },
    rect: { left: 0, top: 0, width: 10, height: 10 },
  };
  // Right nonce, wrong sender: this window is not the frame's window.
  window.postMessage(pick, "*");
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(container!.textContent).not.toContain("Commenting on");

  // Posting into the frame with a wrong nonce changes nothing in the design.
  probes.length = 0;
  iframe.contentWindow!.postMessage(
    {
      ambleDesign: 1,
      nonce: "f".repeat(32),
      type: "tweaks",
      values: { radius: 39, accent: "#ff0000" },
    },
    "*",
  );
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(probes).toEqual([]);

  // A real pick still works afterwards.
  await labFrame().getByRole("heading", { name: "Tweak lab" }).click();
  await expect.element(page.getByText("Commenting on", { exact: false })).toBeVisible();
});

test("tweaks: a slider and a colour field change the preview live, then save as a revision", async () => {
  installHandlers();
  const errors = await mount({ dark: true });
  await openLab();
  await waitForBridge();
  await expect.poll(() => probes.at(-1)?.radius).toBe("12px");

  await page.getByRole("button", { name: "Tweaks", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Radius" });
  await expect.element(slider).toBeVisible();
  await expect.element(page.getByText("12px", { exact: true })).toBeVisible();

  await slider.fill("28");
  await expect.poll(() => probes.at(-1)?.radius).toBe("28px");
  await expect.element(page.getByText("28px", { exact: true })).toBeVisible();

  await page.getByLabelText("Accent value").fill("#ff0000");
  await expect.poll(() => probes.at(-1)?.border).toBe("rgb(255, 0, 0)");
  await page.getByRole("button", { name: "grid", exact: true }).click();
  await page.getByRole("button", { name: "list", exact: true }).click();
  await expect.element(page.getByText("3 unsaved changes.")).toBeVisible();
  await shot("tweaks-edited-dark");

  // Nothing is stored until Save as revision.
  expect(store.patches).toHaveLength(0);
  expect(store.html["tweak-lab"]).toContain('"radius": 12');
  await page.getByRole("button", { name: "Save as revision" }).click();
  await expect.poll(() => store.patches.length).toBe(1);
  expect(store.patches[0]).toMatchObject({
    artifactId: "tweak-lab",
    expectedRevision: 5,
    values: { radius: 28, accent: "#ff0000", layout: "list" },
  });
  expect(store.html["tweak-lab"]).toContain('"radius": 28');
  expect(store.html["tweak-lab"]).toContain('"accent": "#ff0000"');
  await expect.element(page.getByText("No unsaved changes.")).toBeVisible();
  // The saved document reloads in the preview with the saved values.
  await expect.poll(() => probes.at(-1)?.radius).toBe("28px");
  expect(errors).toEqual([]);
});

test("tweaks: reset restores the stored values and an invalid colour blocks saving", async () => {
  installHandlers();
  await mount({ dark: false });
  await openLab();
  await waitForBridge();
  await page.getByRole("button", { name: "Tweaks", exact: true }).click();
  await page.getByRole("slider", { name: "Radius" }).fill("5");
  await expect.poll(() => probes.at(-1)?.radius).toBe("5px");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect.poll(() => probes.at(-1)?.radius).toBe("12px");

  await page.getByLabelText("Accent value").fill("#12");
  await expect.element(page.getByText("must be a colour", { exact: false })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Save as revision" })).toBeDisabled();
  await shot("tweaks-invalid-light");

  // A server-side rejection is shown and keeps the edits.
  await page.getByLabelText("Accent value").fill("#00ff00");
  store.failNextPatch = true;
  await page.getByRole("button", { name: "Save as revision" }).click();
  await expect.element(page.getByText("rejected by the fixture", { exact: false })).toBeVisible();
  await expect.element(page.getByText("1 unsaved change.")).toBeVisible();
});

test("tweaks panel explains a design without tweaks and offers an agent request", async () => {
  installHandlers();
  await mount({ dark: true });
  await page.getByRole("button", { name: /^Plain page, / }).click();
  await expect.poll(() => container!.querySelector('iframe[title="Plain page"]')).not.toBeNull();
  await page.getByRole("button", { name: "Tweaks", exact: true }).click();
  await expect.element(page.getByText("This design has no tweaks.")).toBeVisible();
  await page.getByRole("button", { name: "Copy request for an agent" }).click();
  await expect.poll(() => clipboard.copied.length).toBe(1);
  expect(clipboard.copied[0]).toContain("EDITMODE");
  await shot("tweaks-none-dark");
});

test("compact layout reaches comment mode and tweaks through the More menu", async () => {
  installHandlers();
  await mount({ dark: false, compact: true, width: 420 });
  await openLab();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect.element(page.getByRole("menuitem", { name: "Comment", exact: true })).toBeVisible();
  await expect.element(page.getByRole("menuitem", { name: "Tweaks", exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: "Tweaks", exact: true }).click();
  await expect.element(page.getByRole("slider", { name: "Radius" })).toBeVisible();
  await shot("tweaks-compact-light");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Comments", exact: true }).click();
  await expect.element(page.getByText("No comments yet.")).toBeVisible();
  await shot("comments-compact-light");
});

test("clients without a DOM show a notice instead of the comment and tweak controls", async () => {
  installHandlers();
  await mount({ dark: true, platform: "ios" });
  await page.getByRole("button", { name: /^Tweak lab, / }).click();
  await page.getByRole("button", { name: "Tweaks", exact: true }).click();
  await expect
    .element(page.getByText("Tweaks need the live preview", { exact: false }))
    .toBeVisible();
  await page.getByRole("button", { name: "Comments", exact: true }).click();
  await expect
    .element(page.getByText("Comments need the live preview", { exact: false }))
    .toBeVisible();
  expect(container!.querySelector("iframe")).toBeNull();
});
