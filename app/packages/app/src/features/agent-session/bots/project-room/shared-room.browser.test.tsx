/* eslint-disable react-perf/jsx-no-new-object-as-prop, react-perf/jsx-no-new-function-as-prop -- Synthetic fixtures mount with fresh props per test. */
import React, { useState } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotRoomRequest,
  BotRoomResult,
  RoomMemberStatusState,
} from "@getpaseo/protocol/bot-room";
import type { RoomTranscriptEntry } from "@getpaseo/protocol/bot-room-transcript";
import type { BotsProject } from "../model";
import { BotsSharedRoomPanel } from "./shared-room";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    (typeof values?.defaultValue === "string" ? values.defaultValue : key).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

vi.mock("@/composer", () => ({
  Composer: (props: {
    submitButtonTestID?: string;
    submitButtonAccessibilityLabel?: string;
    onChangeText(text: string): void;
    onSubmitMessage(payload: { text: string; attachments: unknown[]; cwd: string }): Promise<void>;
    clearDraft(lifecycle: "sent" | "abandoned"): void;
    error?: string | null;
    isSubmitLoading?: boolean;
  }) => {
    const [value, setValue] = useState("");
    const [error, setError] = useState("");
    const send = async () => {
      try {
        await props.onSubmitMessage({ text: value, attachments: [], cwd: "" });
        setValue("");
        props.clearDraft("sent");
      } catch (next) {
        setError(next instanceof Error ? next.message : "error");
      }
    };
    return (
      <div data-testid="fake-room-composer">
        <input
          data-testid="fake-room-input"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            props.onChangeText(event.target.value);
          }}
        />
        <button
          type="button"
          data-testid={props.submitButtonTestID ?? "fake-room-send"}
          disabled={props.isSubmitLoading}
          onClick={() => void send()}
        >
          {props.submitButtonAccessibilityLabel}
        </button>
        <span data-testid="fake-room-error">{error || props.error || ""}</span>
      </div>
    );
  },
}));

vi.mock("@/composer/dock", () => ({
  ComposerDock: ({ children }: { children: [React.ReactNode, React.ReactNode] }) => (
    <div>{children[1]}</div>
  ),
}));

const host = vi.hoisted(() => ({
  client: null as unknown,
  calls: [] as BotRoomRequest[],
  pages: [] as Array<BotRoomResult | Error>,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => host.client,
}));

const project: BotsProject = { id: "p", name: "Launch", spaceId: null, dotIds: ["a", "b"] };
const entry = (
  id: string,
  kind: RoomTranscriptEntry["kind"],
  botId: string,
  botName: string,
  text: string,
  at: string,
): RoomTranscriptEntry => ({
  id,
  kind,
  botId,
  botName,
  toBotId: null,
  toBotName: null,
  text,
  truncated: false,
  at,
});
const result = (
  entries: RoomTranscriptEntry[],
  statuses: RoomMemberStatusState[],
): BotRoomResult => ({
  type: "room",
  projectId: "p",
  entries,
  nextCursor: null,
  members: [
    { botId: "coordinator-p", name: "Coordinator", role: "coordinator", readable: true },
    { botId: "a", name: "Research Bot", role: "member", readable: true },
    { botId: "b", name: "Writer", role: "member", readable: true },
  ],
  statuses,
  windowLimited: false,
  membersLimited: false,
  recipientsLimited: false,
});

function reset() {
  host.calls.length = 0;
  host.pages = [
    result(
      [
        entry("r2", "reply", "a", "Research Bot", "Research answer.", "2026-11-23T12:00:02.000Z"),
        entry("o2", "owner", "a", "Research Bot", "Brief the room.", "2026-11-23T12:00:01.000Z"),
        entry(
          "o1",
          "owner",
          "coordinator-p",
          "Coordinator",
          "Brief the room.",
          "2026-11-23T12:00:01.000Z",
        ),
      ],
      [
        { botId: "coordinator-p", status: "passed" },
        { botId: "a", status: "answered" },
        { botId: "b", status: "working" },
      ],
    ),
  ];
  host.client = {
    botRoom: async (request: BotRoomRequest) => {
      host.calls.push(request);
      const next = host.pages.shift();
      if (!next) throw new Error("BOT_ROOM_UNAVAILABLE");
      if (next instanceof Error) throw next;
      return next;
    },
  };
}
const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
});
async function mount(width: number, node: React.ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;overflow:auto;padding:8px;box-sizing:border-box";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
const WIDTHS = [1440, 390] as const;

test.each(WIDTHS)("shows members, statuses and the room as a chat at %ipx", async (width) => {
  reset();
  const container = await mount(
    width,
    <BotsSharedRoomPanel serverId="host" project={project} active />,
  );
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-shared-room"]')).not.toBeNull(),
  );
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-shared-chat"]')).not.toBeNull(),
  );
  const text = container.textContent ?? "";
  expect(text).toContain("Shared room");
  expect(text).toContain("Research Bot");
  expect(text).toContain("Answered");
  expect(text).toContain("Passed");
  expect(text).toContain("Working...");
  expect(text).toContain("Research answer.");
  expect(container.querySelectorAll('[data-testid="bot-shared-you"]')).toHaveLength(1);
  expect(container.textContent?.split("Brief the room.")).toHaveLength(2);
  expect(container.querySelector('[data-testid="bot-room-run-r2"]')?.textContent).toContain(
    "Research Bot",
  );
  expect(container.querySelector('[data-testid="bot-room-avatar-r2"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="bot-shared-status-a"]')?.textContent).toContain(
    "Answered",
  );
  expect(container.querySelector('[data-testid="bot-shared-status-b"]')?.textContent).toContain(
    "Working...",
  );
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  expect(host.calls[0]).toEqual({ action: "read", projectId: "p" });
});

test("sends a room message through the shared composer", async () => {
  reset();
  const container = await mount(
    1440,
    <BotsSharedRoomPanel serverId="host" project={project} active />,
  );
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="fake-room-input"]')).not.toBeNull(),
  );
  const input = container.querySelector('[data-testid="fake-room-input"]') as HTMLInputElement;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, "New brief");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  host.pages.push(
    result(
      [entry("o3", "owner", "a", "Research Bot", "New brief", "2026-11-23T12:01:00.000Z")],
      [
        { botId: "coordinator-p", status: "working" },
        { botId: "a", status: "working" },
        { botId: "b", status: "working" },
      ],
    ),
  );
  await act(async () => {
    (container.querySelector('[data-testid="bot-shared-send"]') as HTMLButtonElement).click();
  });
  await vi.waitFor(() => expect(host.calls.some((call) => call.action === "send")).toBe(true));
  expect(host.calls.find((call) => call.action === "send")).toEqual({
    action: "send",
    projectId: "p",
    text: "New brief",
  });
  expect(container.textContent).toContain("New brief");
});

test("shows the room's send limit as a short message", async () => {
  reset();
  const container = await mount(
    390,
    <BotsSharedRoomPanel serverId="host" project={project} active />,
  );
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="fake-room-input"]')).not.toBeNull(),
  );
  host.pages = [new Error("BOT_ROOM_LIMIT")];
  const input = container.querySelector('[data-testid="fake-room-input"]') as HTMLInputElement;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, "Too fast");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    (container.querySelector('[data-testid="bot-shared-send"]') as HTMLButtonElement).click();
  });
  await vi.waitFor(() =>
    expect(container.textContent).toContain("The room is sending too fast. Wait a moment."),
  );
});

test("a reopened room shows its last page while the host is still reading", async () => {
  reset();
  const panel = <BotsSharedRoomPanel serverId="host" project={project} active />;
  const first = await mount(1440, panel);
  await vi.waitFor(() => expect(first.textContent).toContain("Research answer."));
  await mounted.pop()!();
  // Same connection, and this read never answers.
  (host.client as { botRoom: unknown }).botRoom = () => new Promise<BotRoomResult>(() => {});
  const again = await mount(1440, panel);
  expect(again.textContent).toContain("Research answer.");
  expect(again.textContent).not.toContain("Reading the room");
});

test.each(WIDTHS)("shows who needs you and stops that Bot's run at %ipx", async (width) => {
  reset();
  host.pages = [
    result(
      [],
      [
        { botId: "coordinator-p", status: "idle" },
        { botId: "a", status: "working", needsYou: true, runToken: "run-a" },
        { botId: "b", status: "answered" },
      ],
    ),
  ];
  const container = await mount(
    width,
    <BotsSharedRoomPanel serverId="host" project={project} active />,
  );
  const stop = () => container.querySelector('[data-testid="bot-shared-stop-a"]');
  await vi.waitFor(() => expect(stop()).not.toBeNull());
  expect(container.querySelector('[data-testid="bot-shared-status-a"]')?.textContent).toContain(
    "Needs you",
  );
  expect(container.querySelector('[data-testid="bot-shared-stop-b"]')).toBeNull();
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  host.pages = [result([], [{ botId: "a", status: "failed" }])];
  await act(async () => {
    (stop() as HTMLElement).click();
  });
  await vi.waitFor(() => expect(stop()).toBeNull());
  expect(host.calls).toContainEqual({
    action: "stop",
    projectId: "p",
    botId: "a",
    runToken: "run-a",
  });
});
