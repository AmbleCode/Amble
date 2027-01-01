import { expect, test, vi } from "vitest";
import {
  AgentPreviewActivitySession,
  readAgentPreviewActivity,
  webPreviewAt,
  type AgentPreviewActivitySources,
} from "./activity-session.js";
import { AgentPreviewUse, AGENT_PREVIEW_IDLE_MS } from "./use.js";

const web = {
  scriptName: "web",
  type: "service",
  port: 5173,
  proxyUrl: "http://web.localhost:6767",
};
const frame = {
  frameId: 7,
  dataBase64: "AQI=",
  mimeType: "image/jpeg" as const,
  width: 4,
  height: 2,
};
const phone = {
  preview: "agent-1",
  workspaceId: "a",
  targetId: "t",
  lastUsedAt: 100,
  label: "App / App / iPhone 17 Pro / iOS 26.0",
  platform: "ios",
  frame: { id: "f1", dataBase64: "AQI=", mimeType: "image/png", width: 4, height: 2 },
};

function sources(input: {
  native?: typeof phone | null;
  browsedAt?: number | null;
  address?: string;
}): AgentPreviewActivitySources {
  return {
    native: { current: () => input.native ?? null },
    browser: {
      lastUsedAt: () => input.browsedAt ?? null,
      address: async () => input.address ?? null,
      view: async () => ({ preview: { browserId: "tab", workspaceId: "a" }, frame, paused: null }),
    },
    listServices: async () => [web, { scriptName: "lint", type: "script", port: 9 }],
  };
}

test("matches a tab to a workspace web app by proxy origin or local port only", () => {
  expect(webPreviewAt("http://web.localhost:6767/a?b", [web])).toBe(web);
  expect(webPreviewAt("http://127.0.0.1:5173/", [web])).toBe(web);
  expect(webPreviewAt("https://example.com:5173/", [web])).toBeNull();
  expect(webPreviewAt("not a url", [web])).toBeNull();
});

test("reports the native preview and sends its picture only when it changed", async () => {
  const first = await readAgentPreviewActivity(sources({ native: phone }), "x", null);
  expect(first).toMatchObject({
    preview: { kind: "native", id: "agent-1", platform: "ios", device: phone.label },
    frameId: "f1",
    frame: { dataBase64: "AQI=" },
  });
  const again = await readAgentPreviewActivity(sources({ native: phone }), "x", "f1");
  expect(again).toMatchObject({ frameId: "f1", frame: null });
});

test("reports whichever the agent used last, and leaves other websites to the browser card", async () => {
  const address = "http://web.localhost:6767/";
  const later = sources({ native: phone, browsedAt: 200, address });
  await expect(readAgentPreviewActivity(later, "x", null)).resolves.toMatchObject({
    preview: { kind: "web", id: "tab", device: "web" },
    frameId: "web-7",
  });
  const earlier = sources({ native: phone, browsedAt: 50, address });
  await expect(readAgentPreviewActivity(earlier, "x", null)).resolves.toMatchObject({
    preview: { kind: "native" },
  });
  const elsewhere = sources({ browsedAt: 200, address: "https://example.com/" });
  await expect(readAgentPreviewActivity(elsewhere, "x", null)).resolves.toMatchObject({
    preview: null,
  });
});

test("answers with nothing to a session that may not see the computer's previews", async () => {
  const emitForSource = vi.fn();
  const session = new AgentPreviewActivitySession({
    sources: sources({ native: phone }),
    allowed: () => false,
    emitForSource,
  });
  await session.dispatch({
    type: "agent.preview_activity.request",
    requestId: "r",
    agentId: "x",
  });
  expect(emitForSource.mock.calls[0]?.[0]).toMatchObject({ payload: { preview: null } });
});

test("a driven preview lasts a short while past the last call", () => {
  let now = 0;
  const use = new AgentPreviewUse(
    () => "turn",
    () => now,
  );
  use.note({ agentId: "x", workspaceId: "a" }, { preview: "p", targetId: "t" });
  now = AGENT_PREVIEW_IDLE_MS - 1;
  expect(use.current("x")).toMatchObject({ preview: "p" });
  now = AGENT_PREVIEW_IDLE_MS;
  expect(use.current("x")).toBeNull();
});
