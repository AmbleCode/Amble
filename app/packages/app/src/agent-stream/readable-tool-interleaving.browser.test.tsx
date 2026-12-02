import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { createAssistantMarkdownParser } from "@/utils/assistant-markdown-parser";
import type { AssistantMessageItem, ToolCallItem } from "@/types/stream";
import { arrangeReadableToolInterleaving } from "./readable-tool-interleaving";

const timestamp = new Date("2026-09-25T00:00:00.000Z");
const left: AssistantMessageItem = {
  kind: "assistant_message",
  id: "before-activity",
  turnId: "turn-1",
  timestamp,
  text: "Understood: **Qwen runs on Robinson’s PC, and the MacBook should",
};
const right: AssistantMessageItem = {
  ...left,
  id: "after-activity",
  text: "use it remotely through Amble.** That’s the direction I’ll validate.",
};
const activity: ToolCallItem = {
  kind: "tool_call",
  id: "subagent-activity",
  turnId: "turn-1",
  timestamp,
  payload: {
    source: "agent",
    data: {
      provider: "codex",
      callId: "subagent-activity",
      name: "SendMessage",
      status: "completed",
      error: null,
      detail: { type: "unknown", input: null, output: null },
    },
  },
};

let container: HTMLDivElement | undefined;

afterEach(() => {
  container?.remove();
  container = undefined;
});

test("a tool card precedes one readable Markdown paragraph at wide and compact widths", async () => {
  const shown = arrangeReadableToolInterleaving([left, activity, right], []);
  expect(shown.tail[0]).toBe(activity);
  const message = shown.tail[1];
  if (message?.kind !== "assistant_message") throw new Error("Missing joined assistant message");
  container = document.createElement("div");
  container.style.cssText =
    "width:760px;max-width:100%;box-sizing:border-box;padding:16px;color:#f3f4f6;background:#171a20;font:16px/1.5 system-ui";
  const tool = document.createElement("div");
  tool.textContent = "Subagent activity completed";
  tool.style.cssText = "margin-bottom:12px;padding:8px;border:1px solid #626b78";
  const paragraph = document.createElement("p");
  paragraph.style.cssText = "margin:0;overflow-wrap:anywhere";
  paragraph.innerHTML = createAssistantMarkdownParser().renderInline(message.text);
  container.append(tool, paragraph);
  document.body.append(container);
  expect(paragraph.querySelector("strong")?.textContent).toBe(
    "Qwen runs on Robinson’s PC, and the MacBook should use it remotely through Amble.",
  );
  expect(paragraph.textContent).not.toContain("**");
  await page.viewport(1000, 700);
  await page.screenshot({ path: ".vitest-screenshots/assistant-interleaving-wide.png" });
  await page.viewport(390, 700);
  container.style.width = "340px";
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  await page.screenshot({ path: ".vitest-screenshots/assistant-interleaving-compact.png" });
});
