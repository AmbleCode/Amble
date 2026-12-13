import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { AmbleDesignPanel } from "../../../../../../extensions/amble-design/client/panel";
import { forgetSessions } from "../../../../../../extensions/amble-design/client/state/session";
import * as design from "../../../../../../extensions/amble-design/shared/review";
import { VideoEditorPanel } from "../../../../../../extensions/video-editor/client/panel";
import { fixtureDocument } from "../../../../../../extensions/video-editor/client/timeline/test-support";
import * as video from "../../../../../../extensions/video-editor/shared/review";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

// The review loop in the mounted Video Editor and Design panels. The mocked host applies every
// decision and note with the real review rules; only storage and the agent are stand-ins.

const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
  sent: [] as Array<{ agentId: string; message: string }>,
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
  usePaseo: () => ({
    agents: {
      list: async () => ({
        entries: [
          { agent: { id: "agent-1", title: "Editor", workspaceId: "ws-1", archivedAt: null } },
        ],
      }),
      ref: (agentId: string) => ({
        send: async (message: string) => {
          fixture.sent.push({ agentId, message });
        },
      }),
    },
  }),
}));
vi.mock("@amble/plugin/client/react-native", () => ({
  Icon: () => null,
  copyText: async () => {},
}));

vi.setConfig({ testTimeout: 90_000 });

const host = { id: "test-host", label: "Test computer" };
const NOW = 1_790_100_000_000;
const settle = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));

/** A short real recording, so the version player shows a picture. */
async function recordClip(): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const context = canvas.getContext("2d")!;
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: "video/webm" });
  const parts: Blob[] = [];
  recorder.ondataavailable = (event) => parts.push(event.data);
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.start();
  for (let frame = 0; frame < 30; frame += 1) {
    context.fillStyle = "#1e3a5f";
    context.fillRect(0, 0, 640, 360);
    context.fillStyle = "#e2e8f0";
    context.font = "48px sans-serif";
    context.fillText("Launch video", 180, 190);
    context.fillRect(40 + frame * 16, 300, 24, 24);
    await settle(33);
  }
  recorder.stop();
  await stopped;
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

let clip = "";

beforeEach(async () => {
  clip ||= await recordClip();
});

function job(id: string, revision: number, status = "completed") {
  const done = status === "completed";
  return {
    id,
    status,
    revision,
    fps: 30,
    format: "webm",
    createdAt: new Date(NOW).toISOString(),
    updatedAt: new Date(NOW).toISOString(),
    claimedBy: done ? null : "renderer-1",
    progress: done ? 1 : 0.4,
    output: done
      ? { key: `exports/${id}`, name: `${id}.webm`, mime: "video/webm", bytes: 1000, duration: 12 }
      : null,
    error: null,
  };
}

function serveVideo(options: { empty?: boolean; failReview?: boolean } = {}) {
  const jobs = options.empty
    ? []
    : [job("job-new", 7, "rendering"), job("job-5", 5), job("job-3", 3)];
  let review = video.emptyReview();
  const approvedExport = () => jobs.find((item) => item.id === review.approved?.jobId) ?? null;
  const result = () => ({ review, approvedExport: approvedExport() });
  fixture.handlers.get_video_editor = () => ({
    document: fixtureDocument(),
    canUndo: false,
    canRedo: false,
    undoLabel: null,
    redoLabel: null,
    jobs,
    limits: { assets: 100, clips: 500, duration: 3600, importBytes: 512 * 1024 * 1024 },
  });
  fixture.handlers.read_media_chunk = () => ({
    data: clip,
    offset: 0,
    length: atob(clip).length,
    eof: true,
  });
  fixture.handlers.get_video_review = () => {
    if (options.failReview) throw new Error("VIDEO_EDITOR_REVIEW_CORRUPT");
    return result();
  };
  fixture.handlers.add_video_note = (input) => {
    review = video.addNote(review, {
      ...(input as never as object),
      duration: 12,
      now: NOW,
    } as never);
    return result();
  };
  fixture.handlers.decide_video_version = (input) => {
    review = video.decide(review, {
      ...(input as never as object),
      duration: 12,
      now: NOW,
    } as never);
    return result();
  };
  fixture.handlers.mark_video_notes_sent = (input) => {
    review = video.markSent(review, (input as { notes: never[] }).notes);
    return result();
  };
  return { review: () => review };
}

const HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Landing page</title></head>
<body style="font-family:system-ui;padding:48px;background:#fafafa;color:#111"><h1>Build apps from your phone</h1><p>Amble runs your project on your computer.</p></body></html>`;
const HASH = "a".repeat(64);

function serveDesign(options: { failReview?: boolean } = {}) {
  let file = design.emptyReviewFile(NOW);
  let comments: Array<Record<string, unknown>> = [];
  let commentRevision = 1;
  const artifact = {
    id: "landing-page",
    title: "Landing page",
    kind: "page",
    revision: 3,
    bytes: HTML.length,
    createdAt: NOW,
    updatedAt: NOW,
  };
  const current = () => ({
    artifactId: artifact.id,
    revision: artifact.revision,
    hash: HASH,
    state: design.reviewStateOf(file, HASH),
    approved: file.approved,
    verdicts: file.verdicts,
    sent: file.sent,
  });
  const commentState = () => ({
    artifactId: artifact.id,
    revision: commentRevision,
    comments: [...comments],
  });
  fixture.handlers.list_design_artifacts = () => ({
    revision: 9,
    artifacts: [{ ...artifact }],
    canUndo: false,
    canRedo: false,
  });
  fixture.handlers.list_design_presets = () => ({ systems: [], skills: [], templates: [] });
  fixture.handlers.read_design_artifact = () => ({ artifact: { ...artifact }, html: HTML });
  fixture.handlers.list_design_comments = commentState;
  fixture.handlers.add_design_comment = (input) => {
    const number = comments.length + 1;
    comments.push({
      id: `c${number}`,
      number,
      text: (input as { text: string }).text,
      status: "open",
      author: "person",
      target: null,
      artifactRevision: artifact.revision,
      createdAt: NOW,
      updatedAt: NOW,
      resolvedAt: null,
      resolution: null,
    });
    commentRevision += 1;
    return commentState();
  };
  fixture.handlers.get_design_review = () => {
    if (options.failReview) throw new Error("LYRE_DESIGN_REVIEW_UNREADABLE");
    return current();
  };
  fixture.handlers.decide_design_review = (input) => {
    const { decision, note } = input as { decision: design.ReviewDecision; note?: string };
    file = design.decide(file, {
      hash: HASH,
      revision: artifact.revision,
      decision,
      note: note ?? "",
      now: NOW,
    });
    return current();
  };
  fixture.handlers.mark_design_notes_sent = (input) => {
    file = design.markSent(file, (input as { notes: design.ReviewSent[] }).notes);
    return current();
  };
}

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

async function unmount() {
  forgetSessions();
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
}

afterEach(async () => {
  await unmount();
  fixture.handlers = {};
  fixture.sent = [];
});

async function mount(panel: "video" | "design", options: { dark: boolean; width: number }) {
  await page.viewport(options.width, 900);
  await settle(200);
  container = document.createElement("div");
  container.style.cssText = `width:${options.width}px;height:900px;display:flex;position:relative;overflow:hidden`;
  document.body.style.margin = "0";
  document.body.appendChild(container);
  const theme = toPluginTheme(options.dark ? darkTheme : lightTheme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Panel = panel === "video" ? VideoEditorPanel : AmbleDesignPanel;
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <div
          style={{
            flex: 1,
            display: "flex",
            minWidth: 0,
            minHeight: 0,
            background: theme.colors.surface0,
          }}
        >
          <Panel
            context="workspace"
            workspaceId="ws-1"
            host={host}
            openScreen={openScreen}
            theme={theme}
            layout={{ compact: options.width < 600, platform: "web" }}
          />
        </div>
      </QueryClientProvider>,
    );
  });
  await settle(1500);
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/media-review/${name}.png`,
    element: container!,
  });
}

async function press(name: string | RegExp) {
  await act(async () => {
    await page
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  });
  await settle();
}

async function write(label: string, text: string) {
  await act(async () => {
    await page.getByLabelText(label, { exact: true }).fill(text);
  });
  await settle(100);
}

async function openDesignReview() {
  await press(/^Landing page, /u);
  await settle(800);
  const inline = container!.querySelector('[role="button"][aria-label="Review"]');
  if (inline) await press("Review");
  else {
    await press("More");
    await act(async () => {
      await page.getByRole("menuitem", { name: "Review", exact: true }).click();
    });
  }
  await settle(800);
}

test("video: an approved export stays approved and unsent notes go to the agent together", async () => {
  const session = serveVideo();
  await mount("video", { dark: true, width: 1280 });
  await press("Review");
  await press("Revision 3, Waiting for you");
  await press("Approve");
  expect(session.review().approved?.jobId).toBe("job-3");

  await press("Revision 5, Waiting for you");
  await write("What should change", "Cut the intro shorter");
  await press("Request changes");
  await write("What should change", "Louder music under the title");
  await press("Add note");
  expect(session.review().approved?.jobId).toBe("job-3");
  await shot("video-notes-queued-dark-wide");

  await press("Send notes (2)");
  expect(fixture.sent).toHaveLength(1);
  expect(fixture.sent[0]!.message).toContain("Cut the intro shorter");
  expect(fixture.sent[0]!.message).toContain("Louder music under the title");
  expect(session.review().notes.map((note) => note.status)).toEqual(["sent", "sent"]);
  await shot("video-sent-dark-wide");
});

test("design: asking for changes queues the reason and one send delivers it", async () => {
  serveDesign();
  await mount("design", { dark: true, width: 1280 });
  await openDesignReview();
  await press("Approve");
  expect(container!.textContent).toContain("Approved");
  await press("Request changes");
  await write("What should change", "Shorter headline");
  await shot("design-asking-dark-wide");
  await press("Add note");
  await shot("design-notes-queued-dark-wide");
  await press("Send notes (1)");
  expect(fixture.sent).toHaveLength(1);
  expect(fixture.sent[0]!.message).toContain("Shorter headline");
  await shot("design-sent-dark-wide");
});

const VARIANTS = [
  { key: "dark-wide", dark: true, width: 1280 },
  { key: "light-wide", dark: false, width: 1280 },
  { key: "dark-compact", dark: true, width: 390 },
  { key: "light-compact", dark: false, width: 390 },
] as const;

for (const variant of VARIANTS) {
  test(`captures ${variant.key}`, async () => {
    serveVideo();
    await mount("video", variant);
    await press("Review");
    await write("What should change", "Hold the title card longer");
    await press("Add note");
    await shot(`video-review-${variant.key}`);
    await unmount();

    serveVideo({ empty: true });
    await mount("video", variant);
    await press("Review");
    await shot(`video-empty-${variant.key}`);
    await unmount();

    serveVideo({ failReview: true });
    await mount("video", variant);
    await press("Review");
    await shot(`video-error-${variant.key}`);
    await unmount();

    serveDesign();
    await mount("design", variant);
    await openDesignReview();
    await shot(`design-review-${variant.key}`);
    await unmount();

    serveDesign({ failReview: true });
    await mount("design", variant);
    await openDesignReview();
    await shot(`design-error-${variant.key}`);
  });
}
